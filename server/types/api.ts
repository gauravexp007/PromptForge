import { z } from 'zod';

export const TargetSchema = z.enum([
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
]);
export type TargetKey = z.infer<typeof TargetSchema>;

export const ModeSchema = z.enum(['concise', 'balanced', 'detailed']);
export type ModeKey = z.infer<typeof ModeSchema>;

export const ErrorCodeSchema = z.enum([
  'VALIDATION_ERROR',
  'RATE_LIMITED',
  'UPSTREAM_TIMEOUT',
  'UPSTREAM_ERROR',
  'NOT_FOUND',
  'UNAUTHORIZED',
  'INTERNAL',
]);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

export interface ErrorEnvelope {
  error: {
    code: ErrorCode;
    message: string;
    requestId: string;
    details?: Record<string, unknown> | Array<{ path: string; message: string }>;
  };
}

export interface HealthResponse {
  status: 'ok';
  uptime: number;
  version: string;
  provider: 'gemini' | 'mock';
}

export const TokenCountRequestSchema = z.object({
  text: z.string().max(50000, 'Text exceeds 50,000 character limit'),
});
export type TokenCountRequest = z.infer<typeof TokenCountRequestSchema>;

export interface TokenCountResponse {
  tokens: number;
}

export const CanvasNodeSchema = z.object({
  instanceId: z.string().trim().min(1).max(120),
  blockId: z.string().trim().min(1).max(80),
  x: z.number().finite().min(-20000).max(20000),
  y: z.number().finite().min(-20000).max(20000),
  note: z.string().trim().max(280).optional(),
});
export type CanvasNodeDTO = z.infer<typeof CanvasNodeSchema>;

export const CanvasEdgeSchema = z.object({
  id: z.string().trim().min(1).max(140),
  fromNodeId: z.string().trim().min(1).max(120),
  toNodeId: z.string().trim().min(1).max(120),
  label: z.string().trim().min(1).max(48),
});
export type CanvasEdgeDTO = z.infer<typeof CanvasEdgeSchema>;

export const CanvasArchitectureSchema = z.object({
  nodes: z.array(CanvasNodeSchema).min(1).max(60),
  edges: z.array(CanvasEdgeSchema).max(120).default([]),
});
export type CanvasArchitectureDTO = z.infer<typeof CanvasArchitectureSchema>;

export const GeneratePromptRequestSchema = z.object({
  idea: z
    .string()
    .trim()
    .min(1, 'Idea is required')
    .max(4000, 'Idea must be 4,000 characters or fewer'),
  target: TargetSchema,
  mode: ModeSchema,
  stream: z.boolean().optional().default(false),
  contextSummary: z.string().trim().max(2000).optional(),
  canvasArchitecture: CanvasArchitectureSchema.optional(),
});
export type GeneratePromptRequest = z.infer<typeof GeneratePromptRequestSchema>;

export interface PromptTokensDTO {
  input: number;
  output: number;
  savedPercent: number;
}

export interface PromptMetaDTO {
  target: TargetKey;
  mode: ModeKey;
  model: string;
  latencyMs: number;
}

export interface GeneratePromptResponse {
  id: string;
  prompt: string;
  tokens: PromptTokensDTO;
  meta: PromptMetaDTO;
  canvasArchitecture?: CanvasArchitectureDTO;
}

export const RegenerateByIdSchema = z.object({
  id: z.string().trim().min(1, 'History id is required').max(128),
  variationSeed: z.number().int().min(0).max(1_000_000).optional(),
  stream: z.boolean().optional().default(false),
});

export const RegenerateByIdeaSchema = z.object({
  idea: z
    .string()
    .trim()
    .min(1, 'Idea is required')
    .max(4000, 'Idea must be 4,000 characters or fewer'),
  target: TargetSchema,
  mode: ModeSchema,
  variationSeed: z.number().int().min(0).max(1_000_000).optional(),
  stream: z.boolean().optional().default(false),
  contextSummary: z.string().trim().max(2000).optional(),
  canvasArchitecture: CanvasArchitectureSchema.optional(),
});

export const RegeneratePromptRequestSchema = z.union([
  RegenerateByIdSchema,
  RegenerateByIdeaSchema,
]);
export type RegeneratePromptRequest = z.infer<typeof RegeneratePromptRequestSchema>;

export const ShortenPromptRequestSchema = z.object({
  prompt: z
    .string()
    .trim()
    .min(1, 'Prompt text is required')
    .max(12000, 'Prompt exceeds 12,000 character limit'),
  targetReductionPercent: z.number().int().min(5).max(70).optional().default(30),
  target: TargetSchema.optional().default('web'),
  mode: ModeSchema.optional().default('concise'),
  stream: z.boolean().optional().default(false),
});
export type ShortenPromptRequest = z.infer<typeof ShortenPromptRequestSchema>;

