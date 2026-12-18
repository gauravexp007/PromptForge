import { useEffect, type RefObject } from 'react';

/**
 * Smooth-flow wheel scrolling with frame-rate-independent exponential damping.
 * Turns stepped mouse-wheel notches into buttery fluid momentum inside scrollable
 * containers while staying synchronized with scrollbar drags, touch, and keyboard scroll.
 */
export function useSmoothFlowScroll(
  ref: RefObject<HTMLElement | null>,
  enabled = true
): void {
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;

    let rafId = 0;
    let targetTop = el.scrollTop;
    let currentTop = el.scrollTop;
    let lastTs = 0;
    let isAnimating = false;

    const getMaxScroll = () => Math.max(0, el.scrollHeight - el.clientHeight);

    const stop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      isAnimating = false;
      lastTs = 0;
    };

    const tick = (now: number) => {
      const maxScroll = getMaxScroll();
      targetTop = Math.max(0, Math.min(maxScroll, targetTop));

      const dt = lastTs ? Math.min(0.05, (now - lastTs) / 1000) : 1 / 60;
      lastTs = now;

      // Frame-rate independent velvety glide damping
      const alpha = 1 - Math.exp(-dt * 9.5);
      currentTop += (targetTop - currentTop) * alpha;

      if (Math.abs(targetTop - currentTop) < 0.15) {
        el.scrollTop = targetTop;
        currentTop = targetTop;
        stop();
        return;
      }

      el.scrollTop = currentTop;
      rafId = window.requestAnimationFrame(tick);
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return;
      const maxScroll = getMaxScroll();
      if (maxScroll <= 0) return;

      // Normalize delta across pixel / line / page modes with gentle spike smoothing
      let deltaY = e.deltaY;
      if (e.deltaMode === 1) deltaY *= 32;
      else if (e.deltaMode === 2) deltaY *= el.clientHeight * 0.85;
      deltaY = Math.max(-240, Math.min(240, deltaY));

      // Yield to any nested scrollable element (e.g., dropdown listbox) that can still scroll
      let node = e.target instanceof HTMLElement ? e.target : null;
      while (node && node !== el) {
        const childMax = node.scrollHeight - node.clientHeight;
        if (childMax > 1) {
          const overflowY = window.getComputedStyle(node).overflowY;
          if (overflowY === 'auto' || overflowY === 'scroll') {
            const childCanScrollUp = deltaY < 0 && node.scrollTop > 0;
            const childCanScrollDown = deltaY > 0 && node.scrollTop < childMax - 0.5;
            if (childCanScrollUp || childCanScrollDown) return;
          }
        }
        node = node.parentElement;
      }

      // If at boundary and scrolling further out, let browser ignore cleanly
      const atTop = el.scrollTop <= 0 && deltaY < 0;
      const atBottom = el.scrollTop >= maxScroll - 0.5 && deltaY > 0;
      if (atTop || atBottom) return;

      e.preventDefault();

      if (!isAnimating) {
        currentTop = el.scrollTop;
        targetTop = el.scrollTop;
      }

      targetTop = Math.max(0, Math.min(maxScroll, targetTop + deltaY * 0.96));

      if (!isAnimating) {
        isAnimating = true;
        lastTs = 0;
        rafId = window.requestAnimationFrame(tick);
      }
    };

    // Keep state synced when user drags scrollbar thumb or scrolls via keyboard/touch
    const onNativeScroll = () => {
      if (!isAnimating) {
        currentTop = el.scrollTop;
        targetTop = el.scrollTop;
      }
    };

    const onPointerDown = () => {
      stop();
      currentTop = el.scrollTop;
      targetTop = el.scrollTop;
    };

    const prevScrollBehavior = el.style.scrollBehavior;
    el.style.scrollBehavior = 'auto';

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('scroll', onNativeScroll, { passive: true });
    el.addEventListener('pointerdown', onPointerDown, { passive: true });

    return () => {
      stop();
      el.style.scrollBehavior = prevScrollBehavior;
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('scroll', onNativeScroll);
      el.removeEventListener('pointerdown', onPointerDown);
    };
  }, [ref, enabled]);
}
