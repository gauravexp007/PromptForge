import { useEffect, useState } from 'react';
import type { ModeKey } from '../../server/types/api';
import { api } from '../lib/api';

function estimateOutputFromInput(inputTokens: number, mode: ModeKey): number {
  if (inputTokens <= 0) return 0;
  const targets: Record<ModeKey, { min: number; max: number; factor: number }> = {
    concise: { min: 200, max: 520, factor: 1.45 },
    balanced: { min: 380, max: 980, factor: 2.15 },
    detailed: { min: 650, max: 1750, factor: 3.1 },
  };
  const cfg = targets[mode];
  const scaled = Math.round(cfg.min + inputTokens * cfg.factor);
  return Math.min(scaled, cfg.max);
}

export function useTokenCount(
  text: string,
  mode: ModeKey,
  extraAttachmentTokens = 0,
  debounceMs = 300
) {
  const [tokens, setTokens] = useState(0);
  const [isCounting, setIsCounting] = useState(false);

  useEffect(() => {
    const trimmed = text.trim();
    if (!trimmed) {
      setTokens(0);
      setIsCounting(false);
      return;
    }

    const controller = new AbortController();
    setIsCounting(true);

    const timer = window.setTimeout(async () => {
      try {
        const res = await api.countTokens(trimmed, controller.signal);
        if (!controller.signal.aborted) {
          setTokens(res.tokens);
          setIsCounting(false);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (!controller.signal.aborted) {
          // Graceful local fallback only if API unreachable
          setTokens(Math.max(1, Math.ceil(trimmed.length / 4)));
          setIsCounting(false);
        }
      }
    }, debounceMs);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [text, debounceMs]);

  const inputTokens = tokens > 0 ? tokens + extraAttachmentTokens : 0;
  const estimatedOutputTokens = estimateOutputFromInput(inputTokens, mode);

  return {
    inputTokens,
    estimatedOutputTokens,
    isCounting,
  };
}
