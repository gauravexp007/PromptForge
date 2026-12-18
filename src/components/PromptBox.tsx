import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  Check,
  Copy,
  FileCode2,
  ImagePlus,
  Layers,
  Loader2,
  Mic,
  Plus,
  RefreshCw,
  Square,
  Upload,
  X,
} from 'lucide-react';
import {
  MODE_OPTIONS,
  PLACEHOLDER_EXAMPLES,
  SAMPLE_CONTEXT_FILES,
  TARGET_LABELS,
  TARGET_OPTIONS,
  THINKING_WORDS,
} from '../data/uiConfig';
import { useVoiceDictation } from '../hooks/useVoiceDictation';
import { ApiError, api } from '../lib/api';
import type {
  AnalyzeImageResponse,
  ContextAttachment,
  ModeKey,
  TargetKey,
  TranscribeVoiceResponse,
} from '../types/prompt';
import {
  extractImageFromDataTransfer,
  prepareImageForAnalysis,
  type PreparedImagePayload,
} from '../utils/imageUpload';
import {
  DEFAULT_SHORTCUTS,
  formatShortcutInline,
  insertNewlineAtCursor,
  matchesShortcut,
  type ShortcutMap,
} from '../utils/shortcuts';
import { ToolbarDropdown } from './ToolbarDropdown';
import { TokenMeter } from './TokenMeter';
import { MOTION_EASE_IN, MOTION_EASE_OUT } from './MotionPrimitives';

interface PromptBoxProps {
  value: string;
  onChange: (value: string) => void;
  target: TargetKey;
  onTargetChange: (target: TargetKey) => void;
  isTargetAuto?: boolean;
  autoDetectedTarget?: TargetKey | null;
  onResetAutoTarget?: () => void;
  onSuggestedTarget?: (target: TargetKey) => void;
  mode: ModeKey;
  onModeChange: (mode: ModeKey) => void;
  attachments: ContextAttachment[];
  onToggleAttachment: (attachment: ContextAttachment) => void;
  onAddCustomAttachment: (attachment: ContextAttachment) => void;
  onRemoveAttachment: (id: string) => void;
  inputTokens: number;
  estimatedOutputTokens: number;
  isBusy: boolean;
  error: string | null;
  onFocusChange?: (focused: boolean) => void;
  onActivityChange?: (thinking: boolean) => void;
  onNotify?: (message: string) => void;
  onSubmit: () => void;
  onCancel?: () => void;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
  shortcuts?: ShortcutMap;
  glowDismissed?: boolean;
}

interface VisualReferenceState {
  id: string;
  attachmentId: string;
  prepared: PreparedImagePayload;
  status: 'analyzing' | 'ready' | 'error';
  analysis: AnalyzeImageResponse | null;
  errorMessage: string | null;
}

interface VoiceCaptureBanner {
  transcript: string;
  cleanedIdea: string;
  showingRaw: boolean;
  basePrefix: string;
}

const INPUT_KIND_LABELS: Record<AnalyzeImageResponse['inputKind'], string> = {
  screenshot: 'UI Screenshot',
  wireframe: 'Wireframe',
  sketch: 'Sketch',
  design: 'Design Mockup',
};

