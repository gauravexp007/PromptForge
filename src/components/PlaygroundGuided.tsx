import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CornerDownLeft,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type {
  ContextAttachment,
  GeneratePromptResponse,
  InterviewProjectBriefDTO,
  InterviewQuestionDTO,
  ModeKey,
  TargetKey,
  TemplateCategory,
  TemplateIconKey,
} from '../types/prompt';
import { MODE_LABELS, MODE_OPTIONS, TARGET_LABELS, TARGET_OPTIONS } from '../data/uiConfig';
import { useGeneratePrompt } from '../hooks/useGeneratePrompt';
import { api, ApiError } from '../lib/api';
import { BrandLogo } from './BrandLogo';
import { MOTION_EASE_IN, MOTION_EASE_OUT, SPRING_TACTILE } from './MotionPrimitives';
import { OutputCard, type PromptFeedbackEvent } from './OutputCard';
import { getTemplateTheme, TemplateAnimatedLogo } from './TemplateAnimatedLogo';

interface PlaygroundGuidedProps {
  idea: string;
  onIdeaChange: (val: string) => void;
  defaultTarget: TargetKey;
  defaultMode: ModeKey;
  attachments: ContextAttachment[];
  savedPromptIds: Set<string>;
  onCopy: (text: string, toastMessage?: string) => void;
  onNotify: (message: string) => void;
  onShare: (prompt: string) => void;
  onFeedback?: (event: PromptFeedbackEvent) => void;
  onToggleSavePrompt: (item: {
    id: string;
    idea: string;
    prompt: string;
    target: TargetKey;
    mode: ModeKey;
  }) => void;
  onRefreshHistory: () => void;
  onCanGenerate?: (count?: number) => boolean;
  onConsumeGuestPrompt?: () => void;
  onPromptGenerated?: (result: GeneratePromptResponse, idea: string) => void;
  onOpenInMyPrompts?: (result: GeneratePromptResponse, idea: string) => void;
  onBusyChange?: (busy: boolean) => void;
}

type GuidedPhase = 'idea' | 'loading-questions' | 'interview' | 'output';

interface QuestionAnswer {
  radioValue?: string;
  multiValues?: string[];
  textValue?: string;
  customNote?: string;
}

interface ExampleIdeaCard {
  id: string;
  title: string;
  description: string;
  idea: string;
  target: TargetKey;
  category: TemplateCategory;
  iconKey: TemplateIconKey;
}

const EXAMPLE_IDEA_CARDS: ExampleIdeaCard[] = [
  {
    id: 'ex-roastery',
    title: 'Artisan Coffee Roastery',
    description:
      'Single-origin storefront with tasting note profiles, grind selectors, and curated bean subscriptions.',
    idea: 'An artisan specialty coffee roastery website with tasting notes, grind options, and recurring subscriptions',
    target: 'ecommerce',
    category: 'drinks',
    iconKey: 'coffee',
  },
  {
    id: 'ex-portfolio',
    title: 'Design Studio Portfolio',
    description:
      'Editorial showcase featuring full-bleed case studies, tactile transitions, and direct client booking.',
    idea: 'A freelance product design studio portfolio with interactive case studies and project inquiry booking',
    target: 'web',
    category: 'portfolio',
    iconKey: 'portfolio',
  },
  {
    id: 'ex-analytics',
    title: 'Revenue Analytics Suite',
    description:
      'Executive SaaS workspace built to track recurring revenue, customer cohorts, and live team metrics.',
    idea: 'A modern SaaS analytics workspace for tracking subscription revenue, retention cohorts, and team KPIs',
    target: 'saas',
    category: 'tech',
    iconKey: 'saas',
  },
];

const DIMENSION_LABELS: Record<InterviewQuestionDTO['dimension'], string> = {
  purpose: 'Primary goal',
  audience_scope: 'Scope & features',
  visual_style: 'Visual style',
  functionality: 'Functionality',
  layout: 'Layout & details',
};

const BRIEF_LOADING_LINES = [
  'Reading your project vision & detecting domain…',
  'Drafting your analyzed project brief…',
  'Tailoring 5 focused discovery questions…',
] as const;

const SYNTHESIS_STAGES = [
  {
    phase: 'Thinking',
    line: 'Synthesizing your analyzed project brief and 5 discovery answers…',
  },
  {
    phase: 'Analyzing',
    line: 'Mapping primary user journeys, interactive flows, and edge states…',
  },
  {
    phase: 'Creating Roles',
    line: 'Assigning principal product architect, UX, and engineering personas…',
  },
  {
    phase: 'Architecting',
    line: 'Structuring page hierarchy, component seams, and data contracts…',
  },
  {
    phase: 'Computing',
    line: 'Calculating token efficiency budget and stripping redundant phrasing…',
  },
  {
    phase: 'Optimizing',
    line: 'Locking responsive breakpoints, accessibility, and strict deliverables…',
  },
  {
    phase: 'Finalizing',
    line: 'Forging your highest-efficiency build prompt…',
  },
] as const;

function resolveOptionLabel(question: InterviewQuestionDTO, value: string): string {
  const match = question.options?.find((opt) => opt.value === value);
  return match?.label ?? value;
}

function formatAnswerSummary(question: InterviewQuestionDTO, answer?: QuestionAnswer): string {
  if (!answer) return '';
  if (question.type === 'radio') {
    const rawBase = answer.radioValue?.trim() ?? '';
    const base = rawBase ? resolveOptionLabel(question, rawBase) : '';
    const note = answer.customNote?.trim() ?? '';
    if (base && note) return `${base} (${note})`;
    return base || note;
  }
  if (question.type === 'multi') {
    const vals = (answer.multiValues ?? [])
      .map((v) => v.trim())
      .filter(Boolean)
      .map((v) => resolveOptionLabel(question, v));
    const note = answer.customNote?.trim() ?? '';
    const merged = note ? [...vals, note] : vals;
    return merged.join(', ');
  }
  return answer.textValue?.trim() ?? '';
}

function isQuestionAnswered(question: InterviewQuestionDTO, answer?: QuestionAnswer): boolean {
  return formatAnswerSummary(question, answer).length > 0;
}

function buildGuidedContextSummary(
  brief: InterviewProjectBriefDTO | null,
  questions: InterviewQuestionDTO[],
  answers: Record<string, QuestionAnswer>,
  attachments: ContextAttachment[]
): string {
  const lines: string[] = [];
  if (brief) {
    lines.push(`Analyzed Project Brief (${brief.domain}): ${brief.title} — ${brief.overview}`);
  }
  lines.push('Discovery Answers:');
  for (let i = 0; i < questions.length; i += 1) {
    const q = questions[i];
    const summary = formatAnswerSummary(q, answers[q.id]);
    if (summary) {
      lines.push(`- ${DIMENSION_LABELS[q.dimension]}: ${summary}`);
    }
  }

  if (attachments.length > 0) {
    const attSummary = attachments.map((a) => `${a.name} (${a.summary})`).join('; ');
    lines.push(`Attached context: ${attSummary}`);
  }

  return lines.join('\n').slice(0, 1950);
}

