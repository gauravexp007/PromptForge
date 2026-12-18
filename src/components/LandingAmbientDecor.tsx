import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';

export type LandingDecorPhase = 'hidden' | 'enter' | 'exit';

interface LandingAmbientDecorProps {
  /** Lifecycle phase synchronized with BrandIntroOverlay: hidden -> enter (from off-screen) -> exit (off-screen) */
  phase?: LandingDecorPhase;
  reducedMotion?: boolean;
  className?: string;
}

const EASE_GLIDE_IN_OUT = [0.42, 0, 0.18, 1] as const;
const EASE_EXIT_OFFSCREEN = [0.45, 0, 0.25, 1] as const;

// 1. Technical Monospace Prompt Spec (Top-Right, fast crisp typing, bleeds off right edge)
const MONO_TECH_SCRIPTS: string[][] = [
  [
    '// prompt.forge.engine :: v2.4',
    'role: principal-creative-technologist',
    'craft: interactive 3d studio with velvety motion',
    'constraints: strict typescript, zero boilerplate',
    'tokens_compressed: -68%  [blueprint ready ✓]',
  ],
  [
    '// synthesize.spec :: target=web-app',
    'architecture: modular react + streaming api',
    'surface: frosted glass, sculpted pastel clay',
    'micro_motion: bezier morph + tactile spring',
    'status: optimized for production launch ✓',
  ],
];

// 2. Editorial Luxury Serif Italic Creative Prompt (Bottom-Left, slower poetic typing, bleeds off left/bottom edge)
const SERIF_CREATIVE_SCRIPTS: string[][] = [
  [
    '“Forge an editorial landing experience',
    'with luminous typography, soft clay depth,',
    'and effortless liquid choreography…”',
  ],
  [
    '“Turn a rough spark of an idea into',
    'a crystal-clear, structured specification',
    'built for instant execution…”',
  ],
];

// 3. Clean Sans-Serif Prompt Brief (Mid-Right, medium typing, bleeds off far right edge)
const SANS_BRIEF_SCRIPTS: string[][] = [
  [
    'TARGET · WEB STUDIO   |   MODE · BALANCED',
    '→ Expand intent into clear visual hierarchy',
    '→ Strip noisy filler tokens (-61% length)',
    '→ Deliver crisp, ready-to-run prompt spec',
  ],
  [
    'TARGET · AI WORKFLOW  |   MODE · DETAILED',
    '→ Define structured inputs & edge states',
    '→ Tune tone for high-signal precision',
    '→ Compiled & verified for instant output',
  ],
];

interface AngledPromptStreamProps {
  scripts: string[][];
  startOffsetChars?: number;
  charDelayMs: number;
  angleDeg: number;
  fontClass: string;
  bodyToneClass: string;
  accentToneClass: string;
  caretClass: string;
  phase: LandingDecorPhase;
  reducedMotion?: boolean;
  className?: string;
}

