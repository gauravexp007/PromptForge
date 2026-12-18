import type { ModeKey, TargetKey } from '../types/api.ts';

export interface LLMGenerateRequest {
  systemInstruction: string;
  userPrompt: string;
  target: TargetKey;
  mode: ModeKey;
  operation: 'generate' | 'regenerate' | 'shorten' | 'refine';
  variationSeed?: number;
  targetReductionPercent?: number;
  rawIdea?: string;
  followUpInstruction?: string;
}

export interface LLMProvider {
  readonly name: 'gemini' | 'mock';
  readonly model: string;
  generate(req: LLMGenerateRequest, signal: AbortSignal): Promise<string>;
  stream(req: LLMGenerateRequest, signal: AbortSignal): AsyncIterable<string>;
}
