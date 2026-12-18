import { useEffect, useState } from 'react';

const CLOCK_OFFSET_STORAGE_KEY = 'pf_server_clock_offset_ms';

let serverClockOffsetMs = (() => {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.sessionStorage.getItem(CLOCK_OFFSET_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
})();

/**
 * Calibrates client vs. server clock skew using the `X-Server-Time` (or `Date`)
 * HTTP response header so server-generated ISO timestamps always render accurate
 * relative times ("Just now", "2m ago", etc.) even if the server container clock
 * differs from the user's device clock.
 */
export function syncServerClockFromResponse(res: Response): void {
  const rawServerTime = res.headers.get('X-Server-Time');
  let serverMs = Number.NaN;

  if (rawServerTime) {
    const asNumber = Number(rawServerTime);
    if (Number.isFinite(asNumber) && asNumber > 1_000_000_000_000) {
      serverMs = asNumber;
    } else {
      serverMs = Date.parse(rawServerTime);
    }
  } else {
    const dateHeader = res.headers.get('Date');
    if (dateHeader) {
      serverMs = Date.parse(dateHeader);
    }
  }

  if (!Number.isFinite(serverMs)) return;

  const rawOffset = Date.now() - serverMs;
  // Ignore sub-2-second network transit jitter; preserve real clock skew accurately
  const nextOffset = Math.abs(rawOffset) < 2000 ? 0 : rawOffset;
  serverClockOffsetMs = nextOffset;

  try {
    window.sessionStorage.setItem(CLOCK_OFFSET_STORAGE_KEY, String(Math.round(nextOffset)));
  } catch {
    // Ignore storage errors in private contexts
  }
}

export function toCalibratedMs(iso: string): number {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return Number.NaN;
  return parsed + serverClockOffsetMs;
}

export function formatRelativeTime(iso: string, nowMs: number = Date.now()): string {
  const adjustedTs = toCalibratedMs(iso);
  if (Number.isNaN(adjustedTs)) return iso;

  const diffSec = Math.max(0, Math.floor((nowMs - adjustedTs) / 1000));

  if (diffSec < 45) return 'Just now';
  if (diffSec < 3600) return `${Math.max(1, Math.floor(diffSec / 60))}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function formatSavedPercent(value: number): string {
  if (!Number.isFinite(value)) return '0.0';
  return value.toFixed(1);
}

/**
 * Triggers a light periodic re-render so relative timestamps ("Just now" -> "1m ago")
 * stay accurate as real time advances.
 */
export function useNowTick(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(Date.now());
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);

  return now;
}
