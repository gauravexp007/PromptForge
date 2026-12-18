export type {
  AnalyzeIdeaResponse,
  AnalyzeImageResponse,
  ArrangeCanvasConnectionDTO,
  ArrangeCanvasResponse,
  ArrangeCanvasStageDTO,
  CanvasArchitectureDTO,
  CanvasEdgeDTO,
  CanvasNodeDTO,
  ErrorCode,
  ErrorEnvelope,
  GeneratePromptRequest,
  GeneratePromptResponse,
  HealthResponse,
  HistoryItemDTO,
  HistoryListResponse,
  InterviewProjectBriefDTO,
  InterviewQuestionDTO,
  InterviewQuestionOption,
  InterviewQuestionsResponse,
  InterviewQuestionType,
  ModeKey,
  PromptMetaDTO,
  PromptTokensDTO,
  PromptTurnDTO,
  RefinePromptRequest,
  SavedItemDTO,
  SavedListResponse,
  SuggestBlocksResponse,
  SuggestedBlockConnectionDTO,
  TargetKey,
  TemplateCategory,
  TemplateDTO,
  TemplateIconKey,
  TokenCountResponse,
  TranscribeVoiceResponse,
  UpdatePromptMetaRequest,
  VisualInputKind,
} from '../../server/types/api';

export type NavSection =
  | 'new-prompt'
  | 'playground'
  | 'my-prompts'
  | 'saved'
  | 'templates'
  | 'usage'
  | 'docs';

export interface ContextAttachment {
  id: string;
  name: string;
  tokens: number;
  summary: string;
}

export interface PlaygroundToggles {
  // Architecture & Code
  includeTechStack: boolean;
  strictTypes: boolean;
  modularArchitecture: boolean;
  apiContracts: boolean;
  // UI & Experience
  responsiveSpec: boolean;
  edgeStates: boolean;
  accessibilityAA: boolean;
  darkModeSupport: boolean;
  // Quality & Safety
  securityHardening: boolean;
  performanceBudget: boolean;
  unitTests: boolean;
  seoMetadata: boolean;
  // Prompt Style
  zeroBoilerplate: boolean;
  tokenLean: boolean;
  acceptanceCriteria: boolean;
  stepByStepPlan: boolean;
}

export interface NotificationItem {
  id: string;
  title: string;
  detail: string;
  time: string;
  unread: boolean;
}
