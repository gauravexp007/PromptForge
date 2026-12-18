import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CanvasArchitectureDTO,
  GeneratePromptResponse,
  ModeKey,
  TargetKey,
} from '../../server/types/api';
import { api, ApiError, apiEndpoints, createClientRequestId } from '../lib/api';
import { streamSSE } from '../lib/sse';

export type GenerationStatus = 'idle' | 'loading' | 'streaming' | 'success' | 'error';

export interface GenerateActionParams {
  idea: string;
  target: TargetKey;
  mode: ModeKey;
  contextSummary?: string;
  canvasArchitecture?: CanvasArchitectureDTO;
}

export interface RegenerateActionParams {
  id?: string;
  idea: string;
  target: TargetKey;
  mode: ModeKey;
  variationSeed?: number;
  contextSummary?: string;
  canvasArchitecture?: CanvasArchitectureDTO;
}

export interface ShortenActionParams {
  prompt: string;
  target: TargetKey;
  mode: ModeKey;
  targetReductionPercent?: number;
}

export interface RefineActionParams {
  id: string;
  instruction: string;
  currentPrompt?: string;
  idea?: string;
  target?: TargetKey;
  mode?: ModeKey;
}

export type GenerationKind = 'generate' | 'regenerate' | 'shorten' | 'refine';

type LastRequest =
  | { kind: 'generate'; params: GenerateActionParams; idempotencyKey: string }
  | { kind: 'regenerate'; params: RegenerateActionParams }
  | { kind: 'shorten'; params: ShortenActionParams }
  | { kind: 'refine'; params: RefineActionParams };

export interface UseGeneratePromptOptions {
  onSuccess?: (result: GeneratePromptResponse) => void;
}