export const RefinePromptRequestSchema = z.object({
  id: z.string().trim().min(1, 'Prompt id is required').max(128),
  instruction: z
    .string()
    .trim()
    .min(1, 'Follow-up message is required')
    .max(2000, 'Follow-up message must be 2,000 characters or fewer'),
  currentPrompt: z.string().trim().max(16000).optional(),
  idea: z.string().trim().max(4000).optional(),
  target: TargetSchema.optional(),
  mode: ModeSchema.optional(),
  stream: z.boolean().optional().default(false),
});
export type RefinePromptRequest = z.infer<typeof RefinePromptRequestSchema>;

export interface PromptTurnDTO {
  id: string;
  instruction: string;
  prompt: string;
  tokens: PromptTokensDTO;
  model: string;
  latencyMs: number;
  createdAt: string;
}

export type TemplateCategory =
  | 'food'
  | 'restaurant'
  | 'drinks'
  | 'fashion'
  | 'portfolio'
  | 'tech'
  | 'hospitality'
  | 'wellness'
  | 'creative';

export type TemplateIconKey =
  | 'bakery'
  | 'recipe'
  | 'produce'
  | 'mealbox'
  | 'finedining'
  | 'sushi'
  | 'bistro'
  | 'reservation'
  | 'coffee'
  | 'cocktail'
  | 'tea'
  | 'wine'
  | 'couture'
  | 'ecommerce'
  | 'jewelry'
  | 'wardrobe'
  | 'portfolio'
  | 'photography'
  | 'architecture'
  | 'creative-dev'
  | 'saas'
  | 'agent'
  | 'web'
  | 'mobile'
  | 'desktop'
  | 'extension'
  | 'cli'
  | 'security'
  | 'hotel'
  | 'travel'
  | 'villa'
  | 'wellness'
  | 'skincare'
  | 'mindfulness'
  | 'game'
  | 'music'
  | 'film';

export interface TemplateDTO {
  id: string;
  title: string;
  category: TemplateCategory;
  iconKey: TemplateIconKey;
  target: TargetKey;
  description: string;
  idea: string;
  mode: ModeKey;
  estimatedTokens: number;
  savingsPercent: number;
}

export const PromptTagSchema = z
  .string()
  .trim()
  .min(1, 'Tag cannot be empty')
  .max(28, 'Tag must be 28 characters or fewer');

export const UpdatePromptMetaRequestSchema = z.object({
  pinned: z.boolean().optional(),
  folder: z
    .string()
    .trim()
    .max(40, 'Collection name must be 40 characters or fewer')
    .nullable()
    .optional(),
  tags: z.array(PromptTagSchema).max(10, 'Maximum 10 tags per prompt').optional(),
});
export type UpdatePromptMetaRequest = z.infer<typeof UpdatePromptMetaRequestSchema>;

export interface HistoryItemDTO {
  id: string;
  userId: string;
  idea: string;
  prompt: string;
  target: TargetKey;
  mode: ModeKey;
  tokens: PromptTokensDTO;
  model: string;
  latencyMs: number;
  createdAt: string;
  turns?: PromptTurnDTO[];
  pinned?: boolean;
  folder?: string;
  tags?: string[];
  canvasArchitecture?: CanvasArchitectureDTO;
}

export const HistoryQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().trim().min(1).max(128).optional(),
});
export type HistoryQuery = z.infer<typeof HistoryQuerySchema>;

export const CreateHistoryRequestSchema = z.object({
  idea: z.string().trim().min(1).max(4000),
  prompt: z.string().trim().min(1).max(16000),
  target: TargetSchema,
  mode: ModeSchema,
  tokens: z
    .object({
      input: z.number().int().min(0),
      output: z.number().int().min(0),
      savedPercent: z.number().min(0).max(95),
    })
    .optional(),
  model: z.string().trim().min(1).max(100).optional(),
  latencyMs: z.number().int().min(0).optional(),
  canvasArchitecture: CanvasArchitectureSchema.optional(),
});
export type CreateHistoryRequest = z.infer<typeof CreateHistoryRequestSchema>;

export interface HistoryListResponse {
  items: HistoryItemDTO[];
  nextCursor: string | null;
}

export interface SavedItemDTO {
  id: string;
  userId: string;
  promptId?: string;
  title: string;
  prompt: string;
  target?: TargetKey;
  mode?: ModeKey;
  tokens?: PromptTokensDTO;
  createdAt: string;
  pinned?: boolean;
  folder?: string;
  tags?: string[];
}

