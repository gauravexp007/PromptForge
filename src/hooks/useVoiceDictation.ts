import { useCallback, useEffect, useRef, useState } from 'react';
import type { ALLOWED_AUDIO_MIME_TYPES } from '../../server/types/api';
import { ApiError, api } from '../lib/api';
import type { TargetKey, TranscribeVoiceResponse } from '../types/prompt';

export type VoiceStatus = 'idle' | 'recording' | 'transcribing';

type AllowedAudioMime = (typeof ALLOWED_AUDIO_MIME_TYPES)[number];

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const MAX_RECORDING_SECONDS = 90;
const AUDIO_MIME_CANDIDATES: Array<{ recorderMime: string; apiMime: AllowedAudioMime }> = [
  { recorderMime: 'audio/webm;codecs=opus', apiMime: 'audio/webm' },
  { recorderMime: 'audio/webm', apiMime: 'audio/webm' },
  { recorderMime: 'audio/mp4', apiMime: 'audio/mp4' },
  { recorderMime: 'audio/ogg;codecs=opus', apiMime: 'audio/ogg' },
  { recorderMime: 'audio/ogg', apiMime: 'audio/ogg' },
];

function pickRecorderMime(): { recorderMime?: string; apiMime: AllowedAudioMime } {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return { apiMime: 'audio/webm' };
  }
  for (const candidate of AUDIO_MIME_CANDIDATES) {
    if (MediaRecorder.isTypeSupported(candidate.recorderMime)) {
      return candidate;
    }
  }
  return { apiMime: 'audio/webm' };
}

function normalizeMimeForApi(rawMime: string, fallback: AllowedAudioMime): AllowedAudioMime {
  const base = rawMime.split(';')[0]?.trim().toLowerCase() ?? '';
  switch (base) {
    case 'audio/webm':
    case 'audio/ogg':
    case 'audio/mp4':
    case 'audio/mpeg':
    case 'audio/mp3':
    case 'audio/wav':
    case 'audio/x-m4a':
    case 'audio/aac':
      return base;
    case 'audio/x-wav':
      return 'audio/wav';
    default:
      return fallback;
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Could not encode audio recording.'));
        return;
      }
      resolve(result.slice(commaIdx + 1));
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

function createBrowserSpeechRecognition(): SpeechRecognitionLike | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  const Ctor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
  if (!Ctor) return null;
  try {
    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = navigator.language || 'en-US';
    return recognition;
  } catch {
    return null;
  }
}

function isMicrophoneFrameBlocked(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  let inIframe = false;
  try {
    inIframe = window.self !== window.top;
  } catch {
    inIframe = true;
  }
  if (!inIframe) return false;

  const docWithPolicy = document as Document & {
    permissionsPolicy?: { allowsFeature?: (feature: string) => boolean };
    featurePolicy?: { allowsFeature?: (feature: string) => boolean };
  };
  const policy = docWithPolicy.permissionsPolicy ?? docWithPolicy.featurePolicy;
  if (policy && typeof policy.allowsFeature === 'function') {
    try {
      return !policy.allowsFeature('microphone');
    } catch {
      return false;
    }
  }
  return false;
}

export interface UseVoiceDictationOptions {
  existingText: string;
  target: TargetKey;
  onResult: (result: TranscribeVoiceResponse) => void;
  onError: (message: string) => void;
}