function isReducedMotionActive(): boolean {
  if (typeof window === 'undefined') return false;
  if (document.documentElement.getAttribute('data-reduced-motion') === 'true') {
    return true;
  }
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

export function useGeneratePrompt(options?: UseGeneratePromptOptions) {
  const [status, setStatus] = useState<GenerationStatus>('idle');
  const [activeKind, setActiveKind] = useState<GenerationKind | null>(null);
  const [streamedText, setStreamedText] = useState('');
  const [result, setResult] = useState<GeneratePromptResponse | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const lastRequestRef = useRef<LastRequest | null>(null);
  const onSuccessRef = useRef(options?.onSuccess);
  onSuccessRef.current = options?.onSuccess;

  // Smooth real-time typewriter buffer refs (decouples bursty SSE chunks from visual typing)
  const fullTextRef = useRef('');
  const displayedLenRef = useRef(0);
  const streamDoneRef = useRef(false);
  const pendingResultRef = useRef<GeneratePromptResponse | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number>(0);
  const charCarryRef = useRef<number>(0);
  const runIdRef = useRef<number>(0);

  const stopTypewriter = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    lastFrameTimeRef.current = 0;
    charCarryRef.current = 0;
  }, []);

  const finalizeResult = useCallback(
    (finalData: GeneratePromptResponse) => {
      stopTypewriter();
      fullTextRef.current = finalData.prompt;
      displayedLenRef.current = finalData.prompt.length;
      streamDoneRef.current = true;
      pendingResultRef.current = null;
      setResult(finalData);
      setStreamedText(finalData.prompt);
      setStatus('success');
      onSuccessRef.current?.(finalData);
    },
    [stopTypewriter]
  );

  const startTypewriterLoop = useCallback(
    (runId: number) => {
      if (rafRef.current !== null) return;

      const step = (now: number) => {
        if (runIdRef.current !== runId) {
          rafRef.current = null;
          return;
        }

        const targetText = fullTextRef.current;
        const targetLen = targetText.length;

        if (isReducedMotionActive()) {
          displayedLenRef.current = targetLen;
          setStreamedText(targetText);
          rafRef.current = null;
          if (streamDoneRef.current && pendingResultRef.current) {
            finalizeResult(pendingResultRef.current);
          }
          return;
        }

        const dtSec =
          lastFrameTimeRef.current > 0
            ? Math.min(0.05, (now - lastFrameTimeRef.current) / 1000)
            : 0.016;
        lastFrameTimeRef.current = now;

        const remaining = targetLen - displayedLenRef.current;

        if (remaining > 0) {
          // Adaptive natural typing pace: crisp character-by-character reveal
          // that gently accelerates for long prompts so they never feel sluggish
          const charsPerSec = Math.min(380, Math.max(115, 105 + remaining * 0.24));
          charCarryRef.current += charsPerSec * dtSec;
          const charsToReveal = Math.max(1, Math.floor(charCarryRef.current));
          charCarryRef.current = Math.max(0, charCarryRef.current - charsToReveal);

          const nextLen = Math.min(targetLen, displayedLenRef.current + charsToReveal);
          if (nextLen !== displayedLenRef.current) {
            displayedLenRef.current = nextLen;
            setStreamedText(targetText.slice(0, nextLen));
          }
        }

        if (displayedLenRef.current < fullTextRef.current.length) {
          rafRef.current = window.requestAnimationFrame(step);
          return;
        }

        // Caught up with all received text so far
        rafRef.current = null;
        lastFrameTimeRef.current = 0;
        charCarryRef.current = 0;

        if (streamDoneRef.current && pendingResultRef.current) {
          finalizeResult(pendingResultRef.current);
        }
      };

      rafRef.current = window.requestAnimationFrame(step);
    },
    [finalizeResult]
  );

  const cancel = useCallback(() => {
    runIdRef.current += 1;
    stopTypewriter();
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }

    // If the server already finished and we were just finishing the typing animation,
    // immediately settle on the complete generated prompt instead of discarding it.
    if (pendingResultRef.current) {
      finalizeResult(pendingResultRef.current);
      return;
    }

    streamDoneRef.current = false;
    setStatus((prev) => {
      if (prev === 'loading' || prev === 'streaming') {
        return result ? 'success' : 'idle';
      }
      return prev;
    });
  }, [result, stopTypewriter, finalizeResult]);

  useEffect(() => {
    return () => {
      stopTypewriter();
      abortRef.current?.abort();
    };
  }, [stopTypewriter]);

  const executeStream = useCallback(
    async (
      url: string,
      body: unknown,
      headers?: Record<string, string>,
      fallbackRequest?: (signal: AbortSignal) => Promise<GeneratePromptResponse>
    ) => {
      abortRef.current?.abort();
      stopTypewriter();

      const controller = new AbortController();
      abortRef.current = controller;
      const runId = ++runIdRef.current;

      fullTextRef.current = '';
      displayedLenRef.current = 0;
      streamDoneRef.current = false;
      pendingResultRef.current = null;

      setStatus('loading');
      setError(null);
      setStreamedText('');

      let receivedDone = false;
      let streamErrorEvent: ApiError | null = null;

      const deliverCompletedResult = (data: GeneratePromptResponse) => {
        receivedDone = true;
        streamDoneRef.current = true;
        pendingResultRef.current = data;
        fullTextRef.current = data.prompt;

        if (isReducedMotionActive() || displayedLenRef.current >= data.prompt.length) {
          finalizeResult(data);
        } else {
          setStatus('streaming');
          if (displayedLenRef.current === 0 && data.prompt.length > 0) {
            const initialChars = Math.min(2, data.prompt.length);
            displayedLenRef.current = initialChars;
            setStreamedText(data.prompt.slice(0, initialChars));
          }
          startTypewriterLoop(runId);
        }
      };

      const shouldAutoRecover = (err: ApiError): boolean =>
        err.code === 'UPSTREAM_ERROR' || err.code === 'UPSTREAM_TIMEOUT';

      const trySilentFallback = async (): Promise<boolean> => {
        if (!fallbackRequest || controller.signal.aborted || runIdRef.current !== runId) {
          return false;
        }
        try {
          stopTypewriter();
          fullTextRef.current = '';
          displayedLenRef.current = 0;
          charCarryRef.current = 0;
          setStreamedText('');
          setStatus('loading');

          const recovered = await fallbackRequest(controller.signal);
          if (controller.signal.aborted || runIdRef.current !== runId) return true;
          deliverCompletedResult(recovered);
          return true;
        } catch (fallbackErr) {
          if (fallbackErr instanceof DOMException && fallbackErr.name === 'AbortError') {
            return true;
          }
          return false;
        }
      };

      try {
        for await (const evt of streamSSE(url, {
          body,
          headers,
          signal: controller.signal,
        })) {
          if (controller.signal.aborted || runIdRef.current !== runId) return;

          if (evt.event === 'start') {
            setStatus('streaming');
          } else if (evt.event === 'reset') {
            // Server seamlessly recovered from a mid-stream interruption — reset partial buffer
            stopTypewriter();
            fullTextRef.current = '';
            displayedLenRef.current = 0;
            charCarryRef.current = 0;
            setStreamedText('');
            setStatus('loading');
          } else if (evt.event === 'delta') {
            setStatus('streaming');
            fullTextRef.current += evt.data.text;

            if (isReducedMotionActive()) {
              displayedLenRef.current = fullTextRef.current.length;
              setStreamedText(fullTextRef.current);
            } else {
              if (displayedLenRef.current === 0 && fullTextRef.current.length > 0) {
                const initialChars = Math.min(2, fullTextRef.current.length);
                displayedLenRef.current = initialChars;
                setStreamedText(fullTextRef.current.slice(0, initialChars));
              }
              startTypewriterLoop(runId);
            }
          } else if (evt.event === 'done') {
            deliverCompletedResult(evt.data);
          } else if (evt.event === 'error') {
            streamErrorEvent = new ApiError({
              status: 502,
              code: evt.data.code,
              message: evt.data.message,
              requestId: createClientRequestId(),
            });
            break;
          }
        }

        if (controller.signal.aborted || runIdRef.current !== runId) return;

        if (streamErrorEvent) {
          if (shouldAutoRecover(streamErrorEvent) && (await trySilentFallback())) {
            return;
          }
          stopTypewriter();
          pendingResultRef.current = null;
          setError(streamErrorEvent);
          setStatus('error');
          return;
        }

        if (!receivedDone) {
          if (await trySilentFallback()) {
            return;
          }
          stopTypewriter();
          setError(
            new ApiError({
              status: 502,
              code: 'UPSTREAM_ERROR',
              message: 'Stream ended before completion. Please retry.',
              requestId: createClientRequestId(),
            })
          );
          setStatus('error');
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        if (runIdRef.current !== runId) return;

        const apiErr =
          err instanceof ApiError
            ? err
            : new ApiError({
                status: 500,
                code: 'UPSTREAM_ERROR',
                message: 'Failed to optimize prompt. Please try again.',
                requestId: createClientRequestId(),
              });

        if (shouldAutoRecover(apiErr) && (await trySilentFallback())) {
          return;
        }

        stopTypewriter();
        setError(apiErr);
        setStatus('error');
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
      }
    },
    [stopTypewriter, startTypewriterLoop, finalizeResult]
  );

  const generate = useCallback(
    async (params: GenerateActionParams) => {
      const idempotencyKey = `gen_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      lastRequestRef.current = { kind: 'generate', params, idempotencyKey };
      setActiveKind('generate');
      await executeStream(
        apiEndpoints.generateUrl,
        {
          idea: params.idea,
          target: params.target,
          mode: params.mode,
          contextSummary: params.contextSummary,
          canvasArchitecture: params.canvasArchitecture,
          stream: true,
        },
        { 'Idempotency-Key': idempotencyKey },
        (signal) =>
          api.generatePrompt(
            {
              idea: params.idea,
              target: params.target,
              mode: params.mode,
              contextSummary: params.contextSummary,
              canvasArchitecture: params.canvasArchitecture,
            },
            { idempotencyKey, signal }
          )
      );
    },
    [executeStream]
  );

  const regenerate = useCallback(
    async (params: RegenerateActionParams) => {
      lastRequestRef.current = { kind: 'regenerate', params };
      setActiveKind('regenerate');
      const body = params.id
        ? {
            id: params.id,
            variationSeed: params.variationSeed,
            stream: true,
          }
        : {
            idea: params.idea,
            target: params.target,
            mode: params.mode,
            variationSeed: params.variationSeed,
            contextSummary: params.contextSummary,
            canvasArchitecture: params.canvasArchitecture,
            stream: true,
          };

      await executeStream(apiEndpoints.regenerateUrl, body, undefined, (signal) =>
        api.regeneratePrompt(
          params.id
            ? {
                id: params.id,
                variationSeed: params.variationSeed,
                stream: false,
              }
            : {
                idea: params.idea,
                target: params.target,
                mode: params.mode,
                variationSeed: params.variationSeed,
                contextSummary: params.contextSummary,
                canvasArchitecture: params.canvasArchitecture,
                stream: false,
              },
          signal
        )
      );
    },
    [executeStream]
  );

  const shorten = useCallback(
    async (params: ShortenActionParams) => {
      lastRequestRef.current = { kind: 'shorten', params };
      setActiveKind('shorten');
      const reduction = params.targetReductionPercent ?? 30;
      await executeStream(
        apiEndpoints.shortenUrl,
        {
          prompt: params.prompt,
          target: params.target,
          mode: params.mode,
          targetReductionPercent: reduction,
          stream: true,
        },
        undefined,
        (signal) =>
          api.shortenPrompt(
            {
              prompt: params.prompt,
              target: params.target,
              mode: params.mode,
              targetReductionPercent: reduction,
              stream: false,
            },
            signal
          )
      );
    },
    [executeStream]
  );

  const refine = useCallback(
    async (params: RefineActionParams) => {
      lastRequestRef.current = { kind: 'refine', params };
      setActiveKind('refine');
      await executeStream(
        apiEndpoints.refineUrl,
        {
          id: params.id,
          instruction: params.instruction,
          currentPrompt: params.currentPrompt,
          idea: params.idea,
          target: params.target,
          mode: params.mode,
          stream: true,
        },
        undefined,
        (signal) =>
          api.refinePrompt(
            {
              id: params.id,
              instruction: params.instruction,
              currentPrompt: params.currentPrompt,
              idea: params.idea,
              target: params.target,
              mode: params.mode,
            },
            signal
          )
      );
    },
    [executeStream]
  );

  const retry = useCallback(async () => {
    const last = lastRequestRef.current;
    if (!last) return;
    if (last.kind === 'generate') {
      setActiveKind('generate');
      await executeStream(
        apiEndpoints.generateUrl,
        {
          idea: last.params.idea,
          target: last.params.target,
          mode: last.params.mode,
          contextSummary: last.params.contextSummary,
          canvasArchitecture: last.params.canvasArchitecture,
          stream: true,
        },
        { 'Idempotency-Key': last.idempotencyKey },
        (signal) =>
          api.generatePrompt(
            {
              idea: last.params.idea,
              target: last.params.target,
              mode: last.params.mode,
              contextSummary: last.params.contextSummary,
              canvasArchitecture: last.params.canvasArchitecture,
            },
            { idempotencyKey: last.idempotencyKey, signal }
          )
      );
    } else if (last.kind === 'regenerate') {
      await regenerate(last.params);
    } else if (last.kind === 'shorten') {
      await shorten(last.params);
    } else {
      await refine(last.params);
    }
  }, [executeStream, regenerate, shorten, refine]);

  const setLoadedResult = useCallback(
    (loaded: GeneratePromptResponse | null) => {
      runIdRef.current += 1;
      stopTypewriter();
      abortRef.current?.abort();
      abortRef.current = null;
      fullTextRef.current = loaded?.prompt ?? '';
      displayedLenRef.current = loaded?.prompt.length ?? 0;
      streamDoneRef.current = Boolean(loaded);
      pendingResultRef.current = null;
      setResult(loaded);
      setStreamedText(loaded?.prompt ?? '');
      setError(null);
      setActiveKind(null);
      setStatus(loaded ? 'success' : 'idle');
    },
    [stopTypewriter]
  );

  return {
    status,
    activeKind,
    streamedText,
    result,
    error,
    isLoading: status === 'loading',
    isStreaming: status === 'streaming',
    isBusy: status === 'loading' || status === 'streaming',
    generate,
    regenerate,
    shorten,
    refine,
    cancel,
    retry,
    setLoadedResult,
  };
}