function formatSeconds(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const PromptBox: React.FC<PromptBoxProps> = ({
  value,
  onChange,
  target,
  onTargetChange,
  isTargetAuto = false,
  autoDetectedTarget = null,
  onResetAutoTarget,
  onSuggestedTarget,
  mode,
  onModeChange,
  attachments,
  onToggleAttachment,
  onAddCustomAttachment,
  onRemoveAttachment,
  inputTokens,
  estimatedOutputTokens,
  isBusy,
  error,
  onFocusChange,
  onActivityChange,
  onNotify,
  onSubmit,
  onCancel,
  textareaRef: externalRef,
  shortcuts = DEFAULT_SHORTCUTS,
  glowDismissed = false,
}) => {
  const internalRef = useRef<HTMLTextAreaElement>(null);
  const textareaRef = externalRef ?? internalRef;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const attachMenuRef = useRef<HTMLDivElement>(null);
  const imageAbortRef = useRef<AbortController | null>(null);
  const dragDepthRef = useRef(0);

  const prefersReducedMotion = useReducedMotion();
  const [focused, setFocused] = useState(false);
  const [placeholderIdx, setPlaceholderIdx] = useState(0);
  const [thinkingQueue, setThinkingQueue] = useState<string[]>(THINKING_WORDS);
  const [thinkingIdx, setThinkingIdx] = useState(0);
  const [attachOpen, setAttachOpen] = useState(false);
  const [launchingText, setLaunchingText] = useState<{ id: number; text: string } | null>(null);
  const [multimodalError, setMultimodalError] = useState<string | null>(null);
  const [isDraggingImage, setIsDraggingImage] = useState(false);
  const [visualRef, setVisualRef] = useState<VisualReferenceState | null>(null);
  const [voiceBanner, setVoiceBanner] = useState<VoiceCaptureBanner | null>(null);
  const launchTimerRef = useRef<number | null>(null);

  const valueRef = useRef(value);
  valueRef.current = value;

  const isVisualAnalyzing = visualRef?.status === 'analyzing';

  const handleVoiceResult = useCallback(
    (res: TranscribeVoiceResponse) => {
      setMultimodalError(null);
      const current = valueRef.current.trim();
      const nextText = current ? `${current}\n${res.cleanedIdea}` : res.cleanedIdea;
      onChange(nextText);

      if (res.transcript.trim().toLowerCase() !== res.cleanedIdea.trim().toLowerCase()) {
        setVoiceBanner({
          transcript: res.transcript,
          cleanedIdea: res.cleanedIdea,
          showingRaw: false,
          basePrefix: current,
        });
      } else {
        setVoiceBanner(null);
      }

      if (res.suggestedTarget && isTargetAuto) {
        onSuggestedTarget?.(res.suggestedTarget);
      }

      onNotify?.('Voice converted into a clean build prompt');
      window.requestAnimationFrame(() => {
        const el = textareaRef.current;
        if (el) {
          el.focus();
          el.setSelectionRange(nextText.length, nextText.length);
        }
      });
    },
    [isTargetAuto, onChange, onNotify, onSuggestedTarget, textareaRef]
  );

  const handleVoiceError = useCallback(
    (message: string) => {
      setMultimodalError(message);
      onNotify?.(message);
    },
    [onNotify]
  );

  const voice = useVoiceDictation({
    existingText: value,
    target,
    onResult: handleVoiceResult,
    onError: handleVoiceError,
  });

  const [copiedImagePrompt, setCopiedImagePrompt] = useState(false);

  const isVoiceActive = voice.status !== 'idle';
  const isPromptBoxThinking =
    visualRef?.status === 'analyzing' || voice.status === 'transcribing';

  useEffect(() => {
    if (!copiedImagePrompt) return;
    const t = window.setTimeout(() => setCopiedImagePrompt(false), 1600);
    return () => window.clearTimeout(t);
  }, [copiedImagePrompt]);

  useEffect(() => {
    onActivityChange?.(isPromptBoxThinking);
    return () => onActivityChange?.(false);
  }, [isPromptBoxThinking, onActivityChange]);

  // Clear visual preview when its linked attachment is externally cleared (e.g. after submit)
  useEffect(() => {
    if (
      visualRef &&
      visualRef.status === 'ready' &&
      !attachments.some((a) => a.id === visualRef.attachmentId)
    ) {
      setVisualRef(null);
    }
  }, [attachments, visualRef]);

  useEffect(() => {
    if (value.trim().length === 0 && voiceBanner) {
      setVoiceBanner(null);
    }
  }, [value, voiceBanner]);

  useEffect(() => {
    if (prefersReducedMotion || value.length > 0) return;
    const interval = window.setInterval(() => {
      setPlaceholderIdx((prev) => (prev + 1) % PLACEHOLDER_EXAMPLES.length);
    }, 4200);
    return () => window.clearInterval(interval);
  }, [prefersReducedMotion, value.length]);

  // Shuffle & dynamically rotate unique thinking words while busy
  useEffect(() => {
    if (!isBusy) return;
    const shuffled = [...THINKING_WORDS];
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    setThinkingQueue(shuffled);
    setThinkingIdx(0);

    const interval = window.setInterval(() => {
      setThinkingIdx((prev) => (prev + 1) % shuffled.length);
    }, 1650);
    return () => window.clearInterval(interval);
  }, [isBusy]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = Math.min(Math.max(el.scrollHeight, 54), 220);
    el.style.height = `${nextHeight}px`;
  }, [value, textareaRef]);

  useEffect(() => {
    if (!attachOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (attachMenuRef.current && !attachMenuRef.current.contains(e.target as Node)) {
        setAttachOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (matchesShortcut(e, shortcuts.closeDialog) || e.key === 'Escape') {
        setAttachOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [attachOpen, shortcuts.closeDialog]);

  // Allow Escape to cancel active voice capture cleanly
  useEffect(() => {
    if (!isVoiceActive) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        voice.cancel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isVoiceActive, voice]);

  useEffect(() => {
    return () => {
      if (launchTimerRef.current) window.clearTimeout(launchTimerRef.current);
      imageAbortRef.current?.abort();
    };
  }, []);

  const runVisualAnalysis = useCallback(
    async (prepared: PreparedImagePayload, existingVisualId?: string) => {
      imageAbortRef.current?.abort();
      const controller = new AbortController();
      imageAbortRef.current = controller;

      // Remove previous visual context attachment if replacing
      if (visualRef?.attachmentId) {
        onRemoveAttachment(visualRef.attachmentId);
      }

      const id = existingVisualId ?? `vis_${Date.now()}`;
      const attachmentId = `visual-${id}`;
      setMultimodalError(null);
      setVisualRef({
        id,
        attachmentId,
        prepared,
        status: 'analyzing',
        analysis: null,
        errorMessage: null,
      });

      try {
        const userNotes = valueRef.current.trim();
        const analysis = await api.analyzeScreenshot(
          {
            imageBase64: prepared.base64,
            mimeType: prepared.mimeType,
            notes: userNotes.length > 0 && userNotes.length <= 1000 ? userNotes : undefined,
            target,
            mode,
          },
          controller.signal
        );

        setVisualRef({
          id,
          attachmentId,
          prepared,
          status: 'ready',
          analysis,
          errorMessage: null,
        });

        const visualContextSummary = [
          `${INPUT_KIND_LABELS[analysis.inputKind]}: ${analysis.title}`,
          `Layout: ${analysis.layoutHierarchy}`,
          `Visual system: ${analysis.visualSystem}`,
          analysis.components.length > 0 ? `Components: ${analysis.components.join(', ')}` : '',
        ]
          .filter(Boolean)
          .join(' | ');

        const approxTokens = Math.max(
          18,
          Math.min(220, Math.ceil(visualContextSummary.length / 4))
        );
        onAddCustomAttachment({
          id: attachmentId,
          name: `${analysis.title} (${INPUT_KIND_LABELS[analysis.inputKind]})`,
          tokens: approxTokens,
          summary: visualContextSummary,
        });

        // Populate prompt textarea cleanly with the structured build prompt
        onChange(analysis.structuredIdea);
        setVoiceBanner(null);

        if (analysis.suggestedTarget && isTargetAuto) {
          onSuggestedTarget?.(analysis.suggestedTarget);
        }

        onNotify?.(
          `Generated website build prompt from ${INPUT_KIND_LABELS[analysis.inputKind].toLowerCase()} with Gemini`
        );
        window.requestAnimationFrame(() => {
          textareaRef.current?.focus();
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        const message =
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : 'Could not analyze screenshot. Please retry.';
        setVisualRef({
          id,
          attachmentId,
          prepared,
          status: 'error',
          analysis: null,
          errorMessage: message,
        });
        setMultimodalError(message);
      } finally {
        if (imageAbortRef.current === controller) {
          imageAbortRef.current = null;
        }
      }
    },
    [
      isTargetAuto,
      mode,
      onAddCustomAttachment,
      onChange,
      onNotify,
      onRemoveAttachment,
      onSuggestedTarget,
      target,
      textareaRef,
      visualRef?.attachmentId,
    ]
  );

  const handleProcessVisualFile = useCallback(
    async (file: File) => {
      if (isBusy) return;
      setMultimodalError(null);
      setAttachOpen(false);
      try {
        const prepared = await prepareImageForAnalysis(file);
        await runVisualAnalysis(prepared);
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Could not process image file. Try a PNG, JPEG, or WebP screenshot.';
        setMultimodalError(message);
        onNotify?.(message);
      }
    },
    [isBusy, onNotify, runVisualAnalysis]
  );

  const handleRemoveVisualRef = useCallback(() => {
    imageAbortRef.current?.abort();
    imageAbortRef.current = null;
    if (visualRef?.attachmentId) {
      onRemoveAttachment(visualRef.attachmentId);
    }
    setVisualRef(null);
    setMultimodalError(null);
  }, [onRemoveAttachment, visualRef]);

  const handleToggleVoiceRaw = () => {
    if (!voiceBanner) return;
    const nextShowingRaw = !voiceBanner.showingRaw;
    const body = nextShowingRaw ? voiceBanner.transcript : voiceBanner.cleanedIdea;
    const combined = voiceBanner.basePrefix ? `${voiceBanner.basePrefix}\n${body}` : body;
    setVoiceBanner({ ...voiceBanner, showingRaw: nextShowingRaw });
    onChange(combined);
  };

  const triggerSubmit = () => {
    if (isBusy || isVoiceActive || isVisualAnalyzing) return;
    const trimmed = value.trim();
    setVoiceBanner(null);
    setMultimodalError(null);
    if (visualRef?.status === 'error') {
      setVisualRef(null);
    }
    if (trimmed && !prefersReducedMotion) {
      if (launchTimerRef.current) window.clearTimeout(launchTimerRef.current);
      const id = Date.now();
      setLaunchingText({ id, text: trimmed });
      launchTimerRef.current = window.setTimeout(() => {
        setLaunchingText((curr) => (curr?.id === id ? null : curr));
      }, 360);
    }
    onSubmit();
  };

  const handleFocus = () => {
    setFocused(true);
    onFocusChange?.(true);
  };

  const handleBlur = () => {
    setFocused(false);
    onFocusChange?.(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      e.key === 'Tab' &&
      !e.shiftKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      value.length === 0 &&
      !isBusy &&
      !isVoiceActive
    ) {
      e.preventDefault();
      const suggested = PLACEHOLDER_EXAMPLES[placeholderIdx];
      if (suggested) {
        onChange(suggested);
        window.requestAnimationFrame(() => {
          const el = textareaRef.current;
          if (el) {
            el.focus();
            el.setSelectionRange(suggested.length, suggested.length);
          }
        });
      }
      return;
    }

    if (matchesShortcut(e, shortcuts.optimizePrompt)) {
      e.preventDefault();
      if (!isBusy && !isVoiceActive && !isVisualAnalyzing) triggerSubmit();
      return;
    }

    if (matchesShortcut(e, shortcuts.insertNewline)) {
      const isNativeEnterNewline =
        e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.altKey;
      if (!isNativeEnterNewline) {
        e.preventDefault();
        insertNewlineAtCursor(e.currentTarget, value, onChange);
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pastedImage = extractImageFromDataTransfer(e.clipboardData);
    if (pastedImage) {
      e.preventDefault();
      void handleProcessVisualFile(pastedImage);
    }
  };

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingImage(true);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDraggingImage(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingImage(false);

    const droppedImage = extractImageFromDataTransfer(e.dataTransfer);
    if (droppedImage) {
      void handleProcessVisualFile(droppedImage);
      return;
    }

    // Fallback: attach non-image text/code file if dropped
    const fallbackFile = e.dataTransfer.files?.[0];
    if (fallbackFile) {
      const approxTokens = Math.max(8, Math.min(180, Math.round(fallbackFile.size / 18)));
      onAddCustomAttachment({
        id: `upload-${Date.now()}`,
        name: fallbackFile.name,
        tokens: approxTokens,
        summary: `Attached local context (${(fallbackFile.size / 1024).toFixed(1)} KB)`,
      });
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type.startsWith('image/')) {
      void handleProcessVisualFile(file);
      e.target.value = '';
      return;
    }
    const approxTokens = Math.max(8, Math.min(180, Math.round(file.size / 18)));
    onAddCustomAttachment({
      id: `upload-${Date.now()}`,
      name: file.name,
      tokens: approxTokens,
      summary: `Attached local context (${(file.size / 1024).toFixed(1)} KB)`,
    });
    setAttachOpen(false);
    e.target.value = '';
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    void handleProcessVisualFile(file);
    e.target.value = '';
  };

  const visibleCodeAttachments = attachments.filter((a) => !a.id.startsWith('visual-'));
  const combinedError = error ?? multimodalError;

  return (
    <div data-theme-section="textbox" className="w-full min-w-0 max-w-[760px]">
      <div
        className="pf-prompt-shell"
        data-focused={focused || isDraggingImage || voice.status === 'recording' ? 'true' : 'false'}
        data-loading={isBusy || isVisualAnalyzing || voice.status === 'transcribing' ? 'true' : 'false'}
        data-glow-exit={glowDismissed ? 'true' : 'false'}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {/* Wide diffused ambient color bloom that spreads around the box */}
        <div aria-hidden="true" className="pf-prompt-spread-glow">
          <div className="pf-glow-clip">
            <div className="pf-conic-disc" />
            <div className="pf-conic-disc-mix" />
          </div>
        </div>

        {/* Crisp rotating multicolor gradient border rim */}
        <div aria-hidden="true" className="pf-prompt-border-mask">
          <div className="pf-conic-disc" />
          <div className="pf-conic-disc-mix" />
        </div>

        <div className="relative z-10 flex min-h-[144px] flex-col justify-between rounded-[26px] border border-slate-900/[0.08] bg-white/[0.97] px-4.5 pt-4 pb-3 shadow-[0_14px_38px_rgba(15,23,42,0.08)] sm:px-5 sm:pt-4.5 sm:pb-3.5 dark:border-white/[0.06] dark:bg-[#18181b]/[0.97] dark:shadow-none">
          {/* Drag-and-drop overlay for UI screenshots & rough wireframes */}
          <AnimatePresence>
            {isDraggingImage && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.14 }}
                className="pointer-events-none absolute inset-1.5 z-30 flex flex-col items-center justify-center rounded-[21px] border-2 border-dashed border-[#7c5cff]/75 bg-white/92 px-6 text-center backdrop-blur-md dark:bg-[#141418]/92"
              >
                <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#7c5cff]/14 text-[#6d4aff] dark:bg-[#7c5cff]/20 dark:text-[#b49dff]">
                  <ImagePlus className="h-5 w-5" />
                </div>
                <p className="text-[14.5px] font-medium text-slate-900 dark:text-white/95">
                  Drop website image or wireframe to generate a build prompt
                </p>
                <p className="mt-0.5 text-[12px] text-slate-500 dark:text-white/50">
                  Gemini extracts layout, visual tokens &amp; components into a ready-to-use prompt
                </p>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Screenshot / Sketch visual reference card */}
          <AnimatePresence initial={false}>
            {visualRef && (
              <motion.div
                key={visualRef.id}
                initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.985 }}
                transition={{ duration: 0.2, ease: MOTION_EASE_OUT }}
                className="mb-3 flex items-start gap-3 rounded-[18px] border border-slate-900/[0.09] bg-slate-900/[0.03] p-2.5 dark:border-white/[0.09] dark:bg-white/[0.035]"
              >
                <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-[12px] border border-slate-900/10 bg-slate-100 dark:border-white/10 dark:bg-black/40">
                  <img
                    src={visualRef.prepared.previewUrl}
                    alt={visualRef.prepared.fileName}
                    className="h-full w-full object-cover"
                  />
                  {visualRef.status === 'analyzing' && (
                    <div className="absolute inset-0 flex items-center justify-center bg-slate-950/45 backdrop-blur-[1px]">
                      <Loader2 className="h-4 w-4 animate-spin text-white" />
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-[12.5px] font-medium text-slate-900 dark:text-white/92">
                          {visualRef.analysis?.title ?? visualRef.prepared.fileName}
                        </span>
                        <span className="rounded-md bg-[#7c5cff]/12 px-1.5 py-0.5 text-[10.5px] font-medium text-[#5e3df0] dark:bg-[#7c5cff]/20 dark:text-[#c0adff]">
                          {visualRef.analysis
                            ? INPUT_KIND_LABELS[visualRef.analysis.inputKind]
                            : `${visualRef.prepared.width}×${visualRef.prepared.height}`}
                        </span>
                      </div>

                      {visualRef.status === 'analyzing' && (
                        <p className="mt-1 flex items-center gap-1.5 text-[12px] text-slate-600 dark:text-white/60">
                          <Layers className="h-3.5 w-3.5 shrink-0 text-[#7c5cff]" />
                          <span>Generating efficient website build prompt with Gemini…</span>
                        </p>
                      )}

                      {visualRef.status === 'ready' && visualRef.analysis && (
                        <>
                          <p className="mt-0.5 line-clamp-1 text-[11.5px] text-slate-600 dark:text-white/55">
                            {visualRef.analysis.layoutHierarchy}
                          </p>
                          {visualRef.analysis.components.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-1">
                              {visualRef.analysis.components.slice(0, 4).map((comp) => (
                                <span
                                  key={comp}
                                  className="rounded-md border border-slate-900/[0.08] bg-white/80 px-1.5 py-0.5 text-[10.5px] text-slate-700 dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-white/70"
                                >
                                  {comp}
                                </span>
                              ))}
                              {visualRef.analysis.components.length > 4 && (
                                <span className="px-1 text-[10.5px] font-mono text-slate-500 dark:text-white/45">
                                  +{visualRef.analysis.components.length - 4}
                                </span>
                              )}
                            </div>
                          )}
                        </>
                      )}

                      {visualRef.status === 'error' && (
                        <p className="mt-1 text-[11.5px] text-red-600 dark:text-red-300">
                          {visualRef.errorMessage ?? 'Analysis failed.'}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {visualRef.status === 'error' && (
                        <button
                          type="button"
                          onClick={() => void runVisualAnalysis(visualRef.prepared, visualRef.id)}
                          title="Retry visual analysis"
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-900/10 bg-white px-2 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-white/12 dark:bg-white/[0.06] dark:text-white/80 dark:hover:bg-white/[0.12]"
                        >
                          <RefreshCw className="h-3 w-3" />
                          <span>Retry</span>
                        </button>
                      )}
                      {visualRef.status === 'ready' && visualRef.analysis && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              if (!visualRef.analysis) return;
                              void navigator.clipboard?.writeText(visualRef.analysis.structuredIdea);
                              setCopiedImagePrompt(true);
                              onNotify?.('Website prompt copied to clipboard');
                            }}
                            title="Copy generated website prompt"
                            className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-900/10 bg-white px-2 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-white/12 dark:bg-white/[0.06] dark:text-white/80 dark:hover:bg-white/[0.12]"
                          >
                            {copiedImagePrompt ? (
                              <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            <span className="hidden sm:inline">
                              {copiedImagePrompt ? 'Copied' : 'Copy'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (visualRef.analysis) {
                                onChange(visualRef.analysis.structuredIdea);
                                onNotify?.('Re-applied website build prompt');
                              }
                            }}
                            title="Re-insert website build prompt from this image"
                            className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-900/10 bg-white px-2 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-white/12 dark:bg-white/[0.06] dark:text-white/75 dark:hover:bg-white/[0.12]"
                          >
                            <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                            <span className="hidden sm:inline">Prompt ready</span>
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={handleRemoveVisualRef}
                        aria-label="Remove screenshot reference"
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-900/10 hover:text-slate-900 dark:text-white/45 dark:hover:bg-white/10 dark:hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Compact voice cleanup toggle strip after dictation */}
          <AnimatePresence initial={false}>
            {voiceBanner && !isVoiceActive && (
              <motion.div
                key="voice-banner"
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16 }}
                className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#7c5cff]/20 bg-[#7c5cff]/[0.06] px-2.5 py-1.5 text-[11.5px] text-slate-700 dark:border-[#7c5cff]/25 dark:bg-[#7c5cff]/[0.1] dark:text-white/80"
              >
                <div className="flex items-center gap-1.5">
                  <Mic className="h-3.5 w-3.5 shrink-0 text-[#6d4aff] dark:text-[#a892ff]" />
                  <span>
                    {voiceBanner.showingRaw
                      ? 'Showing verbatim voice transcript'
                      : 'Voice sharpened into a clean build idea'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleToggleVoiceRaw}
                    className="rounded-md border border-slate-900/10 bg-white/85 px-2 py-0.5 text-[11px] font-medium text-slate-700 transition-colors hover:bg-white dark:border-white/15 dark:bg-white/10 dark:text-white/85 dark:hover:bg-white/15"
                  >
                    {voiceBanner.showingRaw ? 'Use cleaned' : 'Use raw'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setVoiceBanner(null)}
                    aria-label="Dismiss voice notice"
                    className="flex h-5 w-5 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-900/10 hover:text-slate-900 dark:text-white/45 dark:hover:bg-white/10 dark:hover:text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Code / workspace file attachments */}
          <AnimatePresence initial={false}>
            {visibleCodeAttachments.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.15 }}
                className="mb-3 flex flex-wrap items-center gap-2"
              >
                {visibleCodeAttachments.map((file) => (
                  <span
                    key={file.id}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-900/10 bg-slate-900/[0.04] py-1 pl-2.5 pr-1.5 text-[12px] text-slate-700 dark:border-white/10 dark:bg-white/[0.05] dark:text-white/80"
                  >
                    <FileCode2 className="h-3.5 w-3.5 text-[#6d4aff] dark:text-[#7c5cff]" />
                    <span className="max-w-[160px] truncate font-mono">{file.name}</span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-white/40">
                      +{file.tokens}t
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemoveAttachment(file.id)}
                      aria-label={`Remove ${file.name}`}
                      className="flex h-5 w-5 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-900/10 hover:text-slate-900 dark:text-white/45 dark:hover:bg-white/10 dark:hover:text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </motion.div>
            )}
          </AnimatePresence>

          <div className="relative flex-1">
            {value.length === 0 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 overflow-hidden pr-2 text-[15.5px] leading-[1.55] text-slate-400 sm:text-[16px] dark:text-white/45"
              >
                <AnimatePresence mode="wait">
                  <motion.span
                    key={placeholderIdx}
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                    transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                    className="block"
                  >
                    <span>{PLACEHOLDER_EXAMPLES[placeholderIdx]}</span>
                    <kbd className="ml-2 inline-block -translate-y-[1px] rounded-md border border-slate-900/15 bg-slate-900/[0.05] px-1.5 py-0.5 font-mono text-[10.5px] leading-none text-slate-500 dark:border-white/15 dark:bg-white/[0.06] dark:text-white/50">
                      Tab
                    </kbd>
                  </motion.span>
                </AnimatePresence>
              </div>
            )}

            <AnimatePresence>
              {launchingText && (
                <motion.div
                  key={launchingText.id}
                  aria-hidden="true"
                  initial={{ opacity: 0.92, y: 0, scale: 0.99 }}
                  animate={{ opacity: 0, y: -42, scale: 1.01 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.34, ease: MOTION_EASE_OUT }}
                  className="pointer-events-none absolute inset-x-0 top-0 z-20 line-clamp-2 text-[15.5px] leading-[1.55] text-slate-900 sm:text-[16px] dark:text-white/92"
                >
                  {launchingText.text}
                </motion.div>
              )}
            </AnimatePresence>

            <textarea
              ref={textareaRef}
              value={value}
              onChange={(e) => {
                if (multimodalError) setMultimodalError(null);
                onChange(e.target.value);
              }}
              onFocus={handleFocus}
              onBlur={handleBlur}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              disabled={isBusy}
              rows={2}
              aria-label="Describe what you want to build, speak an idea, or paste a UI screenshot"
              className="relative z-10 block min-h-[54px] w-full resize-none bg-transparent text-[15.5px] leading-[1.55] text-slate-900 outline-none placeholder:text-transparent disabled:opacity-60 sm:text-[16px] dark:text-white/90"
            />
          </div>

          {/* Live Voice Dictation Ribbon */}
          <AnimatePresence>
            {isVoiceActive && (
              <motion.div
                key="voice-active-bar"
                initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
                transition={{ duration: 0.16, ease: MOTION_EASE_OUT }}
                aria-live="polite"
                className={`mb-2.5 mt-1.5 flex items-center justify-between gap-2.5 rounded-2xl border px-3 py-2 text-[12.5px] ${
                  voice.status === 'recording'
                    ? 'border-rose-500/30 bg-rose-500/[0.07] text-rose-700 dark:border-rose-400/30 dark:bg-rose-500/[0.11] dark:text-rose-200'
                    : 'border-[#7c5cff]/30 bg-[#7c5cff]/[0.07] text-[#5e3df0] dark:border-[#7c5cff]/35 dark:bg-[#7c5cff]/[0.12] dark:text-[#d0c1ff]'
                }`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  {voice.status === 'recording' ? (
                    prefersReducedMotion ? (
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-rose-500" />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="flex h-4 w-5 shrink-0 items-center justify-between gap-[2px]"
                      >
                        {voice.levels.map((lvl, idx) => (
                          <span
                            key={idx}
                            className="w-[3px] rounded-full bg-rose-500 transition-[height] duration-75 dark:bg-rose-400"
                            style={{ height: `${Math.round(4 + lvl * 12)}px` }}
                          />
                        ))}
                      </span>
                    )
                  ) : (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                  )}

                  <span className="shrink-0 font-mono text-[11.5px] font-medium tabular-nums">
                    {voice.status === 'recording'
                      ? formatSeconds(voice.elapsedSeconds)
                      : 'Polishing…'}
                  </span>

                  <span className="truncate text-[12px] opacity-85">
                    {voice.status === 'recording'
                      ? voice.livePreview || 'Speak your rough idea naturally…'
                      : 'Converting speech into a clean build prompt'}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {voice.status === 'recording' && (
                    <button
                      type="button"
                      onClick={voice.stop}
                      className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11.5px] font-medium text-white transition-colors hover:bg-rose-700 dark:bg-rose-500 dark:hover:bg-rose-400"
                    >
                      Done
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={voice.cancel}
                    aria-label="Cancel voice dictation"
                    title="Cancel (Esc)"
                    className="flex h-6 w-6 items-center justify-center rounded-lg text-current opacity-75 transition-colors hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/10"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {combinedError && (
              <motion.div
                role="alert"
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16 }}
                className="mb-3 mt-1 flex items-center justify-between gap-2 rounded-2xl border border-red-500/25 bg-red-500/[0.08] px-3.5 py-2 text-[13px] text-red-700 dark:text-red-200"
              >
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                  <span>{combinedError}</span>
                </div>
                {multimodalError && !error && (
                  <button
                    type="button"
                    onClick={() => setMultimodalError(null)}
                    aria-label="Dismiss error"
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-red-600/75 hover:bg-red-500/15 hover:text-red-700 dark:text-red-300/80"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
            <div ref={attachMenuRef} className="relative flex items-center gap-2">
              <button
                type="button"
                data-theme-section="buttons"
                onClick={() => setAttachOpen((prev) => !prev)}
                disabled={isBusy}
                aria-label="Attach context, screenshot, or files"
                aria-expanded={attachOpen}
                title="Attach screenshot, sketch, or workspace files"
                className={`relative flex h-9 w-9 items-center justify-center rounded-full border transition-all duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 disabled:cursor-not-allowed disabled:opacity-50 ${
                  attachOpen
                    ? 'border-slate-900/20 bg-slate-900/[0.09] text-slate-950 dark:border-white/20 dark:bg-white/[0.1] dark:text-white'
                    : visualRef
                      ? 'border-[#7c5cff]/45 bg-[#7c5cff]/12 text-[#6d4aff] dark:bg-[#7c5cff]/20 dark:text-[#c4b5fd]'
                      : 'border-slate-900/10 bg-slate-900/[0.035] text-slate-600 hover:border-slate-900/20 hover:bg-slate-900/[0.07] hover:text-slate-950 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/75 dark:hover:border-white/20 dark:hover:bg-white/[0.09] dark:hover:text-white'
                }`}
              >
                {isVisualAnalyzing ? (
                  <Loader2 className="h-[16px] w-[16px] animate-spin" />
                ) : (
                  <Plus
                    className={`h-[18px] w-[18px] transition-transform duration-150 ${
                      attachOpen ? 'rotate-45' : ''
                    }`}
                  />
                )}
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.md,.json,.yaml,.yml,.ts,.tsx,.prisma"
                onChange={handleFileUpload}
                className="hidden"
              />

              <input
                ref={imageInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleImageUpload}
                className="hidden"
              />

              <AnimatePresence>
                {attachOpen && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.96, y: -6 }}
                    animate={{
                      opacity: 1,
                      scale: 1,
                      y: 0,
                      transition: { duration: 0.18, ease: MOTION_EASE_OUT },
                    }}
                    exit={{
                      opacity: 0,
                      scale: 0.96,
                      y: -4,
                      transition: { duration: 0.12, ease: MOTION_EASE_IN },
                    }}
                    style={{ transformOrigin: 'top left' }}
                    className="absolute left-0 top-full z-40 mt-2 w-[278px] max-w-[calc(100vw-3rem)] rounded-[20px] border border-slate-900/12 bg-white/98 p-2 shadow-[0_18px_48px_rgba(15,23,42,0.16)] backdrop-blur-xl dark:border-white/12 dark:bg-[#1c1c20]/98 dark:shadow-[0_20px_48px_rgba(0,0,0,0.65)]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setAttachOpen(false);
                        imageInputRef.current?.click();
                      }}
                      className="mb-1.5 flex w-full items-center gap-2.5 rounded-[14px] border border-[#7c5cff]/20 bg-[#7c5cff]/[0.06] px-2.5 py-2 text-left transition-colors hover:bg-[#7c5cff]/[0.12] dark:border-[#7c5cff]/25 dark:bg-[#7c5cff]/[0.12] dark:hover:bg-[#7c5cff]/[0.18]"
                    >
                      <ImagePlus className="h-4 w-4 shrink-0 text-[#6d4aff] dark:text-[#a892ff]" />
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-medium text-slate-900 dark:text-white/95">
                          Website image to prompt…
                        </div>
                        <div className="truncate text-[11px] text-slate-500 dark:text-white/50">
                          Upload, drop, or paste (Ctrl+V) screenshot
                        </div>
                      </div>
                    </button>

                    <div className="px-2.5 pb-1.5 pt-1 text-[11.5px] font-medium text-slate-500 dark:text-white/45">
                      Attach workspace context
                    </div>
                    <div className="space-y-1">
                      {SAMPLE_CONTEXT_FILES.map((ctx) => {
                        const selected = attachments.some((a) => a.id === ctx.id);
                        return (
                          <button
                            key={ctx.id}
                            type="button"
                            onClick={() => onToggleAttachment(ctx)}
                            className={`flex w-full items-start justify-between gap-2.5 rounded-[14px] px-2.5 py-2 text-left transition-colors ${
                              selected
                                ? 'bg-slate-900/[0.08] text-slate-950 dark:bg-white/[0.09] dark:text-white'
                                : 'text-slate-700 hover:bg-slate-900/[0.05] dark:text-white/80 dark:hover:bg-white/[0.06]'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="truncate font-mono text-[12.5px] text-slate-900 dark:text-white/90">
                                {ctx.name}
                              </div>
                              <div className="truncate text-[11px] text-slate-500 dark:text-white/45">
                                {ctx.summary}
                              </div>
                            </div>
                            {selected ? (
                              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6d4aff] dark:text-[#7c5cff]" />
                            ) : (
                              <span className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-400 dark:text-white/35">
                                +{ctx.tokens}t
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    <div className="mt-1.5 border-t border-slate-900/[0.08] pt-1.5 dark:border-white/[0.08]">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="flex w-full items-center gap-2 rounded-[12px] px-2.5 py-2 text-[12.5px] text-slate-700 transition-colors hover:bg-slate-900/[0.06] hover:text-slate-950 dark:text-white/75 dark:hover:bg-white/[0.07] dark:hover:text-white"
                      >
                        <Upload className="h-3.5 w-3.5 text-slate-500 dark:text-white/50" />
                        <span>Upload code or doc file…</span>
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div className="flex max-w-full flex-wrap items-center justify-end gap-2">
              <ToolbarDropdown
                label="Target"
                value={target}
                options={TARGET_OPTIONS}
                onChange={onTargetChange}
                disabled={isBusy}
                align="right"
                isAuto={isTargetAuto}
                headerNote={
                  isTargetAuto
                    ? 'Auto-matched to your text'
                    : autoDetectedTarget
                      ? 'Manual override active'
                      : undefined
                }
                resetAutoLabel={
                  !isTargetAuto && autoDetectedTarget && autoDetectedTarget !== target
                    ? `Use ${TARGET_LABELS[autoDetectedTarget]}`
                    : undefined
                }
                onResetAuto={
                  !isTargetAuto && autoDetectedTarget && autoDetectedTarget !== target
                    ? onResetAutoTarget
                    : undefined
                }
              />

              <ToolbarDropdown
                label="Mode"
                value={mode}
                options={MODE_OPTIONS}
                onChange={onModeChange}
                disabled={isBusy}
                align="right"
              />

              {/* Compact Voice-to-Prompt Dictation trigger */}
              <button
                type="button"
                data-theme-section="buttons"
                onClick={voice.toggle}
                disabled={isBusy || voice.status === 'transcribing'}
                aria-label={
                  voice.status === 'recording'
                    ? 'Stop recording and convert to prompt'
                    : voice.status === 'transcribing'
                      ? 'Converting voice to prompt'
                      : 'Dictate prompt idea with microphone'
                }
                aria-pressed={voice.status === 'recording'}
                title={
                  voice.status === 'recording'
                    ? 'Stop & convert speech to prompt'
                    : 'Voice-to-prompt dictation'
                }
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-all duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 ${
                  voice.status === 'recording'
                    ? 'border-rose-500/60 bg-rose-500/15 text-rose-600 shadow-[0_0_0_3px_rgba(244,63,94,0.14)] dark:bg-rose-500/20 dark:text-rose-300'
                    : voice.status === 'transcribing'
                      ? 'border-[#7c5cff]/50 bg-[#7c5cff]/15 text-[#6d4aff] dark:bg-[#7c5cff]/20 dark:text-[#c4b5fd]'
                      : 'border-slate-900/10 bg-slate-900/[0.035] text-slate-600 hover:border-slate-900/20 hover:bg-slate-900/[0.07] hover:text-slate-950 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/65 dark:hover:border-white/20 dark:hover:bg-white/[0.09] dark:hover:text-white'
                } disabled:cursor-not-allowed disabled:opacity-50`}
              >
                {voice.status === 'recording' ? (
                  <Square className="h-[13px] w-[13px] fill-current" />
                ) : voice.status === 'transcribing' ? (
                  <Loader2 className="h-[15px] w-[15px] animate-spin" />
                ) : (
                  <Mic className="h-[16px] w-[16px]" />
                )}
              </button>

              {(() => {
                const isStopMode = Boolean(isBusy && onCancel);
                const disableGenerate = !isStopMode && (isBusy || isVoiceActive || isVisualAnalyzing);
                return (
                  <motion.button
                    type="button"
                    data-theme-section="buttons"
                    layout={!prefersReducedMotion}
                    transition={{
                      layout: { duration: 0.36, ease: [0.4, 0, 0.2, 1] },
                    }}
                    onClick={isStopMode ? onCancel : triggerSubmit}
                    disabled={disableGenerate}
                    data-state={isStopMode ? 'stop' : 'generate'}
                    aria-label={isStopMode ? 'Cancel prompt generation' : 'Generate prompt'}
                    className="pf-pearl-btn shrink-0"
                  >
                    <span aria-hidden="true" className="pf-pearl-glow" />

                    <AnimatePresence initial={false}>
                      {isStopMode && (
                        <motion.span
                          key="orbit-ring"
                          aria-hidden="true"
                          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.94 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
                          transition={{ duration: 0.28, ease: [0.4, 0, 0.2, 1] }}
                          className="pf-orbit-ring z-[3]"
                        />
                      )}
                    </AnimatePresence>

                    <motion.div
                      layout={!prefersReducedMotion}
                      transition={{
                        layout: { duration: 0.36, ease: [0.4, 0, 0.2, 1] },
                      }}
                      className="pf-pearl-wrap"
                    >
                      <AnimatePresence mode="popLayout" initial={false}>
                        {isStopMode ? (
                          <motion.span
                            key="stop-content"
                            initial={
                              prefersReducedMotion
                                ? { opacity: 0 }
                                : { opacity: 0, y: 8, scale: 0.88 }
                            }
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={
                              prefersReducedMotion
                                ? { opacity: 0 }
                                : { opacity: 0, y: -8, scale: 0.88 }
                            }
                            transition={{ duration: 0.26, ease: [0.4, 0, 0.2, 1] }}
                            className="pf-pearl-content"
                          >
                            <Square className="h-3 w-3 shrink-0 fill-current text-rose-200" />
                            <span>Stop</span>
                          </motion.span>
                        ) : (
                          <motion.span
                            key="generate-content"
                            initial={
                              prefersReducedMotion
                                ? { opacity: 0 }
                                : { opacity: 0, y: 8, scale: 0.88 }
                            }
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={
                              prefersReducedMotion
                                ? { opacity: 0 }
                                : { opacity: 0, y: -8, scale: 0.88 }
                            }
                            transition={{ duration: 0.26, ease: [0.4, 0, 0.2, 1] }}
                            className="pf-pearl-content"
                          >
                            <span aria-hidden="true" className="pf-pearl-stars">
                              <span className="pf-pearl-star-idle">✧</span>
                              <span className="pf-pearl-star-hover">✦</span>
                            </span>
                            <span>Generate</span>
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </motion.div>
                  </motion.button>
                );
              })()}
            </div>
          </div>

          <div className="mt-2.5 flex items-center justify-between border-t border-slate-900/[0.07] pt-2 dark:border-white/[0.06]">
            {isBusy ? (
              <span
                aria-live="polite"
                className="inline-flex items-center gap-2 text-[12.5px] text-slate-700 dark:text-white/75"
              >
                <span className="relative flex h-2 w-2 shrink-0">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#9c82ff] opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-[#7c5cff]" />
                </span>
                <span className="relative inline-flex h-4.5 items-center overflow-hidden">
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span
                      key={thinkingQueue[thinkingIdx] ?? 'Concocting…'}
                      initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                      transition={{ duration: 0.24, ease: [0.4, 0, 0.2, 1] }}
                      className="inline-block font-medium tracking-[-0.01em] text-slate-800 dark:text-white/80"
                    >
                      {thinkingQueue[thinkingIdx] ?? 'Concocting…'}
                    </motion.span>
                  </AnimatePresence>
                </span>
              </span>
            ) : value.length > 0 ? (
              <span className="hidden text-[11.5px] text-slate-400 sm:inline dark:text-white/30">
                Press{' '}
                <kbd className="font-mono text-slate-600 dark:text-white/45">
                  {formatShortcutInline(shortcuts.optimizePrompt)}
                </kbd>{' '}
                to generate ·{' '}
                <kbd className="font-mono text-slate-600 dark:text-white/45">
                  {formatShortcutInline(shortcuts.insertNewline)}
                </kbd>{' '}
                for newline
              </span>
            ) : null}
            <div className="ml-auto">
              <TokenMeter
                inputTokens={inputTokens}
                estimatedOutputTokens={estimatedOutputTokens}
                isGenerating={isBusy}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