export const PlaygroundGuided: React.FC<PlaygroundGuidedProps> = ({
  idea,
  onIdeaChange,
  defaultTarget,
  defaultMode,
  attachments,
  savedPromptIds,
  onCopy,
  onNotify,
  onShare,
  onFeedback,
  onToggleSavePrompt,
  onRefreshHistory,
  onCanGenerate,
  onConsumeGuestPrompt,
  onPromptGenerated,
  onOpenInMyPrompts,
  onBusyChange,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [phase, setPhase] = useState<GuidedPhase>('idea');
  const [target, setTarget] = useState<TargetKey>(defaultTarget);
  const [mode, setMode] = useState<ModeKey>(defaultMode);
  const [submittedIdea, setSubmittedIdea] = useState('');
  const [projectBrief, setProjectBrief] = useState<InterviewProjectBriefDTO | null>(null);
  const [briefExpanded, setBriefExpanded] = useState(true);
  const [questions, setQuestions] = useState<InterviewQuestionDTO[]>([]);
  const [answers, setAnswers] = useState<Record<string, QuestionAnswer>>({});
  const [currentStep, setCurrentStep] = useState(0);
  const [stepDirection, setStepDirection] = useState<1 | -1>(1);
  const [customMultiDraft, setCustomMultiDraft] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [interviewError, setInterviewError] = useState<string | null>(null);
  const [answersExpanded, setAnswersExpanded] = useState(false);
  const [hoveredExampleId, setHoveredExampleId] = useState<string | null>(null);
  const [briefTickerIndex, setBriefTickerIndex] = useState(0);
  const [synthesisIndex, setSynthesisIndex] = useState(0);

  const previousQuestionsRef = useRef<string[]>([]);
  const sessionSeedRef = useRef<number>(Math.floor(Math.random() * 50000) + 1);
  const fetchAbortRef = useRef<AbortController | null>(null);

  const generator = useGeneratePrompt({
    onSuccess: (res) => {
      onConsumeGuestPrompt?.();
      onPromptGenerated?.(res, submittedIdea || idea.trim() || 'Guided prompt');
      onRefreshHistory();
    },
  });

  const isLoadingQuestions = phase === 'loading-questions';
  const isAgentBusy = isLoadingQuestions || generator.isBusy;

  useEffect(() => {
    onBusyChange?.(isAgentBusy);
    return () => onBusyChange?.(false);
  }, [isAgentBusy, onBusyChange]);

  useEffect(() => {
    return () => {
      fetchAbortRef.current?.abort();
    };
  }, []);

  // Rotate calm, readable analysis lines while fetching the brief + 5 questions
  useEffect(() => {
    if (phase !== 'loading-questions') {
      setBriefTickerIndex(0);
      return;
    }
    const timer = window.setInterval(() => {
      setBriefTickerIndex((prev) => (prev + 1) % BRIEF_LOADING_LINES.length);
    }, 2200);
    return () => window.clearInterval(timer);
  }, [phase]);

  // Dynamically advance synthesis lines at an unhurried, readable pace
  // while the final optimized prompt is being forged — never delays streaming.
  useEffect(() => {
    if (phase !== 'output' || !generator.isBusy) return;
    const timer = window.setInterval(() => {
      setSynthesisIndex((prev) =>
        prev < SYNTHESIS_STAGES.length - 1 ? prev + 1 : SYNTHESIS_STAGES.length - 1
      );
    }, 1850);
    return () => window.clearInterval(timer);
  }, [phase, generator.isBusy]);

  const fetchDiscoveryQuestions = useCallback(
    async (rawIdea: string, nextTarget: TargetKey, nextMode: ModeKey, isRefresh = false) => {
      const trimmed = rawIdea.trim();
      if (!trimmed) {
        setValidationError('Describe your website or app idea first to begin.');
        return;
      }
      if (trimmed.length > 4000) {
        setValidationError('Idea must be 4,000 characters or fewer.');
        return;
      }

      fetchAbortRef.current?.abort();
      const controller = new AbortController();
      fetchAbortRef.current = controller;

      setValidationError(null);
      setInterviewError(null);
      setSubmittedIdea(trimmed);
      setBriefTickerIndex(0);
      setPhase('loading-questions');

      sessionSeedRef.current += 1;

      try {
        const res = await api.generateInterviewQuestions(
          {
            idea: trimmed,
            target: nextTarget,
            mode: nextMode,
            previousQuestions: previousQuestionsRef.current.slice(-15),
            sessionSeed: sessionSeedRef.current,
          },
          controller.signal
        );

        const askedTexts = res.questions.map((q) => q.question);
        previousQuestionsRef.current = [
          ...previousQuestionsRef.current.slice(-10),
          ...askedTexts,
        ];

        setProjectBrief(res.brief);
        setBriefExpanded(true);
        setQuestions(res.questions);
        setAnswers({});
        setCurrentStep(0);
        setStepDirection(1);
        setCustomMultiDraft('');
        if (res.suggestedTarget && !isRefresh && nextTarget === 'web') {
          setTarget(res.suggestedTarget);
        }
        setPhase('interview');
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const message =
          err instanceof ApiError
            ? err.message
            : 'Could not prepare your project brief and questions. Please try again.';
        setInterviewError(message);
        setPhase(questions.length > 0 && isRefresh ? 'interview' : 'idea');
      }
    },
    [questions.length]
  );

  const activeQuestion = questions[currentStep] ?? null;

  const answeredCount = useMemo(
    () => questions.filter((q) => isQuestionAnswered(q, answers[q.id])).length,
    [questions, answers]
  );

  const handleSelectRadio = (questionId: string, value: string) => {
    setValidationError(null);
    setAnswers((prev) => ({
      ...prev,
      [questionId]: {
        ...prev[questionId],
        radioValue: value,
      },
    }));
  };

  const handleToggleMulti = (questionId: string, value: string) => {
    setValidationError(null);
    setAnswers((prev) => {
      const existing = prev[questionId]?.multiValues ?? [];
      const exists = existing.includes(value);
      const nextValues = exists
        ? existing.filter((item) => item !== value)
        : [...existing, value];
      return {
        ...prev,
        [questionId]: {
          ...prev[questionId],
          multiValues: nextValues,
        },
      };
    });
  };

  const handleAddCustomMulti = (questionId: string) => {
    const cleaned = customMultiDraft.trim();
    if (!cleaned) return;
    setValidationError(null);
    setAnswers((prev) => {
      const existing = prev[questionId]?.multiValues ?? [];
      if (existing.includes(cleaned)) return prev;
      return {
        ...prev,
        [questionId]: {
          ...prev[questionId],
          multiValues: [...existing, cleaned],
        },
      };
    });
    setCustomMultiDraft('');
  };

  const handleTextAnswerChange = (questionId: string, value: string) => {
    setValidationError(null);
    setAnswers((prev) => ({
      ...prev,
      [questionId]: {
        ...prev[questionId],
        textValue: value,
      },
    }));
  };

  const handleCustomNoteChange = (questionId: string, value: string) => {
    setValidationError(null);
    setAnswers((prev) => ({
      ...prev,
      [questionId]: {
        ...prev[questionId],
        customNote: value,
      },
    }));
  };

  const goToStep = (nextIndex: number) => {
    if (nextIndex < 0 || nextIndex >= questions.length) return;
    setStepDirection(nextIndex >= currentStep ? 1 : -1);
    setCurrentStep(nextIndex);
    setCustomMultiDraft('');
    setValidationError(null);
  };

  const handleGenerateFinalPrompt = useCallback(() => {
    if (!submittedIdea || questions.length === 0) return;
    if (onCanGenerate && !onCanGenerate(1)) return;
    const contextSummary = buildGuidedContextSummary(projectBrief, questions, answers, attachments);
    setValidationError(null);
    setSynthesisIndex(0);
    setPhase('output');
    void generator.generate({
      idea: submittedIdea,
      target,
      mode,
      contextSummary,
    });
  }, [answers, attachments, generator, mode, onCanGenerate, projectBrief, questions, submittedIdea, target]);

  const handleNextOrFinish = () => {
    if (!activeQuestion) return;
    const answered = isQuestionAnswered(activeQuestion, answers[activeQuestion.id]);
    if (activeQuestion.required && !answered) {
      setValidationError(
        activeQuestion.type === 'multi'
          ? 'Pick at least one option (or add a custom item) before continuing.'
          : activeQuestion.type === 'radio'
            ? 'Select an option before moving to the next question.'
            : 'Enter a quick answer before continuing.'
      );
      return;
    }

    if (currentStep < questions.length - 1) {
      goToStep(currentStep + 1);
    } else {
      handleGenerateFinalPrompt();
    }
  };

  const handleStartOver = () => {
    fetchAbortRef.current?.abort();
    generator.cancel();
    generator.setLoadedResult(null);
    setPhase('idea');
    setProjectBrief(null);
    setQuestions([]);
    setAnswers({});
    setCurrentStep(0);
    setSynthesisIndex(0);
    setValidationError(null);
    setInterviewError(null);
  };

  const isOutputSaved = Boolean(generator.result && savedPromptIds.has(generator.result.id));
  const activeSynthesisStage = SYNTHESIS_STAGES[synthesisIndex] ?? SYNTHESIS_STAGES[0];
  const showSynthesisSpotlight =
    phase === 'output' && generator.status === 'loading' && !generator.streamedText;

  return (
    <div className="flex w-full max-w-[1000px] flex-col gap-5">
      <AnimatePresence mode="wait" initial={false}>
        {/* STAGE 1: Idea Chatbox + Template-Style Example Cards */}
        {phase === 'idea' && (
          <motion.div
            key="guided-stage-idea"
            initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -10 }}
            transition={{ duration: 0.24, ease: MOTION_EASE_OUT }}
            className="flex w-full flex-col gap-7"
          >
            <section className="w-full overflow-hidden rounded-[26px] border border-slate-900/[0.09] bg-white/[0.96] shadow-[0_14px_40px_rgba(15,23,42,0.06)] dark:border-white/[0.09] dark:bg-[#151518]/[0.97] dark:shadow-[0_18px_48px_rgba(0,0,0,0.42)]">
              {/* Header Strip */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-900/[0.07] px-5 py-4 sm:px-6 dark:border-white/[0.07]">
                <div className="flex items-center gap-3">
                  <BrandLogo width={30} glow="subtle" thinking={isAgentBusy} />
                  <span className="font-display text-[22px] font-semibold leading-none tracking-[-0.015em] text-slate-900 dark:text-white/95">
                    Describe your vision
                  </span>
                </div>

                {/* Compact Target & Mode Selectors */}
                <div className="flex flex-wrap items-center gap-2">
                  <label className="sr-only" htmlFor="guided-target-select">
                    Target platform
                  </label>
                  <select
                    id="guided-target-select"
                    value={target}
                    onChange={(e) => setTarget(e.target.value as TargetKey)}
                    className="h-9 rounded-xl border border-slate-900/[0.09] bg-slate-50 px-3 text-[12.5px] font-medium text-slate-800 outline-none transition-colors hover:border-slate-900/20 focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-white/85 dark:hover:border-white/20"
                  >
                    {TARGET_OPTIONS.map((opt) => (
                      <option
                        key={opt.value}
                        value={opt.value}
                        className="bg-white text-slate-900 dark:bg-[#18181c] dark:text-white"
                      >
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  <div
                    role="group"
                    aria-label="Prompt density mode"
                    className="inline-flex items-center rounded-xl border border-slate-900/[0.08] bg-slate-100/80 p-0.5 dark:border-white/[0.08] dark:bg-white/[0.04]"
                  >
                    {MODE_OPTIONS.map((m) => {
                      const active = mode === m.value;
                      return (
                        <button
                          key={m.value}
                          type="button"
                          onClick={() => setMode(m.value)}
                          className={`relative h-8 rounded-[9px] px-2.5 text-[12px] font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 ${
                            active
                              ? 'text-white'
                              : 'text-slate-600 hover:text-slate-950 dark:text-white/55 dark:hover:text-white/90'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="pf-guided-mode-pill"
                              transition={prefersReducedMotion ? { duration: 0 } : SPRING_TACTILE}
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-0 rounded-[9px] bg-slate-900 dark:bg-[#7c5cff]"
                            />
                          )}
                          <span className="relative z-10">{m.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Chat Input Body */}
              <div className="p-5 sm:p-6">
                <label htmlFor="guided-idea-input" className="sr-only">
                  What are you building?
                </label>
                <textarea
                  id="guided-idea-input"
                  rows={4}
                  value={idea}
                  onChange={(e) => {
                    onIdeaChange(e.target.value);
                    if (validationError) setValidationError(null);
                    if (interviewError) setInterviewError(null);
                  }}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      e.preventDefault();
                      void fetchDiscoveryQuestions(idea, target, mode);
                    }
                  }}
                  placeholder="Describe the website, app, or product you want to build…"
                  className="w-full resize-none rounded-2xl border border-slate-900/[0.1] bg-slate-50/70 px-4 py-3.5 text-[15px] leading-[1.6] text-slate-900 placeholder:text-slate-400 focus:border-[#7c5cff]/60 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7c5cff]/25 dark:border-white/[0.1] dark:bg-white/[0.03] dark:text-white/95 dark:placeholder:text-white/35 dark:focus:border-[#7c5cff]/70 dark:focus:bg-white/[0.05]"
                />

                {/* Validation / API Errors */}
                {(validationError || interviewError) && (
                  <div
                    role="alert"
                    className="mt-3 flex items-start gap-2 rounded-xl border border-rose-500/25 bg-rose-500/[0.07] px-3.5 py-2.5 text-[13px] text-rose-700 dark:text-rose-300"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{validationError ?? interviewError}</span>
                  </div>
                )}

                {/* Clean Action Row: Character Count + Generate Button */}
                <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-900/[0.07] pt-4 dark:border-white/[0.07]">
                  <span className="font-mono text-[12px] text-slate-400 tabular-nums dark:text-white/40">
                    {idea.trim().length} / 4000
                  </span>

                  <button
                    type="button"
                    onClick={() => void fetchDiscoveryQuestions(idea, target, mode)}
                    className="inline-flex h-10 items-center gap-2 rounded-xl bg-slate-900 px-5 text-[13.5px] font-medium text-white shadow-sm transition-all hover:bg-slate-800 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:bg-[#7c5cff] dark:hover:bg-[#6d4aff]"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>Generate</span>
                  </button>
                </div>
              </div>
            </section>

            {/* Template-Style Example Idea Cards with Luxury Big Typography */}
            <section aria-label="Example project ideas" className="flex flex-col gap-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
                <h2 className="font-display text-[28px] font-medium leading-[1.1] tracking-[-0.02em] text-slate-900 sm:text-[32px] dark:text-white/95">
                  Start from an example
                </h2>
                <span className="text-[13px] text-slate-500 dark:text-white/45">
                  Select a concept to pre-fill and begin
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {EXAMPLE_IDEA_CARDS.map((card, idx) => {
                  const isHovered = hoveredExampleId === card.id;
                  const theme = getTemplateTheme(card.iconKey, card.category);
                  return (
                    <motion.div
                      key={card.id}
                      initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
                      animate={{
                        opacity: 1,
                        y: 0,
                        transition: {
                          duration: 0.28,
                          delay: idx * 0.05,
                          ease: MOTION_EASE_OUT,
                        },
                      }}
                      whileHover={prefersReducedMotion ? undefined : { y: -3 }}
                      whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
                      transition={{ duration: 0.24, ease: MOTION_EASE_OUT }}
                      className="flex"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onIdeaChange(card.idea);
                          setTarget(card.target);
                          setValidationError(null);
                          setInterviewError(null);
                        }}
                        onMouseEnter={() => setHoveredExampleId(card.id)}
                        onMouseLeave={() =>
                          setHoveredExampleId((curr) => (curr === card.id ? null : curr))
                        }
                        onFocus={() => setHoveredExampleId(card.id)}
                        onBlur={() =>
                          setHoveredExampleId((curr) => (curr === card.id ? null : curr))
                        }
                        className="pf-frost-card group relative flex w-full flex-col justify-between overflow-hidden rounded-[26px] p-6 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70"
                      >
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute -left-10 -top-10 h-44 w-44 rounded-full blur-3xl transition-opacity duration-500 ease-out"
                          style={{
                            background: theme.glowRgbaDark,
                            opacity: isHovered ? 0.88 : 0.22,
                          }}
                        />

                        <div className="relative z-10 flex flex-col">
                          <TemplateAnimatedLogo
                            iconKey={card.iconKey}
                            category={card.category}
                            hovered={isHovered}
                          />

                          <h3 className="font-display mt-5 text-[26px] font-semibold leading-[1.12] tracking-[-0.015em] text-slate-900 sm:text-[28px] dark:text-white/95">
                            {card.title}
                          </h3>

                          <p className="mt-2.5 text-[14px] leading-[1.62] text-slate-600 dark:text-white/60">
                            {card.description}
                          </p>
                        </div>
                      </button>
                    </motion.div>
                  );
                })}
              </div>
            </section>
          </motion.div>
        )}

        {/* STAGE 2: Ultra-Fast Project Analysis & Brief Loading */}
        {phase === 'loading-questions' && (
          <motion.section
            key="guided-stage-loading"
            aria-busy="true"
            initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -10 }}
            transition={{ duration: 0.2, ease: MOTION_EASE_OUT }}
            className="w-full rounded-[24px] border border-slate-900/[0.09] bg-white/[0.96] p-6 shadow-[0_14px_40px_rgba(15,23,42,0.06)] dark:border-white/[0.09] dark:bg-[#151518]/[0.97] dark:shadow-[0_18px_48px_rgba(0,0,0,0.42)]"
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3.5 sm:items-center">
                <div className="shrink-0 pt-0.5 sm:pt-0">
                  <BrandLogo width={36} glow="normal" thinking />
                </div>
                <div className="min-w-0 flex-1">
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.p
                      key={briefTickerIndex}
                      initial={prefersReducedMotion ? false : { opacity: 0, y: 5 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -5 }}
                      transition={{ duration: 0.36, ease: MOTION_EASE_OUT }}
                      className="text-[15px] font-semibold leading-[1.35] text-slate-900 dark:text-white/95"
                    >
                      {BRIEF_LOADING_LINES[briefTickerIndex]}
                    </motion.p>
                  </AnimatePresence>
                  <p className="mt-1 line-clamp-2 text-[13px] leading-[1.5] text-slate-500 dark:text-white/50">
                    {submittedIdea}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleStartOver}
                className="inline-flex h-9 shrink-0 self-start items-center rounded-xl border border-slate-900/10 px-3.5 text-[12.5px] font-medium text-slate-600 transition-colors hover:bg-slate-900/[0.05] hover:text-slate-900 sm:self-center dark:border-white/10 dark:text-white/65 dark:hover:bg-white/[0.07] dark:hover:text-white"
              >
                Cancel
              </button>
            </div>

            <div className="mt-6 space-y-3">
              <div className="pf-shimmer-line h-5 w-[44%] rounded-lg" />
              <div className="pf-shimmer-line h-4 w-[82%] rounded-lg" />
              <div className="grid grid-cols-1 gap-2.5 pt-2 sm:grid-cols-3">
                <div className="pf-shimmer-line h-11 w-full rounded-xl" />
                <div className="pf-shimmer-line h-11 w-full rounded-xl" />
                <div className="pf-shimmer-line h-11 w-full rounded-xl" />
              </div>
            </div>
          </motion.section>
        )}

        {/* STAGE 3: Analyzed Project Brief Above One-by-One Guided Questions */}
        {phase === 'interview' && activeQuestion && (
          <motion.section
            key="guided-stage-interview"
            initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -10 }}
            transition={{ duration: 0.24, ease: MOTION_EASE_OUT }}
            className="flex w-full flex-col gap-4"
          >
            {/* Analyzed Project Brief Card */}
            <article
              aria-label="Analyzed project brief"
              className="overflow-hidden rounded-[24px] border border-slate-900/[0.09] bg-white/[0.96] shadow-[0_10px_32px_rgba(15,23,42,0.05)] dark:border-white/[0.09] dark:bg-[#151518]/[0.96] dark:shadow-[0_14px_40px_rgba(0,0,0,0.36)]"
            >
              <div className="flex flex-col gap-3 border-b border-slate-900/[0.06] px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6 dark:border-white/[0.06]">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-slate-500 dark:text-white/45">
                  <span className="font-semibold tracking-[0.02em] text-slate-900 dark:text-white/90">
                    Analyzed Project Brief
                  </span>
                  {projectBrief?.domain && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-slate-700 dark:text-white/75">
                        {projectBrief.domain}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>{TARGET_LABELS[target]}</span>
                  <span aria-hidden="true">·</span>
                  <span>{MODE_LABELS[mode]}</span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setBriefExpanded((v) => !v)}
                    aria-expanded={briefExpanded}
                    className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-xl border border-slate-900/10 bg-slate-50 px-2.5 text-[12px] font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/65 dark:hover:bg-white/[0.08] dark:hover:text-white"
                  >
                    {briefExpanded ? (
                      <>
                        <span>Hide brief</span>
                        <ChevronUp className="h-3.5 w-3.5" />
                      </>
                    ) : (
                      <>
                        <span>Show brief</span>
                        <ChevronDown className="h-3.5 w-3.5" />
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void fetchDiscoveryQuestions(submittedIdea, target, mode, true)}
                    title="Generate 5 freshly phrased questions without repeating these"
                    className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-900/10 bg-slate-50 px-2.5 text-[12px] font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/75 dark:hover:bg-white/[0.08] dark:hover:text-white"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Rephrase</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPhase('idea');
                      setValidationError(null);
                    }}
                    className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-900/10 bg-slate-50 px-2.5 text-[12px] font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/75 dark:hover:bg-white/[0.08] dark:hover:text-white"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Edit idea</span>
                  </button>
                </div>
              </div>

              <AnimatePresence initial={false}>
                {briefExpanded && (
                  <motion.div
                    initial={prefersReducedMotion ? false : { opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                    transition={{ duration: 0.22, ease: MOTION_EASE_OUT }}
                    className="overflow-hidden"
                  >
                    <div className="px-5 py-4.5 sm:px-6 sm:py-5">
                      <h2 className="font-display text-[26px] font-semibold leading-[1.12] tracking-[-0.02em] text-slate-900 sm:text-[30px] dark:text-white/95">
                        {projectBrief?.title ?? submittedIdea}
                      </h2>

                      <p className="mt-2 max-w-[78ch] text-[14px] leading-[1.6] text-slate-600 dark:text-white/65">
                        {projectBrief?.overview ?? submittedIdea}
                      </p>

                      {projectBrief && projectBrief.highlights.length > 0 && (
                        <div className="mt-4 grid grid-cols-1 gap-2.5 border-t border-slate-900/[0.06] pt-4 sm:grid-cols-3 dark:border-white/[0.06]">
                          {projectBrief.highlights.map((pillar, idx) => (
                            <div
                              key={`${pillar}-${idx}`}
                              className="flex items-start gap-2.5 rounded-xl bg-slate-50/80 px-3.5 py-2.5 dark:bg-white/[0.03]"
                            >
                              <span className="mt-0.5 font-mono text-[11px] font-medium text-[#6d4aff] tabular-nums dark:text-[#a890ff]">
                                0{idx + 1}
                              </span>
                              <span className="text-[12.5px] font-medium leading-[1.45] text-slate-800 dark:text-white/85">
                                {pillar}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </article>

            {/* Active Question Card — Asked One by One Below the Analyzed Project Brief */}
            <div className="overflow-hidden rounded-[24px] border border-slate-900/[0.09] bg-white/[0.97] shadow-[0_14px_40px_rgba(15,23,42,0.06)] dark:border-white/[0.09] dark:bg-[#151518]/[0.97] dark:shadow-[0_18px_48px_rgba(0,0,0,0.42)]">
              {/* Top Progress Header */}
              <div className="border-b border-slate-900/[0.07] px-5 py-4 sm:px-6 dark:border-white/[0.07]">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <BrandLogo width={28} glow="subtle" thinking={isAgentBusy} />
                    <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-slate-500 tabular-nums dark:text-white/50">
                      <span className="font-semibold text-slate-900 dark:text-white/90">
                        Question {currentStep + 1} of {questions.length}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{DIMENSION_LABELS[activeQuestion.dimension]}</span>
                    </div>
                  </div>

                  {/* Step Jump Controls */}
                  <div className="flex items-center gap-1.5" role="tablist" aria-label="Interview steps">
                    {questions.map((q, idx) => {
                      const isCurrent = idx === currentStep;
                      const isDone = isQuestionAnswered(q, answers[q.id]);
                      return (
                        <button
                          key={q.id}
                          type="button"
                          role="tab"
                          aria-selected={isCurrent}
                          aria-label={`Question ${idx + 1}: ${DIMENSION_LABELS[q.dimension]}`}
                          onClick={() => goToStep(idx)}
                          className={`flex h-7 w-7 items-center justify-center rounded-lg text-[12px] font-medium tabular-nums transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 ${
                            isCurrent
                              ? 'bg-slate-900 text-white shadow-xs dark:bg-[#7c5cff]'
                              : isDone
                                ? 'bg-slate-900/[0.08] text-slate-900 hover:bg-slate-900/[0.14] dark:bg-white/[0.12] dark:text-white'
                                : 'bg-slate-900/[0.04] text-slate-400 hover:bg-slate-900/[0.08] hover:text-slate-700 dark:bg-white/[0.04] dark:text-white/40 dark:hover:bg-white/[0.08] dark:hover:text-white/75'
                          }`}
                        >
                          {isDone && !isCurrent ? <Check className="h-3.5 w-3.5" /> : idx + 1}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Smooth Progress Bar */}
                <div className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-900/[0.07] dark:bg-white/[0.07]">
                  <motion.div
                    className="h-full rounded-full bg-slate-900 dark:bg-[#7c5cff]"
                    initial={false}
                    animate={{ width: `${((currentStep + 1) / questions.length) * 100}%` }}
                    transition={prefersReducedMotion ? { duration: 0 } : SPRING_TACTILE}
                  />
                </div>
              </div>

              {/* Animated Question Body */}
              <div className="p-5 sm:p-6">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={activeQuestion.id}
                    initial={
                      prefersReducedMotion
                        ? false
                        : { opacity: 0, x: stepDirection * 22 }
                    }
                    animate={{
                      opacity: 1,
                      x: 0,
                      transition: { duration: 0.24, ease: MOTION_EASE_OUT },
                    }}
                    exit={
                      prefersReducedMotion
                        ? { opacity: 0 }
                        : {
                            opacity: 0,
                            x: -stepDirection * 22,
                            transition: { duration: 0.16, ease: MOTION_EASE_IN },
                          }
                    }
                  >
                    <h3 className="font-display text-[28px] font-semibold leading-[1.16] tracking-[-0.02em] text-slate-900 sm:text-[32px] dark:text-white/95">
                      {activeQuestion.question}
                    </h3>
                    {activeQuestion.helperText && (
                      <p className="mt-1.5 text-[13.5px] text-slate-500 dark:text-white/50">
                        {activeQuestion.helperText}
                      </p>
                    )}

                    {/* RADIO (Single Choice) */}
                    {activeQuestion.type === 'radio' && activeQuestion.options && (
                      <div className="mt-5 space-y-4">
                        <div
                          role="radiogroup"
                          aria-label={activeQuestion.question}
                          className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
                        >
                          {activeQuestion.options.map((opt) => {
                            const selected = answers[activeQuestion.id]?.radioValue === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                role="radio"
                                aria-checked={selected}
                                onClick={() => handleSelectRadio(activeQuestion.id, opt.value)}
                                className={`group flex items-start gap-3 rounded-2xl border p-3.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 ${
                                  selected
                                    ? 'border-slate-900 bg-slate-900/[0.04] shadow-xs dark:border-[#7c5cff] dark:bg-[#7c5cff]/[0.12]'
                                    : 'border-slate-900/[0.09] bg-slate-50/60 hover:border-slate-900/20 hover:bg-slate-50 dark:border-white/[0.09] dark:bg-white/[0.025] dark:hover:border-white/20 dark:hover:bg-white/[0.05]'
                                }`}
                              >
                                <span
                                  aria-hidden="true"
                                  className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                                    selected
                                      ? 'border-slate-900 bg-slate-900 dark:border-[#7c5cff] dark:bg-[#7c5cff]'
                                      : 'border-slate-300 bg-white group-hover:border-slate-400 dark:border-white/25 dark:bg-transparent'
                                  }`}
                                >
                                  {selected && (
                                    <span className="h-1.5 w-1.5 rounded-full bg-white" />
                                  )}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block text-[13.5px] font-medium text-slate-900 dark:text-white/92">
                                    {opt.label}
                                  </span>
                                  {opt.hint && (
                                    <span className="mt-0.5 block text-[12px] leading-[1.4] text-slate-500 dark:text-white/50">
                                      {opt.hint}
                                    </span>
                                  )}
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        {/* Optional custom clarification on radio questions */}
                        <div>
                          <label
                            htmlFor={`custom-note-${activeQuestion.id}`}
                            className="mb-1.5 block text-[12px] text-slate-500 dark:text-white/45"
                          >
                            Optional custom note
                          </label>
                          <input
                            id={`custom-note-${activeQuestion.id}`}
                            type="text"
                            value={answers[activeQuestion.id]?.customNote ?? ''}
                            onChange={(e) =>
                              handleCustomNoteChange(activeQuestion.id, e.target.value)
                            }
                            placeholder="Add any nuance or preference not listed above…"
                            className="h-10 w-full rounded-xl border border-slate-900/[0.09] bg-slate-50/60 px-3.5 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-[#7c5cff]/60 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7c5cff]/25 dark:border-white/[0.09] dark:bg-white/[0.03] dark:text-white/90 dark:placeholder:text-white/35 dark:focus:bg-white/[0.05]"
                          />
                        </div>
                      </div>
                    )}

                    {/* MULTI-SELECT (Checkboxes + Custom Item) */}
                    {activeQuestion.type === 'multi' && activeQuestion.options && (
                      <div className="mt-5 space-y-4">
                        <div className="flex items-center justify-between text-[12px] text-slate-500 tabular-nums dark:text-white/45">
                          <span>Select all that apply</span>
                          <span>
                            {(answers[activeQuestion.id]?.multiValues ?? []).length} selected
                          </span>
                        </div>

                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          {activeQuestion.options.map((opt) => {
                            const selected = (
                              answers[activeQuestion.id]?.multiValues ?? []
                            ).includes(opt.value);
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                role="checkbox"
                                aria-checked={selected}
                                onClick={() => handleToggleMulti(activeQuestion.id, opt.value)}
                                className={`group flex items-start gap-3 rounded-2xl border p-3.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 ${
                                  selected
                                    ? 'border-slate-900 bg-slate-900/[0.04] shadow-xs dark:border-[#7c5cff] dark:bg-[#7c5cff]/[0.12]'
                                    : 'border-slate-900/[0.09] bg-slate-50/60 hover:border-slate-900/20 hover:bg-slate-50 dark:border-white/[0.09] dark:bg-white/[0.025] dark:hover:border-white/20 dark:hover:bg-white/[0.05]'
                                }`}
                              >
                                <span
                                  aria-hidden="true"
                                  className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                                    selected
                                      ? 'border-slate-900 bg-slate-900 text-white dark:border-[#7c5cff] dark:bg-[#7c5cff]'
                                      : 'border-slate-300 bg-white group-hover:border-slate-400 dark:border-white/25 dark:bg-transparent'
                                  }`}
                                >
                                  {selected && <Check className="h-3 w-3 stroke-[2.6]" />}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block text-[13.5px] font-medium text-slate-900 dark:text-white/92">
                                    {opt.label}
                                  </span>
                                  {opt.hint && (
                                    <span className="mt-0.5 block text-[12px] leading-[1.4] text-slate-500 dark:text-white/50">
                                      {opt.hint}
                                    </span>
                                  )}
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        {/* Render any custom-added multi items so they can be toggled off */}
                        {(() => {
                          const optionValues = new Set(
                            (activeQuestion.options ?? []).map((o) => o.value)
                          );
                          const customVals = (
                            answers[activeQuestion.id]?.multiValues ?? []
                          ).filter((v) => !optionValues.has(v));
                          if (customVals.length === 0) return null;
                          return (
                            <div className="flex flex-wrap gap-2">
                              {customVals.map((val) => (
                                <button
                                  key={val}
                                  type="button"
                                  onClick={() => handleToggleMulti(activeQuestion.id, val)}
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-900/20 bg-slate-900/[0.05] px-3 py-1.5 text-[12.5px] font-medium text-slate-800 hover:bg-slate-900/[0.1] dark:border-[#7c5cff]/50 dark:bg-[#7c5cff]/15 dark:text-white"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  <span>{val}</span>
                                  <span aria-hidden="true" className="ml-0.5 opacity-60">
                                    ×
                                  </span>
                                </button>
                              ))}
                            </div>
                          );
                        })()}

                        {/* Add custom multi-select item */}
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={customMultiDraft}
                            onChange={(e) => setCustomMultiDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddCustomMulti(activeQuestion.id);
                              }
                            }}
                            placeholder="Add another feature or requirement…"
                            className="h-10 flex-1 rounded-xl border border-slate-900/[0.09] bg-slate-50/60 px-3.5 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-[#7c5cff]/60 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7c5cff]/25 dark:border-white/[0.09] dark:bg-white/[0.03] dark:text-white/90 dark:placeholder:text-white/35 dark:focus:bg-white/[0.05]"
                          />
                          <button
                            type="button"
                            onClick={() => handleAddCustomMulti(activeQuestion.id)}
                            disabled={!customMultiDraft.trim()}
                            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-slate-900/12 bg-white px-3.5 text-[12.5px] font-medium text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:border-white/12 dark:bg-white/[0.05] dark:text-white/85 dark:hover:bg-white/[0.1]"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>Add</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* TEXT (Open Input Field) */}
                    {activeQuestion.type === 'text' && (
                      <div className="mt-5">
                        <textarea
                          rows={4}
                          value={answers[activeQuestion.id]?.textValue ?? ''}
                          onChange={(e) =>
                            handleTextAnswerChange(activeQuestion.id, e.target.value)
                          }
                          onKeyDown={(e) => {
                            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                              e.preventDefault();
                              handleNextOrFinish();
                            }
                          }}
                          placeholder={
                            activeQuestion.placeholder ??
                            'Type your answer, brand name, audience details, or specific preferences…'
                          }
                          className="w-full resize-none rounded-2xl border border-slate-900/[0.1] bg-slate-50/70 px-4 py-3.5 text-[14px] leading-[1.6] text-slate-900 placeholder:text-slate-400 focus:border-[#7c5cff]/60 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7c5cff]/25 dark:border-white/[0.1] dark:bg-white/[0.03] dark:text-white/95 dark:placeholder:text-white/35 dark:focus:bg-white/[0.05]"
                        />
                        <div className="mt-2 flex items-center justify-between text-[12px] text-slate-500 dark:text-white/45">
                          <span>
                            {activeQuestion.required
                              ? 'Required to tailor your prompt'
                              : 'Optional — skip if you prefer defaults'}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <CornerDownLeft className="h-3 w-3" />
                            <span>⌘Enter to continue</span>
                          </span>
                        </div>
                      </div>
                    )}
                  </motion.div>
                </AnimatePresence>

                {/* Inline Validation / Error */}
                {(validationError || interviewError) && (
                  <div
                    role="alert"
                    className="mt-4 flex items-start gap-2 rounded-xl border border-rose-500/25 bg-rose-500/[0.07] px-3.5 py-2.5 text-[13px] text-rose-700 dark:text-rose-300"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{validationError ?? interviewError}</span>
                  </div>
                )}

                {/* Navigation Footer */}
                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-900/[0.07] pt-4 dark:border-white/[0.07]">
                  <button
                    type="button"
                    onClick={() => goToStep(currentStep - 1)}
                    disabled={currentStep === 0}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-900/10 px-4 text-[13px] font-medium text-slate-700 transition-colors hover:bg-slate-900/[0.05] disabled:pointer-events-none disabled:opacity-35 dark:border-white/10 dark:text-white/75 dark:hover:bg-white/[0.07]"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>Back</span>
                  </button>

                  <div className="flex items-center gap-2.5">
                    {!activeQuestion.required &&
                      !isQuestionAnswered(activeQuestion, answers[activeQuestion.id]) &&
                      currentStep < questions.length - 1 && (
                        <button
                          type="button"
                          onClick={() => goToStep(currentStep + 1)}
                          className="inline-flex h-10 items-center rounded-xl px-3.5 text-[13px] font-medium text-slate-500 transition-colors hover:bg-slate-900/[0.05] hover:text-slate-800 dark:text-white/50 dark:hover:bg-white/[0.06] dark:hover:text-white/85"
                        >
                          Skip
                        </button>
                      )}

                    <button
                      type="button"
                      onClick={handleNextOrFinish}
                      className="inline-flex h-10 items-center gap-2 rounded-xl bg-slate-900 px-5 text-[13.5px] font-medium text-white shadow-sm transition-all hover:bg-slate-800 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:bg-[#7c5cff] dark:hover:bg-[#6d4aff]"
                    >
                      {currentStep === questions.length - 1 ? (
                        <>
                          <Sparkles className="h-4 w-4" />
                          <span>Generate Tailored Prompt</span>
                        </>
                      ) : (
                        <>
                          <span>Next Question</span>
                          <ArrowRight className="h-4 w-4" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Live Scannable Brief Recap of Answered Questions */}
            {answeredCount > 0 && (
              <div className="rounded-2xl border border-slate-900/[0.07] bg-white/80 px-5 py-3.5 dark:border-white/[0.07] dark:bg-[#151518]/80">
                <div className="mb-2 flex items-center justify-between text-[12px] text-slate-500 tabular-nums dark:text-white/45">
                  <span className="font-medium text-slate-700 dark:text-white/75">
                    Your selections so far
                  </span>
                  <span>
                    {answeredCount} of {questions.length} answered
                  </span>
                </div>
                <div className="divide-y divide-slate-900/[0.06] dark:divide-white/[0.06]">
                  {questions.map((q, idx) => {
                    const summary = formatAnswerSummary(q, answers[q.id]);
                    if (!summary) return null;
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => goToStep(idx)}
                        className="flex w-full items-baseline justify-between gap-4 py-2 text-left text-[12.5px] transition-colors hover:text-slate-950 dark:hover:text-white"
                      >
                        <span className="shrink-0 font-mono text-[11.5px] text-slate-400 tabular-nums dark:text-white/40">
                          0{idx + 1}. {DIMENSION_LABELS[q.dimension]}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-right font-medium text-slate-700 dark:text-white/80">
                          {summary}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </motion.section>
        )}

        {/* STAGE 4: Dynamic Synthesis Choreography & Tailored Generated Prompt Output */}
        {phase === 'output' && (
          <motion.section
            key="guided-stage-output"
            initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -10 }}
            transition={{ duration: 0.26, ease: MOTION_EASE_OUT }}
            className="flex w-full flex-col gap-4"
          >
            {/* Structured Two-Row Output Summary & Action Bar */}
            <div className="rounded-[24px] border border-slate-900/[0.08] bg-white/[0.95] px-5 py-5 shadow-[0_10px_30px_rgba(15,23,42,0.05)] sm:px-6 dark:border-white/[0.08] dark:bg-[#151518]/[0.96] dark:shadow-[0_14px_38px_rgba(0,0,0,0.36)]">
              {/* Tier 1: BrandLogo + Full-Width Status, Title & Context Metadata */}
              <div className="flex items-start gap-3.5 sm:gap-4">
                <div className="shrink-0 pt-0.5">
                  <BrandLogo width={34} glow="subtle" thinking={generator.isBusy} />
                </div>

                <div className="min-w-0 flex-1">
                  {generator.isBusy ? (
                    <>
                      <AnimatePresence mode="wait" initial={false}>
                        <motion.div
                          key={`header-synth-${synthesisIndex}`}
                          initial={prefersReducedMotion ? false : { opacity: 0, y: 5 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -5 }}
                          transition={{ duration: 0.36, ease: MOTION_EASE_OUT }}
                          className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[13.5px] leading-[1.45]"
                        >
                          <span className="font-semibold text-[#6d4aff] dark:text-[#a890ff]">
                            {activeSynthesisStage.phase}
                          </span>
                          <span aria-hidden="true" className="text-slate-300 dark:text-white/25">
                            ·
                          </span>
                          <span className="font-medium text-slate-700 dark:text-white/85">
                            {activeSynthesisStage.line}
                          </span>
                        </motion.div>
                      </AnimatePresence>

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-slate-500 dark:text-white/45">
                        <span className="font-medium text-slate-700 dark:text-white/75">
                          {projectBrief?.title ?? submittedIdea}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{TARGET_LABELS[target]}</span>
                        <span aria-hidden="true">·</span>
                        <span>{MODE_LABELS[mode]}</span>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center gap-2 text-[12.5px] font-medium text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span>Optimized prompt forged from your brief &amp; 5 answers</span>
                      </div>

                      <h3 className="font-display mt-1 text-[24px] font-semibold leading-[1.15] tracking-[-0.015em] text-slate-900 sm:text-[26px] dark:text-white/95">
                        {projectBrief?.title ?? submittedIdea}
                      </h3>

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-slate-500 dark:text-white/50">
                        {projectBrief?.domain && (
                          <>
                            <span className="text-slate-700 dark:text-white/75">
                              {projectBrief.domain}
                            </span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span>{TARGET_LABELS[target]}</span>
                        <span aria-hidden="true">·</span>
                        <span>{MODE_LABELS[mode]}</span>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Tier 2: Dedicated Responsive Action Bar (never squeezes text) */}
              <div className="mt-4 flex flex-col gap-2.5 border-t border-slate-900/[0.07] pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between dark:border-white/[0.07]">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAnswersExpanded((v) => !v)}
                    className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-900/10 bg-slate-50 px-3.5 text-[12.5px] font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/80 dark:hover:bg-white/[0.08] dark:hover:text-white"
                  >
                    {answersExpanded ? (
                      <>
                        <span>Hide answers</span>
                        <ChevronUp className="h-3.5 w-3.5" />
                      </>
                    ) : (
                      <>
                        <span>Review answers</span>
                        <ChevronDown className="h-3.5 w-3.5" />
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPhase('interview')}
                    disabled={generator.isBusy}
                    className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-900/10 bg-slate-50 px-3.5 text-[12.5px] font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-950 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/80 dark:hover:bg-white/[0.08] dark:hover:text-white"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Edit answers</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleStartOver}
                    disabled={generator.isBusy}
                    className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-900/10 px-3.5 text-[12.5px] font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:border-white/10 dark:text-white/65 dark:hover:bg-white/[0.08] dark:hover:text-white"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>New idea</span>
                  </button>
                </div>

                {generator.result && onOpenInMyPrompts && (
                  <button
                    type="button"
                    onClick={() => {
                      if (generator.result) {
                        onOpenInMyPrompts(generator.result, submittedIdea);
                      }
                    }}
                    className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-slate-900 px-4 text-[12.5px] font-medium text-white shadow-xs transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 sm:justify-start dark:bg-[#7c5cff] dark:hover:bg-[#6d4aff]"
                  >
                    <span>Open in My Prompts</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <AnimatePresence initial={false}>
                {answersExpanded && (
                  <motion.div
                    initial={prefersReducedMotion ? false : { opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                    transition={{ duration: 0.22, ease: MOTION_EASE_OUT }}
                    className="overflow-hidden"
                  >
                    <div className="mt-4 divide-y divide-slate-900/[0.06] border-t border-slate-900/[0.07] pt-3 dark:divide-white/[0.06] dark:border-white/[0.07]">
                      {questions.map((q, idx) => {
                        const summary = formatAnswerSummary(q, answers[q.id]);
                        return (
                          <div
                            key={q.id}
                            className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6"
                          >
                            <span className="text-[12.5px] leading-[1.45] text-slate-500 dark:text-white/50">
                              0{idx + 1}. {q.question}
                            </span>
                            <span className="shrink-0 text-[12.5px] font-medium text-slate-800 sm:max-w-[46%] sm:text-right dark:text-white/90">
                              {summary || 'Default'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Dynamic Synthesis Choreography Spotlight (renders immediately before first token, hands off seamlessly to OutputCard ASAP) */}
            {showSynthesisSpotlight ? (
              <motion.div
                key="guided-synthesis-spotlight"
                aria-busy="true"
                initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                transition={{ duration: 0.24, ease: MOTION_EASE_OUT }}
                className="relative overflow-hidden rounded-[26px] border border-slate-900/[0.09] bg-white/[0.97] p-6 shadow-[0_14px_40px_rgba(15,23,42,0.06)] sm:p-7 dark:border-white/[0.09] dark:bg-[#151518]/[0.97] dark:shadow-[0_18px_48px_rgba(0,0,0,0.44)]"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex items-start gap-4">
                    <div className="shrink-0 pt-0.5">
                      <BrandLogo width={42} glow="normal" thinking />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="font-mono text-[11.5px] uppercase tracking-[0.14em] text-[#6d4aff] dark:text-[#a890ff]">
                        Forging Optimized Prompt
                      </span>
                      <AnimatePresence mode="wait" initial={false}>
                        <motion.div
                          key={`spotlight-stage-${synthesisIndex}`}
                          initial={prefersReducedMotion ? false : { opacity: 0, y: 7 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -7 }}
                          transition={{ duration: 0.38, ease: MOTION_EASE_OUT }}
                          className="mt-1"
                        >
                          <h3 className="font-display text-[28px] font-semibold leading-[1.12] tracking-[-0.02em] text-slate-900 sm:text-[34px] dark:text-white/95">
                            {activeSynthesisStage.phase}…
                          </h3>
                          <p className="mt-1.5 text-[14.5px] leading-[1.55] text-slate-600 dark:text-white/65">
                            {activeSynthesisStage.line}
                          </p>
                        </motion.div>
                      </AnimatePresence>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={generator.cancel}
                    className="inline-flex h-9 shrink-0 self-start items-center rounded-xl border border-slate-900/10 px-3.5 text-[12.5px] font-medium text-slate-600 transition-colors hover:bg-slate-900/[0.05] hover:text-slate-950 dark:border-white/10 dark:text-white/65 dark:hover:bg-white/[0.07] dark:hover:text-white"
                  >
                    Cancel
                  </button>
                </div>

                {/* Live Progressive Engineering Pipeline */}
                <div className="mt-6 grid grid-cols-1 gap-2 border-t border-slate-900/[0.07] pt-5 sm:grid-cols-2 lg:grid-cols-3 dark:border-white/[0.07]">
                  {SYNTHESIS_STAGES.slice(0, 6).map((stage, idx) => {
                    const isCompleted = idx < synthesisIndex;
                    const isActive = idx === synthesisIndex;
                    return (
                      <div
                        key={stage.phase}
                        className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 transition-all duration-300 ${
                          isActive
                            ? 'border-[#7c5cff]/40 bg-[#7c5cff]/[0.08] text-slate-900 dark:border-[#7c5cff]/50 dark:bg-[#7c5cff]/[0.14] dark:text-white'
                            : isCompleted
                              ? 'border-slate-900/[0.06] bg-slate-50/70 text-slate-700 dark:border-white/[0.06] dark:bg-white/[0.03] dark:text-white/75'
                              : 'border-transparent bg-transparent text-slate-400 dark:text-white/30'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                            isCompleted
                              ? 'bg-emerald-500/15 text-emerald-600 dark:bg-emerald-400/15 dark:text-emerald-400'
                              : isActive
                                ? 'bg-[#7c5cff] text-white'
                                : 'border border-slate-300 dark:border-white/20'
                          }`}
                        >
                          {isCompleted ? (
                            <Check className="h-3 w-3 stroke-[2.6]" />
                          ) : isActive ? (
                            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
                          ) : null}
                        </span>
                        <span className="text-[12.5px] font-medium">{stage.phase}</span>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            ) : (
              /* Full OutputCard with Quality Score, Diff, Dynamic Variables & Export */
              <OutputCard
                status={generator.status}
                streamedText={generator.streamedText}
                result={generator.result}
                error={generator.error}
                isSaved={isOutputSaved}
                versionThreadKey={generator.result ? `guided-${generator.result.id}` : 'guided-live'}
                lastGenerationKind={generator.activeKind}
                exportTitle={projectBrief?.title ?? submittedIdea.slice(0, 80)}
                exportIdea={submittedIdea}
                onCopy={onCopy}
                onNotify={onNotify}
                onShare={onShare}
                onFeedback={onFeedback}
                onRegenerate={() => {
                  if (onCanGenerate && !onCanGenerate(1)) return;
                  const contextSummary = buildGuidedContextSummary(
                    projectBrief,
                    questions,
                    answers,
                    attachments
                  );
                  setSynthesisIndex(0);
                  void generator.regenerate({
                    idea: submittedIdea,
                    target,
                    mode,
                    contextSummary,
                  });
                }}
                onShorten={(currentPrompt) => {
                  if (!generator.result) return;
                  if (onCanGenerate && !onCanGenerate(1)) return;
                  void generator.shorten({
                    prompt: currentPrompt ?? generator.result.prompt,
                    target: generator.result.meta.target,
                    mode: 'concise',
                    targetReductionPercent: 30,
                  });
                }}
                onToggleSave={(currentPrompt) => {
                  if (!generator.result) return;
                  onToggleSavePrompt({
                    id: generator.result.id,
                    idea: submittedIdea,
                    prompt: currentPrompt ?? generator.result.prompt,
                    target: generator.result.meta.target,
                    mode: generator.result.meta.mode,
                  });
                }}
                onCancel={generator.cancel}
                onRetry={() => {
                  setSynthesisIndex(0);
                  void generator.retry();
                }}
              />
            )}
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
};
