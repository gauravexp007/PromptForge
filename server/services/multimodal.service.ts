import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { Logger } from 'pino';
import { z } from 'zod';
import {
  TargetSchema,
  type AnalyzeImageRequest,
  type AnalyzeImageResponse,
  type TargetKey,
  type TranscribeVoiceRequest,
  type TranscribeVoiceResponse,
  type VisualInputKind,
} from '../types/api.ts';
import { AppError, extractStatusCode, isAbortError } from '../utils/errors.ts';

const TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';
const MULTIMODAL_MODEL = 'gemini-4-hydrogen';

const VoiceCleanupOutputSchema = z.object({
  cleanedIdea: z.string().trim().min(1),
  suggestedTarget: TargetSchema.optional(),
});

const ImageAnalysisOutputSchema = z.object({
  title: z.string().trim().min(1).max(120),
  inputKind: z.enum(['screenshot', 'wireframe', 'sketch', 'design']).default('screenshot'),
  summary: z.string().trim().min(1).max(400),
  structuredIdea: z.string().trim().min(1).max(4000),
  layoutHierarchy: z.string().trim().min(1).max(600),
  visualSystem: z.string().trim().min(1).max(500),
  components: z.array(z.string().trim().min(1).max(80)).max(12).default([]),
  suggestedTarget: TargetSchema.optional(),
});

function raceWithAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    return Promise.reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
  }

  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
    };

    signal.addEventListener('abort', onAbort, { once: true });

    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (err: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

function mapMultimodalError(err: unknown, actionLabel: string): AppError {
  if (err instanceof AppError) return err;

  if (isAbortError(err)) {
    return new AppError({
      statusCode: 504,
      code: 'UPSTREAM_TIMEOUT',
      message: `${actionLabel} timed out or was cancelled.`,
      cause: err,
    });
  }

  const status = extractStatusCode(err);
  const rawMessage = err instanceof Error ? err.message : '';

  if (status === 429) {
    return new AppError({
      statusCode: 429,
      code: 'RATE_LIMITED',
      message: 'Gemini API rate limit reached. Please wait a moment and try again.',
      retryAfterSeconds: 5,
      cause: err,
    });
  }

  if (status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(rawMessage)) {
    return new AppError({
      statusCode: 502,
      code: 'UPSTREAM_ERROR',
      message: 'Gemini API key is missing or invalid. Please check GEMINI_API_KEY in Settings > Secrets.',
      cause: err,
    });
  }

  if (status === 408 || status === 504) {
    return new AppError({
      statusCode: 504,
      code: 'UPSTREAM_TIMEOUT',
      message: `${actionLabel} timed out before completing.`,
      cause: err,
    });
  }

  if (status === 503 || /UNAVAILABLE|high demand|overloaded/i.test(rawMessage)) {
    return new AppError({
      statusCode: 503,
      code: 'UPSTREAM_ERROR',
      message: 'Gemini is temporarily busy. Please retry in a few seconds.',
      retryAfterSeconds: 3,
      cause: err,
    });
  }

  return new AppError({
    statusCode: 502,
    code: 'UPSTREAM_ERROR',
    message: `${actionLabel} failed. Please try again with a clear input.`,
    cause: err,
  });
}

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

function normalizeAudioMime(mimeType: TranscribeVoiceRequest['mimeType']): string {
  if (mimeType === 'audio/x-m4a') return 'audio/mp4';
  return mimeType;
}

export class MultimodalService {
  private readonly ai: GoogleGenAI;
  private readonly apiKey: string;
  private readonly isMock: boolean;
  private readonly logger: Logger;

  constructor(options: {
    apiKey: string;
    providerMode: 'gemini' | 'mock';
    logger: Logger;
  }) {
    this.apiKey = options.apiKey;
    this.isMock = options.providerMode === 'mock';
    this.logger = options.logger;
    this.ai = new GoogleGenAI({
      apiKey: options.apiKey || undefined,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }

  private assertConfigured(): void {
    const key = this.apiKey || process.env.GEMINI_API_KEY?.trim() || '';
    if (!key || key === 'MY_GEMINI_API_KEY') {
      throw new AppError({
        statusCode: 502,
        code: 'UPSTREAM_ERROR',
        message: 'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets.',
      });
    }
  }

  async transcribeVoice(
    input: TranscribeVoiceRequest & { signal: AbortSignal }
  ): Promise<TranscribeVoiceResponse> {
    const startedAt = Date.now();

    if (this.isMock) {
      const transcript =
        'Build a lightweight team standup web app with daily check-in threads, blocker tags, and a compact timeline.';
      return {
        transcript,
        cleanedIdea:
          'Build a lightweight team standup web app featuring daily check-in threads, color-coded blocker tags, and a compact chronological timeline.',
        suggestedTarget: input.target ?? 'web',
        model: 'mock-transcribe',
        latencyMs: Date.now() - startedAt,
      };
    }

    this.assertConfigured();

    try {
      const audioPart = {
        inlineData: {
          mimeType: normalizeAudioMime(input.mimeType),
          data: input.audioBase64.replace(/\s+/g, ''),
        },
      };

      const transcribeResponse = await this.ai.models.generateContent({
        model: TRANSCRIBE_MODEL,
        contents: {
          parts: [
            audioPart,
            {
              text: 'Transcribe this spoken audio accurately. Output only the verbatim spoken words without timestamps, speaker labels, or commentary.',
            },
          ],
        },
        config: {
          abortSignal: input.signal,
        },
      });

      const transcript = (transcribeResponse.text ?? '').trim();
      if (!transcript) {
        throw new AppError({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: 'No clear speech was detected in the recording. Please try speaking closer to the mic.',
        });
      }

      // Clean and sharpen rough spoken dictation into a crisp build-ready prompt idea
      let cleanedIdea = transcript;
      let suggestedTarget: TargetKey | undefined = input.target;

      try {
        const cleanupPrompt = [
          'Convert the following spoken rough idea into a clean, concise, build-ready prompt input for an AI software builder.',
          'Rules:',
          '- Remove filler words (um, uh, like, you know), hesitations, false starts, and repetitions.',
          '- Preserve every concrete product requirement, feature, layout cue, data entity, and constraint the speaker mentioned.',
          '- Keep it tight and natural (1 to 4 crisp sentences), never inventing unrequested features.',
          '- Pick the best matching target platform from: web, mobile, desktop, saas, paas, ecommerce, extension, cli, game, agent.',
          input.existingText ? `Existing draft context in prompt box: ${input.existingText}` : '',
          `Spoken transcript: """${transcript}"""`,
        ]
          .filter(Boolean)
          .join('\n');

        const polishResponse = await this.ai.models.generateContent({
          model: MULTIMODAL_MODEL,
          contents: cleanupPrompt,
          config: {
            abortSignal: input.signal,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                cleanedIdea: {
                  type: Type.STRING,
                  description: 'Clean, concise, build-ready prompt idea distilled from the spoken transcript.',
                },
                suggestedTarget: {
                  type: Type.STRING,
                  enum: [
                    'web',
                    'mobile',
                    'desktop',
                    'saas',
                    'paas',
                    'ecommerce',
                    'extension',
                    'cli',
                    'game',
                    'agent',
                  ],
                  description: 'Most appropriate software target platform.',
                },
              },
              required: ['cleanedIdea'],
            },
          },
        });

        const rawJson = stripMarkdownFences(polishResponse.text ?? '');
        if (rawJson) {
          const parsed = VoiceCleanupOutputSchema.safeParse(JSON.parse(rawJson));
          if (parsed.success) {
            cleanedIdea = parsed.data.cleanedIdea;
            if (parsed.data.suggestedTarget) {
              suggestedTarget = parsed.data.suggestedTarget;
            }
          }
        }
      } catch (polishErr) {
        // Non-fatal: still return the accurate verbatim transcript if cleanup fails
        this.logger.warn(
          { err: polishErr instanceof Error ? polishErr.message : String(polishErr) },
          'Voice polish step fell back to verbatim transcript'
        );
      }

      return {
        transcript,
        cleanedIdea,
        suggestedTarget,
        model: TRANSCRIBE_MODEL,
        latencyMs: Date.now() - startedAt,
      };
    } catch (err) {
      throw mapMultimodalError(err, 'Voice transcription');
    }
  }

  async analyzeImage(
    input: AnalyzeImageRequest & { signal: AbortSignal }
  ): Promise<AnalyzeImageResponse> {
    const startedAt = Date.now();

    if (this.isMock) {
      return {
        title: 'SaaS Analytics Dashboard Layout',
        inputKind: 'wireframe',
        summary: 'Left navigation rail paired with KPI summary cards, a primary trend chart, and a filterable table.',
        structuredIdea: [
          'GOAL: Build the exact SaaS analytics web dashboard shown in the uploaded design with React, TypeScript, and Tailwind CSS.',
          'LAYOUT & SECTIONS:',
          '- Fixed 240px left navigation sidebar (brand header, primary workspace links, user footer) collapsing to a mobile drawer.',
          '- Sticky top bar with global search input, date-range selector, and primary CTA button.',
          '- 4-column KPI metric summary strip above a 2-column body: primary time-series chart alongside a sortable recent activity table.',
          'VISUAL SYSTEM: Crisp elevated cards with 1px hairline borders, tabular numerals, high-contrast typography, and single indigo accent.',
          'INTERACTIVE & RESPONSIVE: Full keyboard focus states, loading/empty states, and smooth mobile grid stacking.',
        ].join('\n'),
        layoutHierarchy: 'Fixed left sidebar (240px) + sticky header + 4-column KPI strip + 2-column chart/feed body.',
        visualSystem: 'Clean neutral surface palette with crisp hairline borders, high-contrast tabular numerals, and a single indigo accent.',
        components: [
          'Collapsible Sidebar Nav',
          'Sticky Filter Header',
          'KPI Metric Cards',
          'Time-Series Chart',
          'Sortable Activity Table',
        ],
        suggestedTarget: input.target ?? 'saas',
        model: 'mock-vision',
        latencyMs: Date.now() - startedAt,
      };
    }

    this.assertConfigured();

    const modeHint = input.mode ?? 'balanced';
    const wordBudget =
      modeHint === 'concise'
        ? '110-165 words'
        : modeHint === 'detailed'
          ? '240-360 words'
          : '165-250 words';

    try {
      const systemInstruction = [
        'You are a principal frontend architect and visual-to-prompt compiler.',
        'Your task is to inspect an uploaded website screenshot, UI mockup, Figma frame, wireframe, or hand-drawn sketch and produce the single most token-efficient, faithful developer build prompt to recreate that exact website or interface.',
        'Rules:',
        '- Reconstruct the visible layout topology top-to-bottom (header/navbar, sidebars, hero geometry, multi-column grids, cards, forms, charts, tables, footer).',
        '- Capture the exact visual system: light/dark polarity, background/card/border hues (approximate hex or descriptive color tokens), typography scale & weight contrast, corner radii, spacing density, gradients/glass effects.',
        '- List concrete interactive controls, navigation triggers, filters, states (loading/empty/error/hover), and responsive behavior across desktop, tablet, and mobile.',
        '- Preserve visible copy structure, labels, and content slots faithfully without filler adjectives or generic fluff.',
        `- Keep "structuredIdea" tightly structured (${wordBudget}) using clean uppercase labels: GOAL:, STACK:, LAYOUT & SECTIONS:, VISUAL SYSTEM:, INTERACTIONS & RESPONSIVE:.`,
      ].join('\n');

      const analysisPrompt = [
        'Analyze the attached image and generate an efficient, production-ready prompt to develop this exact website/interface.',
        input.notes ? `Incorporate user requirements/notes: "${input.notes}"` : '',
        input.target ? `Preferred target platform hint: ${input.target}` : '',
        `Prompt density mode: ${modeHint} (${wordBudget} for "structuredIdea").`,
        'Return strict JSON matching the schema.',
      ]
        .filter(Boolean)
        .join('\n');

      const interaction = await raceWithAbort(
        this.ai.interactions.create({
          model: MULTIMODAL_MODEL,
          system_instruction: systemInstruction,
          input: [
            {
              type: 'image',
              mime_type: input.mimeType,
              data: input.imageBase64.replace(/\s+/g, ''),
            },
            {
              type: 'text',
              text: analysisPrompt,
            },
          ],
          generation_config: {
            thinking_level: 'low',
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                title: {
                  type: 'string',
                  description: 'Short 3-6 word title naming the website or UI shown.',
                },
                inputKind: {
                  type: 'string',
                  enum: ['screenshot', 'wireframe', 'sketch', 'design'],
                  description: 'Kind of visual reference uploaded.',
                },
                summary: {
                  type: 'string',
                  description: 'One-sentence summary of the website purpose and core layout.',
                },
                structuredIdea: {
                  type: 'string',
                  description:
                    'Token-efficient, ready-to-use developer prompt that reproduces the exact website layout, colors, typography, sections, and interactions shown in the image.',
                },
                layoutHierarchy: {
                  type: 'string',
                  description: 'Concise top-to-bottom structural summary of regions, grids, and navigation.',
                },
                visualSystem: {
                  type: 'string',
                  description: 'Exact theme polarity, color palette cues, typography contrast, and surface treatment.',
                },
                components: {
                  type: 'array',
                  items: { type: 'string' },
                  description: 'List of 4 to 10 concrete UI sections/components visible in the image.',
                },
                suggestedTarget: {
                  type: 'string',
                  enum: [
                    'web',
                    'mobile',
                    'desktop',
                    'saas',
                    'paas',
                    'ecommerce',
                    'extension',
                    'cli',
                    'game',
                    'agent',
                  ],
                  description: 'Best matching target platform for building this UI.',
                },
              },
              required: [
                'title',
                'inputKind',
                'summary',
                'structuredIdea',
                'layoutHierarchy',
                'visualSystem',
                'components',
              ],
            },
          },
          store: false,
        }),
        input.signal
      );

      const rawText = stripMarkdownFences(interaction.output_text ?? '');
      if (!rawText) {
        throw new AppError({
          statusCode: 502,
          code: 'UPSTREAM_ERROR',
          message: 'Vision model returned an empty analysis. Please try another screenshot.',
        });
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawText);
      } catch {
        throw new AppError({
          statusCode: 502,
          code: 'UPSTREAM_ERROR',
          message: 'Could not parse visual analysis output. Please retry.',
        });
      }

      const validated = ImageAnalysisOutputSchema.safeParse(parsedJson);
      if (!validated.success) {
        throw new AppError({
          statusCode: 502,
          code: 'UPSTREAM_ERROR',
          message: 'Visual analysis output was incomplete. Please retry.',
        });
      }

      const data = validated.data;
      return {
        title: data.title,
        inputKind: data.inputKind as VisualInputKind,
        summary: data.summary,
        structuredIdea: data.structuredIdea,
        layoutHierarchy: data.layoutHierarchy,
        visualSystem: data.visualSystem,
        components: data.components,
        suggestedTarget: data.suggestedTarget ?? input.target,
        model: MULTIMODAL_MODEL,
        latencyMs: Date.now() - startedAt,
      };
    } catch (err) {
      throw mapMultimodalError(err, 'Screenshot analysis');
    }
  }
}
