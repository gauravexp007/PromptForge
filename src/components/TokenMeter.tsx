import React from 'react';

interface TokenMeterProps {
  inputTokens: number;
  estimatedOutputTokens: number;
  isGenerating?: boolean;
}

export const TokenMeter: React.FC<TokenMeterProps> = ({
  inputTokens,
  estimatedOutputTokens,
  isGenerating = false,
}) => {
  const hasInput = inputTokens > 0;

  return (
    <div
      aria-live="polite"
      className={`flex items-center justify-end gap-1.5 font-mono text-[12px] tabular-nums transition-colors duration-200 ${
        hasInput
          ? 'text-slate-600 dark:text-white/50'
          : 'text-slate-400 dark:text-white/30'
      }`}
    >
      {isGenerating ? (
        <span className="text-slate-600 dark:text-white/60">Optimizing token density…</span>
      ) : (
        <>
          <span>Input {inputTokens}</span>
          <span aria-hidden="true" className="text-slate-300 dark:text-white/30">
            →
          </span>
          <span>Output ~{estimatedOutputTokens} tokens</span>
        </>
      )}
    </div>
  );
};