export function useVoiceDictation({
  existingText,
  target,
  onResult,
  onError,
}: UseVoiceDictationOptions) {
  const [status, setStatus] = useState<VoiceStatus>('idle');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [livePreview, setLivePreview] = useState('');
  const [levels, setLevels] = useState<number[]>([0.2, 0.35, 0.25, 0.3]);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const discardedRef = useRef(false);
  const startedAtRef = useRef(0);
  const apiMimeRef = useRef<AllowedAudioMime>('audio/webm');

  // Keep latest callbacks/values in refs for MediaRecorder onstop closure
  const latestRef = useRef({ existingText, target, onResult, onError });
  latestRef.current = { existingText, target, onResult, onError };

  const cleanupMediaResources = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    mediaRecorderRef.current = null;
    setLevels([0.2, 0.35, 0.25, 0.3]);
  }, []);

  const stopRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      discardedRef.current = false;
      try {
        recorder.stop();
      } catch {
        cleanupMediaResources();
        setStatus('idle');
      }
    }
  }, [cleanupMediaResources]);

  const cancel = useCallback(() => {
    discardedRef.current = true;
    abortRef.current?.abort();
    abortRef.current = null;

    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // Ignore
      }
    }
    cleanupMediaResources();
    setLivePreview('');
    setElapsedSeconds(0);
    setStatus('idle');
  }, [cleanupMediaResources]);

  const startRecording = useCallback(async () => {
    if (status !== 'idle') return;

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      latestRef.current.onError(
        'Voice recording is not supported in this browser. Try Chrome, Edge, or Safari.'
      );
      return;
    }

    if (isMicrophoneFrameBlocked()) {
      latestRef.current.onError(
        'Microphone access is blocked by this embedded preview frame. Open the app in a separate browser tab to allow mic access when clicking voice typing.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      streamRef.current = stream;
      chunksRef.current = [];
      discardedRef.current = false;
      setLivePreview('');
      setElapsedSeconds(0);

      const { recorderMime, apiMime } = pickRecorderMime();
      apiMimeRef.current = apiMime;

      const recorder = recorderMime
        ? new MediaRecorder(stream, { mimeType: recorderMime })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const wasDiscarded = discardedRef.current;
        const durationMs = Date.now() - startedAtRef.current;
        const recordedChunks = chunksRef.current;
        chunksRef.current = [];

        cleanupMediaResources();

        if (wasDiscarded) {
          setStatus('idle');
          setLivePreview('');
          setElapsedSeconds(0);
          return;
        }

        const rawType = recorder.mimeType || apiMimeRef.current;
        const audioBlob = new Blob(recordedChunks, { type: rawType });

        if (audioBlob.size < 400 || durationMs < 350) {
          setStatus('idle');
          setLivePreview('');
          latestRef.current.onError('Recording was too short. Hold and speak a quick idea.');
          return;
        }

        setStatus('transcribing');
        const controller = new AbortController();
        abortRef.current = controller;

        try {
          const audioBase64 = await blobToBase64(audioBlob);
          const cleanMime = normalizeMimeForApi(audioBlob.type || rawType, apiMimeRef.current);

          const res = await api.transcribeVoice(
            {
              audioBase64,
              mimeType: cleanMime,
              existingText: latestRef.current.existingText.trim() || undefined,
              target: latestRef.current.target,
            },
            controller.signal
          );

          setStatus('idle');
          setLivePreview('');
          setElapsedSeconds(0);
          latestRef.current.onResult(res);
        } catch (err) {
          setStatus('idle');
          setLivePreview('');
          setElapsedSeconds(0);
          if (err instanceof DOMException && err.name === 'AbortError') {
            return;
          }
          const message =
            err instanceof ApiError
              ? err.message
              : err instanceof Error
                ? err.message
                : 'Could not transcribe voice input. Please try again.';
          latestRef.current.onError(message);
        } finally {
          abortRef.current = null;
        }
      };

      // Live Web Audio amplitude analyser for subtle equalizer bars
      try {
        const AudioCtx =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 64;
          analyser.smoothingTimeConstant = 0.72;
          source.connect(analyser);

          const freqData = new Uint8Array(analyser.frequencyBinCount);
          let lastFrame = 0;

          const sampleLevels = (ts: number) => {
            if (!audioCtxRef.current) return;
            if (ts - lastFrame >= 55) {
              lastFrame = ts;
              analyser.getByteFrequencyData(freqData);
              const buckets = [2, 5, 9, 14].map((idx) => {
                const raw = (freqData[idx] ?? 0) / 255;
                return Math.min(1, Math.max(0.18, raw * 1.35));
              });
              setLevels(buckets);
            }
            rafRef.current = window.requestAnimationFrame(sampleLevels);
          };
          rafRef.current = window.requestAnimationFrame(sampleLevels);
        }
      } catch {
        // Non-fatal: continue recording without live equalizer levels
      }

      // Optional passive live caption preview (final transcription still comes from Gemini)
      const recognition = createBrowserSpeechRecognition();
      if (recognition) {
        recognitionRef.current = recognition;
        recognition.onresult = (event) => {
          let combined = '';
          for (let i = 0; i < event.results.length; i += 1) {
            combined += event.results[i]?.[0]?.transcript ?? '';
          }
          if (combined.trim()) {
            setLivePreview(combined.trim());
          }
        };
        recognition.onerror = () => {
          // Silently ignore browser speech preview errors; MediaRecorder + Gemini handles real audio
        };
        try {
          recognition.start();
        } catch {
          // Ignore start failures
        }
      }

      startedAtRef.current = Date.now();
      recorder.start(250);
      setStatus('recording');

      timerRef.current = window.setInterval(() => {
        const secs = Math.floor((Date.now() - startedAtRef.current) / 1000);
        setElapsedSeconds(secs);
        if (secs >= MAX_RECORDING_SECONDS) {
          stopRecording();
        }
      }, 250);
    } catch (err) {
      cleanupMediaResources();
      setStatus('idle');
      if (err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
        let inIframe = false;
        try {
          inIframe = window.self !== window.top;
        } catch {
          inIframe = true;
        }
        latestRef.current.onError(
          inIframe && /policy|not allowed by/i.test(err.message)
            ? 'Microphone access is blocked by the embedded preview frame. Open the app in a separate browser tab to grant mic access on click.'
            : 'Microphone permission was denied. Allow microphone access in your browser to dictate.'
        );
      } else if (err instanceof DOMException && err.name === 'NotFoundError') {
        latestRef.current.onError('No microphone device was detected on this computer.');
      } else {
        latestRef.current.onError('Unable to start microphone capture. Please check mic settings.');
      }
    }
  }, [cleanupMediaResources, status, stopRecording]);

  const toggle = useCallback(() => {
    if (status === 'recording') {
      stopRecording();
    } else if (status === 'idle') {
      void startRecording();
    }
  }, [startRecording, status, stopRecording]);

  useEffect(() => {
    return () => {
      discardedRef.current = true;
      abortRef.current?.abort();
      cleanupMediaResources();
    };
  }, [cleanupMediaResources]);

  return {
    status,
    elapsedSeconds,
    livePreview,
    levels,
    toggle,
    stop: stopRecording,
    cancel,
  };
}