const AngledPromptStream: React.FC<AngledPromptStreamProps> = ({
  scripts,
  startOffsetChars = 0,
  charDelayMs,
  angleDeg,
  fontClass,
  bodyToneClass,
  accentToneClass,
  caretClass,
  phase,
  reducedMotion = false,
  className = '',
}) => {
  const [scriptIdx, setScriptIdx] = useState(0);
  const [visibleChars, setVisibleChars] = useState<number>(() =>
    reducedMotion ? 999 : startOffsetChars
  );
  const [fadingOut, setFadingOut] = useState(false);

  const currentLines = scripts[scriptIdx] ?? scripts[0];
  const fullText = currentLines.join('\n');

  useEffect(() => {
    if (reducedMotion) {
      setVisibleChars(fullText.length);
      setFadingOut(false);
      return;
    }

    if (phase === 'hidden') return;

    let timeoutId = 0;

    if (fadingOut) {
      timeoutId = window.setTimeout(() => {
        setScriptIdx((i) => (i + 1) % scripts.length);
        setVisibleChars(0);
        setFadingOut(false);
      }, 460);
    } else if (visibleChars < fullText.length) {
      const nextChar = fullText[visibleChars];
      const stepDelay = nextChar === '\n' ? charDelayMs * 2.4 : charDelayMs;
      timeoutId = window.setTimeout(() => {
        setVisibleChars((c) => c + 1);
      }, stepDelay);
    } else {
      timeoutId = window.setTimeout(() => {
        setFadingOut(true);
      }, 1700);
    }

    return () => window.clearTimeout(timeoutId);
  }, [visibleChars, fadingOut, fullText, scripts.length, charDelayMs, phase, reducedMotion]);

  const displayedText = fullText.slice(0, visibleChars);
  const lines = displayedText.split('\n');

  const stageOpacity = phase === 'enter' ? (fadingOut ? 0 : 1) : 0;

  return (
    <motion.div
      aria-hidden="true"
      initial={false}
      animate={{ opacity: stageOpacity }}
      transition={{
        opacity: { duration: reducedMotion ? 0.2 : 0.65, ease: EASE_GLIDE_IN_OUT },
      }}
      style={{
        transform: `rotate(${angleDeg}deg)`,
        transformOrigin: 'top left',
      }}
      className={`pointer-events-none select-none ${fontClass} ${bodyToneClass} ${className}`}
    >
      {/* Relative wrapper with invisible full-script ghost locks exact height/line positions so typing never shifts or fluctuates */}
      <div className="relative whitespace-pre">
        <div className="invisible" aria-hidden="true">
          {currentLines.map((line, idx) => (
            <div key={idx} className={idx === 0 ? accentToneClass : undefined}>
              {line || '\u00A0'}
            </div>
          ))}
        </div>
        <div className="absolute inset-0">
          {lines.map((line, idx) => {
            const isLast = idx === lines.length - 1;
            const isHeader = idx === 0;
            return (
              <div key={idx} className={isHeader ? accentToneClass : undefined}>
                {line}
                {isLast && !reducedMotion && (
                  <span
                    className={`ml-1 inline-block h-[0.9em] w-[0.42em] translate-y-[0.12em] rounded-[2px] ${caretClass}`}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </motion.div>
  );
};

interface ClayOffscreenItemProps {
  phase: LandingDecorPhase;
  reducedMotion?: boolean;
  /** Off-screen starting/exiting offset in px */
  offX: number;
  offY: number;
  enterDelay?: number;
  rotBase: number;
  rotSwing: number;
  xSway: number;
  yLift: number;
  swingDuration: number;
  pivotY?: string;
  className: string;
  children: React.ReactNode;
}

/**
 * Two-layer motion rig:
 *  - Outer wrapper handles smooth off-screen ease-in-out arrival & exit
 *  - Inner wrapper runs continuous silky pendulum swinging with zero conflict
 */
const ClayOffscreenItem: React.FC<ClayOffscreenItemProps> = ({
  phase,
  reducedMotion = false,
  offX,
  offY,
  enterDelay = 0,
  rotBase,
  rotSwing,
  xSway,
  yLift,
  swingDuration,
  pivotY = '-18px',
  className,
  children,
}) => {
  const isEntered = phase === 'enter';
  const isExiting = phase === 'exit';

  return (
    <motion.div
      aria-hidden="true"
      initial={
        reducedMotion
          ? { opacity: 1, x: 0, y: 0, scale: 1 }
          : { opacity: 0, x: offX, y: offY, scale: 0.78 }
      }
      animate={
        reducedMotion
          ? { opacity: isEntered ? 1 : 0, x: 0, y: 0, scale: 1 }
          : isEntered
            ? { opacity: 1, x: 0, y: 0, scale: 1 }
            : { opacity: 0, x: offX, y: offY, scale: 0.82 }
      }
      transition={
        reducedMotion
          ? { duration: 0.2 }
          : isExiting
            ? { duration: 0.58, delay: enterDelay * 0.35, ease: EASE_EXIT_OFFSCREEN }
            : { duration: 0.92, delay: enterDelay, ease: EASE_GLIDE_IN_OUT }
      }
      className={`absolute will-change-transform ${className}`}
    >
      <motion.div
        animate={
          reducedMotion
            ? { rotate: rotBase }
            : {
                rotate: [rotBase - rotSwing, rotBase + rotSwing, rotBase - rotSwing],
                x: [-xSway, xSway, -xSway],
                y: [0, -yLift, 0, -yLift * 0.85, 0],
              }
        }
        transition={
          reducedMotion
            ? { duration: 0 }
            : {
                duration: swingDuration,
                delay: enterDelay,
                repeat: Infinity,
                ease: 'easeInOut',
              }
        }
        style={{ transformOrigin: `50% ${pivotY}` }}
      >
        {children}
      </motion.div>
    </motion.div>
  );
};

/**
 * Landing-page ambient stage:
 *  - Enlarged, higher-opacity prompt generation streams with varied typography, speeds,
 *    and diagonal angles (intentionally bleeding off selected screen edges, not all 4 corners).
 *  - Sculpted pastel claymorphism PromptForge items gliding in from off-screen with smooth
 *    ease-in-out motion and gently swinging while on stage.
 */
export const LandingAmbientDecor: React.FC<LandingAmbientDecorProps> = ({
  phase = 'enter',
  reducedMotion = false,
  className = '',
}) => {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden select-none ${className}`}
    >
      {/* ================================================================== */}
      {/*  1. ENLARGED VARIED-STYLE ANGLED PROMPT STREAMS (Bleeding Edges)   */}
      {/* ================================================================== */}

      {/* Stream 1: Top-Right — Large Monospace Code Spec, fast typing (24ms), -13deg, bleeds off right edge */}
      <AngledPromptStream
        scripts={MONO_TECH_SCRIPTS}
        startOffsetChars={32}
        charDelayMs={24}
        angleDeg={-13}
        fontClass="font-mono text-[15px] leading-[1.62] tracking-[0.01em] sm:text-[17px] lg:text-[19px]"
        bodyToneClass="text-[#2d162a]/[0.29]"
        accentToneClass="text-[#be185d]/[0.40] font-medium"
        caretClass="bg-[#be185d]/[0.48]"
        phase={phase}
        reducedMotion={reducedMotion}
        className="absolute -right-14 top-6 hidden w-[430px] sm:block md:-right-16 md:top-8 lg:w-[500px]"
      />

      {/* Stream 2: Bottom-Left — Oversized Luxury Serif Italic Prompt, poetic slower typing (44ms), horizontal 0deg, bleeds off left edge */}
      <AngledPromptStream
        scripts={SERIF_CREATIVE_SCRIPTS}
        startOffsetChars={22}
        charDelayMs={44}
        angleDeg={0}
        fontClass="font-display italic text-[22px] font-medium leading-[1.34] tracking-[-0.01em] sm:text-[26px] lg:text-[31px]"
        bodyToneClass="text-[#241328]/[0.28]"
        accentToneClass="text-[#9d174d]/[0.36]"
        caretClass="bg-[#be185d]/[0.42]"
        phase={phase}
        reducedMotion={reducedMotion}
        className="absolute bottom-6 -left-6 hidden w-[440px] sm:block md:bottom-8 md:-left-8 lg:bottom-10 lg:w-[540px]"
      />

      {/* Stream 3: Mid-Right Edge Bleed — Clean Sans Brief, medium typing (33ms), +7.5deg, bleeding past far-right edge */}
      <AngledPromptStream
        scripts={SANS_BRIEF_SCRIPTS}
        startOffsetChars={18}
        charDelayMs={33}
        angleDeg={7.5}
        fontClass="font-sans text-[13.5px] font-medium leading-[1.65] tracking-[0.015em] lg:text-[15.5px]"
        bodyToneClass="text-[#312e81]/[0.23]"
        accentToneClass="text-[#6d28d9]/[0.33] text-[12px] tracking-[0.12em] uppercase"
        caretClass="bg-[#7c3aed]/[0.40]"
        phase={phase}
        reducedMotion={reducedMotion}
        className="absolute -right-24 top-[44%] hidden w-[360px] xl:block"
      />

      {/* ================================================================== */}
      {/*  2. CLAYMORPHISM PROMPTFORGE ITEMS (Arrive From Off-Screen + Swing)*/}
      {/* ================================================================== */}

      {/* Clay Item A — Pink-Blush Prompt Sparkle Tile (Glides in from Off-Screen Bottom-Right) */}
      <ClayOffscreenItem
        phase={phase}
        reducedMotion={reducedMotion}
        offX={240}
        offY={180}
        enterDelay={0.05}
        rotBase={11}
        rotSwing={6.5}
        xSway={5.5}
        yLift={5.5}
        swingDuration={3.8}
        pivotY="-18px"
        className="bottom-14 right-14 hidden md:flex lg:bottom-16 lg:right-20"
      >
        <div
          className="relative flex h-16 w-16 items-center justify-center rounded-[22px]"
          style={{
            background: 'linear-gradient(145deg, #ffd6ec 0%, #ffb8e0 55%, #f59bcc 100%)',
            boxShadow:
              '0 20px 38px -8px rgba(219, 39, 119, 0.30), 0 6px 14px -4px rgba(190, 24, 93, 0.16), inset 5px 6px 11px rgba(255, 255, 255, 0.88), inset -5px -7px 13px rgba(190, 24, 93, 0.28)',
          }}
        >
          <span
            className="absolute left-2.5 top-2 h-2 w-5.5 rounded-full opacity-75"
            style={{
              background: 'linear-gradient(90deg, rgba(255,255,255,0.95), rgba(255,255,255,0.15))',
              transform: 'rotate(-16deg)',
            }}
          />
          <svg
            viewBox="0 0 32 32"
            fill="none"
            className="h-8 w-8 drop-shadow-[0_3px_5px_rgba(157,23,77,0.28)]"
          >
            <path
              d="M16 4.5C17.2 10.6 21.4 14.8 27.5 16C21.4 17.2 17.2 21.4 16 27.5C14.8 21.4 10.6 17.2 4.5 16C10.6 14.8 14.8 10.6 16 4.5Z"
              fill="#fff7fb"
            />
            <circle cx="24" cy="8.5" r="2.1" fill="#fff7fb" fillOpacity="0.92" />
          </svg>
        </div>
      </ClayOffscreenItem>

      {/* Clay Item B — Sky-Ice Token Optimizer Pill (Glides in from Off-Screen Bottom-Right) */}
      <ClayOffscreenItem
        phase={phase}
        reducedMotion={reducedMotion}
        offX={260}
        offY={110}
        enterDelay={0.16}
        rotBase={-7}
        rotSwing={5.5}
        xSway={4.5}
        yLift={4.8}
        swingDuration={4.3}
        pivotY="-14px"
        className="bottom-30 right-34 hidden lg:flex xl:bottom-34 xl:right-42"
      >
        <div
          className="relative flex h-11 items-center gap-2 rounded-full px-4"
          style={{
            background: 'linear-gradient(145deg, #d5f2ff 0%, #99dcff 58%, #74c6fa 100%)',
            boxShadow:
              '0 16px 30px -8px rgba(14, 165, 233, 0.28), inset 4px 4px 9px rgba(255, 255, 255, 0.9), inset -4px -5px 10px rgba(3, 105, 161, 0.24)',
          }}
        >
          <span
            className="h-3.5 w-3.5 rounded-full"
            style={{
              background: 'linear-gradient(145deg, #ffffff 0%, #e0f2fe 100%)',
              boxShadow:
                '0 2px 5px rgba(3, 105, 161, 0.25), inset -1px -2px 3px rgba(56, 189, 248, 0.35)',
            }}
          />
          <span className="flex items-end gap-1">
            <span className="h-2.5 w-1.5 rounded-full bg-white/90 shadow-[0_1px_2px_rgba(3,105,161,0.22)]" />
            <span className="h-3.5 w-1.5 rounded-full bg-white/95 shadow-[0_1px_2px_rgba(3,105,161,0.22)]" />
            <span className="h-4.5 w-1.5 rounded-full bg-white shadow-[0_1px_2px_rgba(3,105,161,0.22)]" />
          </span>
        </div>
      </ClayOffscreenItem>

      {/* Clay Item C — Lavender Prompt Syntax Tile < /> (Glides in from Off-Screen Top-Left) */}
      <ClayOffscreenItem
        phase={phase}
        reducedMotion={reducedMotion}
        offX={-240}
        offY={-160}
        enterDelay={0.08}
        rotBase={-11}
        rotSwing={6}
        xSway={5}
        yLift={5.2}
        swingDuration={4.1}
        pivotY="-18px"
        className="left-14 top-14 hidden md:flex lg:left-20 lg:top-18"
      >
        <div
          className="relative flex h-13 w-17 items-center justify-center rounded-[20px]"
          style={{
            background: 'linear-gradient(145deg, #ede9fe 0%, #c9b8ff 56%, #b299fc 100%)',
            boxShadow:
              '0 18px 34px -8px rgba(124, 92, 255, 0.30), 0 6px 12px -4px rgba(109, 40, 217, 0.14), inset 4px 5px 10px rgba(255, 255, 255, 0.88), inset -5px -6px 12px rgba(91, 33, 182, 0.26)',
          }}
        >
          <span
            className="absolute left-2.5 top-1.5 h-1.5 w-5.5 rounded-full opacity-80"
            style={{
              background: 'linear-gradient(90deg, rgba(255,255,255,0.95), rgba(255,255,255,0.12))',
            }}
          />
          <svg
            viewBox="0 0 38 24"
            fill="none"
            className="h-6.5 w-9.5 drop-shadow-[0_2px_4px_rgba(91,33,182,0.26)]"
          >
            <path
              d="M12.5 6.5L6.5 12L12.5 17.5"
              stroke="#ffffff"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M25.5 6.5L31.5 12L25.5 17.5"
              stroke="#ffffff"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M21 5.5L17 18.5"
              stroke="#ffffff"
              strokeWidth="3"
              strokeLinecap="round"
              strokeOpacity="0.92"
            />
          </svg>
        </div>
      </ClayOffscreenItem>

      {/* Clay Item D — Soft Peach-Cream Prompt Chat Bubble (Glides in from Off-Screen Left) */}
      <ClayOffscreenItem
        phase={phase}
        reducedMotion={reducedMotion}
        offX={-260}
        offY={-60}
        enterDelay={0.2}
        rotBase={8}
        rotSwing={5.8}
        xSway={4.8}
        yLift={4.5}
        swingDuration={4.5}
        pivotY="-16px"
        className="left-32 top-32 hidden lg:flex xl:left-40 xl:top-36"
      >
        <div
          className="relative flex h-12 w-16 items-center justify-center gap-1.5 rounded-[19px] rounded-bl-[6px]"
          style={{
            background: 'linear-gradient(145deg, #ffedd5 0%, #fed7aa 54%, #fdba8c 100%)',
            boxShadow:
              '0 16px 32px -8px rgba(234, 88, 12, 0.24), inset 4px 5px 9px rgba(255, 255, 255, 0.92), inset -4px -6px 11px rgba(194, 65, 12, 0.22)',
          }}
        >
          <span className="h-2.5 w-2.5 rounded-full bg-white shadow-[0_2px_3px_rgba(194,65,12,0.22)]" />
          <span className="h-2.5 w-2.5 rounded-full bg-white/95 shadow-[0_2px_3px_rgba(194,65,12,0.22)]" />
          <span className="h-2.5 w-2.5 rounded-full bg-white/90 shadow-[0_2px_3px_rgba(194,65,12,0.22)]" />
        </div>
      </ClayOffscreenItem>

      {/* Clay Micro-Bead 1 — Mint Sphere (Glides in from Off-Screen Left) */}
      <ClayOffscreenItem
        phase={phase}
        reducedMotion={reducedMotion}
        offX={-170}
        offY={-30}
        enterDelay={0.26}
        rotBase={0}
        rotSwing={4}
        xSway={4}
        yLift={4.2}
        swingDuration={3.6}
        pivotY="-12px"
        className="left-10 top-38 hidden md:block"
      >
        <span
          className="block h-5.5 w-5.5 rounded-full"
          style={{
            background: 'radial-gradient(circle at 32% 30%, #ecfdf5 0%, #86efac 55%, #34d399 100%)',
            boxShadow:
              '0 10px 18px -4px rgba(16, 185, 129, 0.28), inset 2px 3px 5px rgba(255,255,255,0.9), inset -2px -3px 5px rgba(5,150,105,0.26)',
          }}
        />
      </ClayOffscreenItem>

      {/* Clay Micro-Bead 2 — Blush Sphere (Glides in from Off-Screen Bottom-Right) */}
      <ClayOffscreenItem
        phase={phase}
        reducedMotion={reducedMotion}
        offX={190}
        offY={130}
        enterDelay={0.3}
        rotBase={0}
        rotSwing={4.5}
        xSway={4.5}
        yLift={4.6}
        swingDuration={4.0}
        pivotY="-12px"
        className="bottom-18 right-44 hidden lg:block"
      >
        <span
          className="block h-4.5 w-4.5 rounded-full"
          style={{
            background: 'radial-gradient(circle at 32% 30%, #fff1f2 0%, #fbcfe8 55%, #f472b6 100%)',
            boxShadow:
              '0 8px 16px -4px rgba(236, 72, 153, 0.28), inset 2px 2px 4px rgba(255,255,255,0.9), inset -2px -2px 4px rgba(190,24,93,0.24)',
          }}
        />
      </ClayOffscreenItem>
    </div>
  );
};
