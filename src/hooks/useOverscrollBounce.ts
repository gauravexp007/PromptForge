import { useCallback, useEffect, useState, type RefObject } from 'react';

interface UseOverscrollBounceOptions {
  enabled?: boolean;
  /** Maximum rubber-band displacement in pixels at top or bottom edge */
  maxPull?: number;
  /** Optional external ref kept in sync with the scrollable container */
  externalScrollRef?: RefObject<HTMLDivElement | null>;
}

interface UseOverscrollBounceReturn {
  scrollRef: (node: HTMLElement | null) => void;
  contentRef: (node: HTMLElement | null) => void;
}

const DRAG_EXEMPT_SELECTOR =
  'input, textarea, select, option, pre, code, [contenteditable="true"], [role="slider"]';

function hasInnerScrollableRoom(
  target: EventTarget | null,
  boundaryEl: HTMLElement,
  deltaY: number
): boolean {
  let node = target instanceof HTMLElement ? target : null;
  while (node && node !== boundaryEl) {
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    if (overflowY === 'auto' || overflowY === 'scroll') {
      const canScrollUp = deltaY < 0 && node.scrollTop > 1;
      const canScrollDown =
        deltaY > 0 && node.scrollTop + node.clientHeight < node.scrollHeight - 1;
      if (canScrollUp || canScrollDown) {
        return true;
      }
    }
    node = node.parentElement;
  }
  return false;
}

function isDragExemptTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest(DRAG_EXEMPT_SELECTOR));
}

/**
 * Silky elastic overscroll bounce for top and bottom scroll boundaries.
 * - Wheel / trackpad: expressive elastic stretch with a strict capped impulse
 *   window + OS inertia lockout so it NEVER sticks up or down and always flows
 *   smoothly back immediately.
 * - Mouse click-and-hold / Touch hold: stays held stretched for as long as the
 *   user holds down the mouse button (or finger) and stretches past a boundary,
 *   then immediately glides back with smooth continuous spring physics on release.
 */
