import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';

interface TaglineSegment {
  lead: string;
  accent: string;
  tail?: string;
}

const HERO_TAGLINES: readonly TaglineSegment[] = [
  { lead: 'Turn ideas into ', accent: 'build-ready', tail: ' prompts' },
  { lead: 'Craft sharper specs in ', accent: 'fewer tokens' },
  { lead: 'From rough thought to ', accent: 'production brief' },
  { lead: 'Prompts engineered to ', accent: 'ship on try one' },
  { lead: 'Distill complex vision into ', accent: 'clear specs' },
  { lead: 'Write less noise, ', accent: 'build faster', tail: ' every time' },
  { lead: 'Shape every concept into an ', accent: 'exact blueprint' },
] as const;

const CYCLE_INTERVAL_MS = 3800;
const SMOOTH_EASE = [0.22, 1, 0.36, 1] as const;

interface RotatingTaglineProps {
  reducedMotion?: boolean;
}

export const RotatingTagline: React.FC<RotatingTaglineProps> = ({ reducedMotion = false }) => {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (reducedMotion) return;

    const timer = window.setInterval(() => {
      if (document.hidden) return;
      setIndex((prev) => (prev + 1) % HERO_TAGLINES.length);
    }, CYCLE_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [reducedMotion]);

  const current = reducedMotion ? HERO_TAGLINES[0] : HERO_TAGLINES[index];

  const renderContent = (seg: TaglineSegment) => (
    <>
      <span>{seg.lead}</span>
      <em className="font-normal italic tracking-[-0.015em] text-slate-950 dark:text-white">
        {seg.accent}
      </em>
      {seg.tail && <span>{seg.tail}</span>}
    </>
  );

  return (
    <h1
      className="font-display relative mb-7 grid min-h-[2.2em] w-full place-items-center overflow-hidden px-2 text-center font-normal leading-[1.06] tracking-[-0.02em] text-slate-900 lg:min-h-[1.24em] dark:text-white/95"
      style={{
        fontSize: 'clamp(38px, 5vw, 64px)',
        textWrap: 'balance',
      }}
      aria-live="polite"
    >
      {reducedMotion ? (
        <span className="col-start-1 row-start-1 lg:whitespace-nowrap">
          {renderContent(current)}
        </span>
      ) : (
        <AnimatePresence initial={false}>
          <motion.span
            key={index}
            initial={{ opacity: 0, y: 18, filter: 'blur(4px)' }}
            animate={{
              opacity: 1,
              y: 0,
              filter: 'blur(0px)',
              transition: {
                duration: 0.62,
                delay: 0.12,
                ease: SMOOTH_EASE,
              },
            }}
            exit={{
              opacity: 0,
              y: -18,
              filter: 'blur(4px)',
              transition: {
                duration: 0.44,
                ease: SMOOTH_EASE,
              },
            }}
            className="col-start-1 row-start-1 block w-full lg:whitespace-nowrap"
          >
            {renderContent(current)}
          </motion.span>
        </AnimatePresence>
      )}
    </h1>
  );
};