export const CreateSavedRequestSchema = z
  .object({
    promptId: z.string().trim().min(1).max(128).optional(),
    prompt: z.string().trim().min(1).max(16000).optional(),
    title: z.string().trim().min(1).max(140).optional(),
    target: TargetSchema.optional(),
    mode: ModeSchema.optional(),
    pinned: z.boolean().optional(),
    folder: z.string().trim().max(40).optional(),
    tags: z.array(PromptTagSchema).max(10).optional(),
  })
  .refine((val) => Boolean(val.promptId || val.prompt), {
    message: 'Either promptId or prompt must be provided',
    path: ['prompt'],
  });
export type CreateSavedRequest = z.infer<typeof CreateSavedRequestSchema>;

export interface SavedListResponse {
  items: SavedItemDTO[];
}

export const IdParamSchema = z.object({
  id: z.string().trim().min(1).max(128),
});

export const FeedbackReactionSchema = z.enum(['like', 'dislike']);
export type FeedbackReaction = z.infer<typeof FeedbackReactionSchema>;

export const FeedbackReasonSchema = z.enum([
  'too_verbose',
  'missing_features',
  'generic_code',
  'wrong_stack',
  'great_structure',
  'great_efficiency',
]);
export type FeedbackReason = z.infer<typeof FeedbackReasonSchema>;

export const SubmitFeedbackRequestSchema = z.object({
  promptId: z.string().trim().min(1).max(128),
  reaction: FeedbackReactionSchema.nullable(),
  reason: FeedbackReasonSchema.optional(),
  note: z.string().trim().max(300).optional(),
  target: TargetSchema.optional(),
  mode: ModeSchema.optional(),
  idea: z.string().trim().max(600).optional(),
  promptSnippet: z.string().trim().max(900).optional(),
  outputTokens: z.number().int().min(0).max(50000).optional(),
});
export type SubmitFeedbackRequest = z.infer<typeof SubmitFeedbackRequestSchema>;

export interface FeedbackEntryDTO {
  promptId: string;
  userId: string;
  reaction: FeedbackReaction;
  reason?: FeedbackReason;
  note?: string;
  target?: TargetKey;
  mode?: ModeKey;
  idea?: string;
  promptSnippet?: string;
  outputTokens?: number;
  updatedAt: string;
}

export interface FeedbackSummaryResponse {
  entries: Record<string, { reaction: FeedbackReaction; reason?: FeedbackReason; note?: string }>;
  stats: {
    likes: number;
    dislikes: number;
    learnedRules: string[];
  };
}

export const ALLOWED_AUDIO_MIME_TYPES = [
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-m4a',
  'audio/aac',
] as const;

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
] as const;

const BASE64_PATTERN = /^[A-Za-z0-9+/=\r\n]+$/;

export const TranscribeVoiceRequestSchema = z.object({
  audioBase64: z
    .string()
    .min(32, 'Audio recording is too short')
    .max(11_000_000, 'Audio clip exceeds maximum size limit (~8 MB)')
    .regex(BASE64_PATTERN, 'Invalid base64 audio payload'),
  mimeType: z.enum(ALLOWED_AUDIO_MIME_TYPES),
  existingText: z.string().trim().max(2000).optional(),
  target: TargetSchema.optional(),
});
export type TranscribeVoiceRequest = z.infer<typeof TranscribeVoiceRequestSchema>;

export interface TranscribeVoiceResponse {
  transcript: string;
  cleanedIdea: string;
  suggestedTarget?: TargetKey;
  model: string;
  latencyMs: number;
}

export const AnalyzeImageRequestSchema = z.object({
  imageBase64: z
    .string()
    .min(64, 'Image payload is empty or invalid')
    .max(7_500_000, 'Image exceeds maximum size limit (~5.5 MB)')
    .regex(BASE64_PATTERN, 'Invalid base64 image payload'),
  mimeType: z.enum(ALLOWED_IMAGE_MIME_TYPES),
  notes: z.string().trim().max(1000).optional(),
  target: TargetSchema.optional(),
  mode: ModeSchema.optional(),
});
export type AnalyzeImageRequest = z.infer<typeof AnalyzeImageRequestSchema>;

export type VisualInputKind = 'screenshot' | 'wireframe' | 'sketch' | 'design';

export interface AnalyzeImageResponse {
  title: string;
  inputKind: VisualInputKind;
  summary: string;
  structuredIdea: string;
  layoutHierarchy: string;
  visualSystem: string;
  components: string[];
  suggestedTarget?: TargetKey;
  model: string;
  latencyMs: number;
}