export function useOverscrollBounce({
  enabled = true,
  maxPull = 56,
  externalScrollRef,
}: UseOverscrollBounceOptions = {}): UseOverscrollBounceReturn {
  const [scrollEl, setScrollEl] = useState<HTMLElement | null>(null);
  const [contentEl, setContentEl] = useState<HTMLElement | null>(null);

  const scrollRef = useCallback(
    (node: HTMLElement | null) => {
      if (externalScrollRef) {
        (externalScrollRef as { current: HTMLDivElement | null }).current =
          node as HTMLDivElement | null;
      }
      setScrollEl(node);
    },
    [externalScrollRef]
  );

  const contentRef = useCallback((node: HTMLElement | null) => {
    setContentEl(node);
  }, []);

  useEffect(() => {
    if (!enabled || !scrollEl || !contentEl) {
      if (contentEl) {
        contentEl.style.transform = '';
        contentEl.style.willChange = '';
      }
      return;
    }

    const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const isReduced = () =>
      reducedQuery.matches ||
      document.documentElement.getAttribute('data-reduced-motion') === 'true';

    // Continuous spring physics state (px and px/s)
    let pos = 0;
    let vel = 0;
    let target = 0;
    let rawDrive = 0;
    let mode: 'idle' | 'pushing' | 'returning' = 'idle';
    let rafId = 0;
    let lastFrameAt = 0;

    // Wheel / trackpad burst window (strictly capped so wheel NEVER sticks)
    let pushStartAt = 0;
    let lastWheelAt = 0;
    let lockedDir: -1 | 0 | 1 = 0;
    let lastBlockedWheelAt = 0;

    // Active hold-and-stretch state (mouse click hold OR touch hold)
    let holdActive = false;
    let mouseCandidate = false;
    let mouseDragEngaged = false;
    let mousePointerId: number | null = null;
    let startPointerX = 0;
    let startPointerY = 0;
    let lastPointerY = 0;
    let holdRawPull = 0;
    let suppressNextClick = false;
    let prevBodyUserSelect = '';
    let userSelectLocked = false;

    const WHEEL_GAP_MS = 34;
    const MAX_WHEEL_BURST_MS = 100;
    const MOMENTUM_RESET_GAP_MS = 145;
    const MOUSE_ENGAGE_THRESHOLD_PX = 5;
    const MAX_SUBSTEP_S = 1 / 240;

    // Physics tuning: fluid elastic stretch + silky critically-damped return flow
    const WHEEL_STIFFNESS = 310;
    const WHEEL_DAMPING = 30;
    const HOLD_STIFFNESS = 560;
    const HOLD_DAMPING = 47;
    const RETURN_STIFFNESS = 220;
    const RETURN_DAMPING = 29.6; // zeta ~ 1.0 (smooth, seamless ease-out return with zero sticking)

    // Hyperbolic iOS-style rubber-band resistance
    const mapPull = (raw: number): number => {
      if (raw === 0) return 0;
      const sign = raw > 0 ? 1 : -1;
      const mag = Math.abs(raw);
      return sign * ((mag * maxPull) / (mag + maxPull * 1.12));
    };

    const inverseMapPull = (currentPos: number): number => {
      const clamped = Math.max(-maxPull * 0.85, Math.min(maxPull * 0.85, currentPos));
      if (Math.abs(clamped) < 0.05) return 0;
      return (
        Math.sign(clamped) *
        ((Math.abs(clamped) * maxPull * 1.12) / Math.max(4, maxPull - Math.abs(clamped)))
      );
    };

    const setSelectionLock = (locked: boolean) => {
      if (locked && !userSelectLocked) {
        prevBodyUserSelect = document.body.style.userSelect;
        document.body.style.userSelect = 'none';
        userSelectLocked = true;
      } else if (!locked && userSelectLocked) {
        document.body.style.userSelect = prevBodyUserSelect;
        userSelectLocked = false;
      }
    };

    const applyTransform = (val: number) => {
      if (Math.abs(val) < 0.03) {
        contentEl.style.transform = '';
        contentEl.style.willChange = '';
      } else {
        contentEl.style.willChange = 'transform';
        contentEl.style.transform = `translate3d(0, ${val.toFixed(3)}px, 0)`;
      }
    };

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      lastFrameAt = 0;
    };

    const releaseToOrigin = (now = performance.now(), lockDirection?: -1 | 0 | 1) => {
      target = 0;
      rawDrive = 0;
      holdRawPull = 0;
      if (lockDirection !== undefined) {
        lockedDir = lockDirection;
        lastBlockedWheelAt = now;
      }
      if (Math.abs(pos) < 0.04 && Math.abs(vel) < 0.8) {
        pos = 0;
        vel = 0;
        mode = 'idle';
        applyTransform(0);
        stopLoop();
        return;
      }
      mode = 'returning';
      ensureLoop();
    };

    const integrateSpring = (dtTotal: number, stiffness: number, damping: number) => {
      let remaining = dtTotal;
      while (remaining > 0) {
        const dt = Math.min(remaining, MAX_SUBSTEP_S);
        const accel = (target - pos) * stiffness - vel * damping;
        vel += accel * dt;
        pos += vel * dt;

        const ceiling = maxPull * 1.08;
        if (pos > ceiling) {
          pos = ceiling;
          if (vel > 0) vel *= 0.2;
        } else if (pos < -ceiling) {
          pos = -ceiling;
          if (vel < 0) vel *= 0.2;
        }

        remaining -= dt;
      }
    };

    const tick = (now: number) => {
      rafId = 0;
      const dt = lastFrameAt ? Math.min(0.05, Math.max(0.002, (now - lastFrameAt) / 1000)) : 1 / 60;
      lastFrameAt = now;

      if (mode === 'pushing' && !holdActive) {
        // Strict wheel release: never lets wheel/trackpad momentum keep the page stuck
        const wheelStopped = now - lastWheelAt >= WHEEL_GAP_MS;
        const burstDone = now - pushStartAt >= MAX_WHEEL_BURST_MS;
        if (wheelStopped || burstDone) {
          const dir: -1 | 0 | 1 =
            target > 0.01 || pos > 0.01 ? 1 : target < -0.01 || pos < -0.01 ? -1 : 0;
          releaseToOrigin(now, burstDone ? dir : 0);
        }
      }

      if (mode === 'pushing') {
        if (holdActive) {
          integrateSpring(dt, HOLD_STIFFNESS, HOLD_DAMPING);
        } else {
          integrateSpring(dt, WHEEL_STIFFNESS, WHEEL_DAMPING);
        }
        applyTransform(pos);

        if (
          holdActive ||
          Math.abs(pos) > 0.04 ||
          Math.abs(target) > 0.04 ||
          Math.abs(vel) > 0.8
        ) {
          rafId = window.requestAnimationFrame(tick);
        } else {
          pos = 0;
          vel = 0;
          target = 0;
          rawDrive = 0;
          mode = 'idle';
          applyTransform(0);
          lastFrameAt = 0;
        }
        return;
      }

      if (mode === 'returning') {
        integrateSpring(dt, RETURN_STIFFNESS, RETURN_DAMPING);
        applyTransform(pos);

        if (Math.abs(pos) < 0.04 && Math.abs(vel) < 0.8) {
          pos = 0;
          vel = 0;
          target = 0;
          rawDrive = 0;
          mode = 'idle';
          applyTransform(0);
          lastFrameAt = 0;
          return;
        }

        rafId = window.requestAnimationFrame(tick);
      }
    };

    const ensureLoop = () => {
      if (!rafId) {
        lastFrameAt = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    // -------------------------------------------------------------------------
    // 1. Wheel / Trackpad: crisp expressive bounce, guaranteed never to stick
    // -------------------------------------------------------------------------
    const handleWheel = (e: WheelEvent) => {
      if (holdActive || isReduced() || e.ctrlKey || e.metaKey) return;
      if (Math.abs(e.deltaY) < Math.abs(e.deltaX) * 1.15) return;

      const deltaY =
        e.deltaMode === 1
          ? e.deltaY * 16
          : e.deltaMode === 2
            ? e.deltaY * scrollEl.clientHeight
            : e.deltaY;
      if (deltaY === 0) return;

      if (hasInnerScrollableRoom(e.target, scrollEl, deltaY)) {
        return;
      }

      const now = performance.now();
      const maxScroll = Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight);
      const atTop = scrollEl.scrollTop <= 1;
      const atBottom = scrollEl.scrollTop >= maxScroll - 1;

      const pushDir: -1 | 0 | 1 = atTop && deltaY < 0 ? 1 : atBottom && deltaY > 0 ? -1 : 0;

      // Absorb trailing same-direction OS trackpad inertia until user pauses or reverses
      if (lockedDir !== 0) {
        if (pushDir !== lockedDir || now - lastBlockedWheelAt > MOMENTUM_RESET_GAP_MS) {
          lockedDir = 0;
        } else {
          lastBlockedWheelAt = now;
          if (e.cancelable) e.preventDefault();
          return;
        }
      }

      // Immediately release if user scrolls back in the opposite direction
      if ((pos > 0.2 && deltaY > 0) || (pos < -0.2 && deltaY < 0)) {
        releaseToOrigin(now, 0);
        return;
      }

      if (pushDir !== 0) {
        if (e.cancelable) e.preventDefault();

        // Never stall an active return with trailing wheel momentum ticks
        if (mode === 'returning') {
          lockedDir = pushDir;
          lastBlockedWheelAt = now;
          return;
        }

        if (mode === 'idle') {
          mode = 'pushing';
          pushStartAt = now;
          rawDrive = 0;
          target = 0;
        }

        lastWheelAt = now;
        const step = Math.min(54, Math.max(12, Math.abs(deltaY) * 0.62));
        rawDrive = Math.max(-maxPull * 5.5, Math.min(maxPull * 5.5, rawDrive + pushDir * step));
        target = mapPull(rawDrive);
        ensureLoop();
      }
    };

    // -------------------------------------------------------------------------
    // 2. Mouse Click-Hold-and-Stretch: holds while button is down, smooth return on release
    // -------------------------------------------------------------------------
    const endMouseHold = () => {
      const wasEngaged = mouseDragEngaged;
      const capturedId = mousePointerId;
      mouseCandidate = false;
      mouseDragEngaged = false;
      mousePointerId = null;
      setSelectionLock(false);

      if (capturedId !== null) {
        try {
          if (scrollEl.hasPointerCapture(capturedId)) {
            scrollEl.releasePointerCapture(capturedId);
          }
        } catch {
          // Ignore if pointer capture already released
        }
      }

      if (wasEngaged) {
        suppressNextClick = true;
        window.setTimeout(() => {
          suppressNextClick = false;
        }, 60);
      }

      if (holdActive) {
        holdActive = false;
        releaseToOrigin(performance.now(), 0);
      } else if (Math.abs(pos) > 0.04 && mode !== 'returning') {
        releaseToOrigin(performance.now(), 0);
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0 || isReduced()) return;
      if (isDragExemptTarget(e.target)) return;

      mouseCandidate = true;
      mouseDragEngaged = false;
      mousePointerId = e.pointerId;
      startPointerX = e.clientX;
      startPointerY = e.clientY;
      lastPointerY = e.clientY;
      lockedDir = 0;
    };

    const handleWindowPointerMove = (e: PointerEvent) => {
      if (!mouseCandidate || e.pointerType !== 'mouse') return;
      if (mousePointerId !== null && e.pointerId !== mousePointerId) return;

      // Extra guard: if mouse button is no longer held (e.g. released outside iframe), release immediately
      if ((e.buttons & 1) === 0) {
        endMouseHold();
        return;
      }

      const dy = e.clientY - lastPointerY;
      lastPointerY = e.clientY;

      const maxScroll = Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight);
      const atTop = scrollEl.scrollTop <= 1;
      const atBottom = scrollEl.scrollTop >= maxScroll - 1;

      if (!mouseDragEngaged) {
        const totalDx = e.clientX - startPointerX;
        const totalDy = e.clientY - startPointerY;

        // Abort candidate if user is dragging mostly horizontally (e.g. selecting text across a line)
        if (Math.abs(totalDx) > 10 && Math.abs(totalDx) > Math.abs(totalDy) * 1.15) {
          mouseCandidate = false;
          mousePointerId = null;
          return;
        }

        if (Math.abs(totalDy) < MOUSE_ENGAGE_THRESHOLD_PX) return;

        const pullingDownAtTop = atTop && totalDy > 0;
        const pullingUpAtBottom = atBottom && totalDy < 0;
        if (!pullingDownAtTop && !pullingUpAtBottom) {
          mouseCandidate = false;
          mousePointerId = null;
          return;
        }

        // Engage mouse click-hold elastic stretch!
        mouseDragEngaged = true;
        holdActive = true;
        mode = 'pushing';
        holdRawPull = inverseMapPull(pos) + totalDy * 0.92;
        setSelectionLock(true);
        window.getSelection()?.removeAllRanges();
        try {
          scrollEl.setPointerCapture(e.pointerId);
        } catch {
          // Ignore if capture is unsupported
        }
        target = mapPull(holdRawPull);
        ensureLoop();
        return;
      }

      if (dy === 0) return;

      const nextRaw = holdRawPull + dy * 0.92;
      // If user drags past 0 into opposite direction when only one edge is active, clamp cleanly at 0
      if ((holdRawPull > 0 && nextRaw < 0 && !atBottom) || (holdRawPull < 0 && nextRaw > 0 && !atTop)) {
        holdRawPull = 0;
      } else {
        holdRawPull = Math.max(-maxPull * 6.5, Math.min(maxPull * 6.5, nextRaw));
      }

      mode = 'pushing';
      target = mapPull(holdRawPull);
      ensureLoop();
    };

    const handleWindowPointerUp = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      if (mouseCandidate || mouseDragEngaged || holdActive) {
        endMouseHold();
      }
    };

    const handleWindowMouseUp = () => {
      if (mouseCandidate || mouseDragEngaged || holdActive) {
        endMouseHold();
      }
    };

    const handleClickCapture = (e: MouseEvent) => {
      if (suppressNextClick) {
        e.preventDefault();
        e.stopPropagation();
        suppressNextClick = false;
      }
    };

    // -------------------------------------------------------------------------
    // 3. Touch Hold-and-Stretch: holds while finger is down, smooth return on lift
    // -------------------------------------------------------------------------
    const handleTouchStart = (e: TouchEvent) => {
      if (isReduced() || e.touches.length !== 1) return;
      holdActive = true;
      lockedDir = 0;
      lastPointerY = e.touches[0].clientY;
      holdRawPull = inverseMapPull(pos);
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!holdActive || mouseDragEngaged || isReduced() || e.touches.length !== 1) return;
      const y = e.touches[0].clientY;
      const dy = y - lastPointerY;
      lastPointerY = y;
      if (dy === 0) return;

      const maxScroll = Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight);
      const atTop = scrollEl.scrollTop <= 1;
      const atBottom = scrollEl.scrollTop >= maxScroll - 1;

      const pullingDownAtTop = atTop && dy > 0;
      const pullingUpAtBottom = atBottom && dy < 0;
      const unwinding = (holdRawPull > 0.3 && dy < 0) || (holdRawPull < -0.3 && dy > 0);

      if (pullingDownAtTop || pullingUpAtBottom || unwinding) {
        if (e.cancelable) e.preventDefault();
        mode = 'pushing';
        const nextRaw = holdRawPull + dy * 0.85;
        if ((holdRawPull > 0 && nextRaw < 0) || (holdRawPull < 0 && nextRaw > 0)) {
          holdRawPull = 0;
        } else {
          holdRawPull = Math.max(-maxPull * 6.5, Math.min(maxPull * 6.5, nextRaw));
        }
        target = mapPull(holdRawPull);
        ensureLoop();
      }
    };

    const handleTouchEnd = () => {
      if (!holdActive || mouseDragEngaged) return;
      holdActive = false;
      releaseToOrigin(performance.now(), 0);
    };

    // -------------------------------------------------------------------------
    // Safety Releases (never allow container to remain stuck)
    // -------------------------------------------------------------------------
    const handleWindowBlur = () => {
      endMouseHold();
      if (holdActive) {
        holdActive = false;
      }
      if (mode === 'pushing' || Math.abs(pos) > 0.04) {
        releaseToOrigin(performance.now(), 0);
      }
    };

    const handleScroll = () => {
      if (holdActive) return;
      const maxScroll = Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight);
      const atTop = scrollEl.scrollTop <= 1;
      const atBottom = scrollEl.scrollTop >= maxScroll - 1;
      if (!atTop && !atBottom && Math.abs(pos) > 0.04 && mode !== 'returning') {
        releaseToOrigin(performance.now(), 0);
      }
    };

    scrollEl.addEventListener('wheel', handleWheel, { passive: false });
    scrollEl.addEventListener('scroll', handleScroll, { passive: true });
    scrollEl.addEventListener('pointerdown', handlePointerDown, { passive: true });
    scrollEl.addEventListener('click', handleClickCapture, true);
    scrollEl.addEventListener('touchstart', handleTouchStart, { passive: true });
    scrollEl.addEventListener('touchmove', handleTouchMove, { passive: false });
    scrollEl.addEventListener('touchend', handleTouchEnd, { passive: true });
    scrollEl.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    window.addEventListener('pointermove', handleWindowPointerMove, { passive: true });
    window.addEventListener('pointerup', handleWindowPointerUp, { passive: true });
    window.addEventListener('pointercancel', handleWindowPointerUp, { passive: true });
    window.addEventListener('mouseup', handleWindowMouseUp, { passive: true });
    window.addEventListener('blur', handleWindowBlur, { passive: true });

    return () => {
      stopLoop();
      setSelectionLock(false);
      scrollEl.removeEventListener('wheel', handleWheel);
      scrollEl.removeEventListener('scroll', handleScroll);
      scrollEl.removeEventListener('pointerdown', handlePointerDown);
      scrollEl.removeEventListener('click', handleClickCapture, true);
      scrollEl.removeEventListener('touchstart', handleTouchStart);
      scrollEl.removeEventListener('touchmove', handleTouchMove);
      scrollEl.removeEventListener('touchend', handleTouchEnd);
      scrollEl.removeEventListener('touchcancel', handleTouchEnd);

      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', handleWindowPointerUp);
      window.removeEventListener('pointercancel', handleWindowPointerUp);
      window.removeEventListener('mouseup', handleWindowMouseUp);
      window.removeEventListener('blur', handleWindowBlur);

      contentEl.style.transform = '';
      contentEl.style.willChange = '';
    };
  }, [enabled, scrollEl, contentEl, maxPull]);

  return { scrollRef, contentRef };
}