export type InterviewQuestionType = 'radio' | 'multi' | 'text';

export type InterviewQuestionDimension =
  | 'purpose'
  | 'audience_scope'
  | 'visual_style'
  | 'functionality'
  | 'layout';

export interface InterviewQuestionOption {
  value: string;
  label: string;
  hint?: string;
}

export interface InterviewQuestionDTO {
  id: string;
  dimension: InterviewQuestionDimension;
  type: InterviewQuestionType;
  question: string;
  helperText?: string;
  placeholder?: string;
  options?: InterviewQuestionOption[];
  required?: boolean;
}

export const InterviewQuestionsRequestSchema = z.object({
  idea: z
    .string()
    .trim()
    .min(1, 'Idea is required')
    .max(4000, 'Idea must be 4,000 characters or fewer'),
  target: TargetSchema.optional().default('web'),
  mode: ModeSchema.optional().default('balanced'),
  previousQuestions: z
    .array(z.string().trim().min(1).max(240))
    .max(20)
    .optional()
    .default([]),
  sessionSeed: z.number().int().min(0).max(1_000_000).optional(),
});
export type InterviewQuestionsRequest = z.infer<typeof InterviewQuestionsRequestSchema>;

export interface InterviewProjectBriefDTO {
  title: string;
  domain: string;
  overview: string;
  highlights: string[];
}

export interface InterviewQuestionsResponse {
  summary: string;
  brief: InterviewProjectBriefDTO;
  suggestedTarget?: TargetKey;
  questions: InterviewQuestionDTO[];
  model: string;
  latencyMs: number;
}

export const AnalyzeIdeaRequestSchema = z.object({
  idea: z
    .string()
    .trim()
    .min(1, 'Project brief is required')
    .max(4000, 'Project brief must be 4,000 characters or fewer'),
  target: TargetSchema.optional().default('web'),
});
export type AnalyzeIdeaRequest = z.infer<typeof AnalyzeIdeaRequestSchema>;

export interface AnalyzeIdeaResponse {
  isValid: boolean;
  reason: string;
  suggestion?: string;
  detectedDomain?: string;
  detectedFeatures?: string[];
  suggestedTarget?: TargetKey;
  model: string;
  latencyMs: number;
}

export const SuggestBlocksRequestSchema = z.object({
  idea: z
    .string()
    .trim()
    .min(1, 'Project brief is required')
    .max(4000, 'Project brief must be 4,000 characters or fewer'),
  target: TargetSchema.optional().default('web'),
  availableBlocks: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(60),
        name: z.string().trim().min(1).max(80),
        category: z.string().trim().min(1).max(40),
      })
    )
    .min(1, 'At least one block catalog item is required')
    .max(80),
});
export type SuggestBlocksRequest = z.infer<typeof SuggestBlocksRequestSchema>;

export interface SuggestedBlockConnectionDTO {
  from: string;
  to: string;
  label: string;
}

export interface SuggestBlocksResponse {
  summary: string;
  suggestedTarget?: TargetKey;
  recommendedBlockIds: string[];
  suggestedConnections: SuggestedBlockConnectionDTO[];
  model: string;
  latencyMs: number;
}

export const ArrangeCanvasNodeInputSchema = z.object({
  instanceId: z.string().trim().min(1).max(120),
  blockId: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(80),
  category: z.string().trim().min(1).max(40),
  note: z.string().trim().max(280).optional(),
});
export type ArrangeCanvasNodeInput = z.infer<typeof ArrangeCanvasNodeInputSchema>;

export const ArrangeCanvasRequestSchema = z.object({
  idea: z.string().trim().max(4000).optional().default(''),
  target: TargetSchema.optional().default('web'),
  nodes: z.array(ArrangeCanvasNodeInputSchema).min(1, 'Place at least one block to arrange').max(60),
});
export type ArrangeCanvasRequest = z.infer<typeof ArrangeCanvasRequestSchema>;

export interface ArrangeCanvasStageDTO {
  instanceId: string;
  stage: number;
  order: number;
}

export interface ArrangeCanvasConnectionDTO {
  fromInstanceId: string;
  toInstanceId: string;
  label: string;
}

export interface ArrangeCanvasResponse {
  summary: string;
  stages: ArrangeCanvasStageDTO[];
  connections: ArrangeCanvasConnectionDTO[];
  model: string;
  latencyMs: number;
}

export type SSEEvent =
  | { event: 'start'; data: { id: string } }
  | { event: 'delta'; data: { text: string } }
  | { event: 'reset'; data: Record<string, never> }
  | { event: 'done'; data: GeneratePromptResponse }
  | { event: 'error'; data: { code: ErrorCode; message: string } };
