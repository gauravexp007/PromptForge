export const GUEST_FREE_PROMPT_LIMIT = 5;

let inMemoryGuestPromptCount = 0;

function clampQuotaCount(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.min(GUEST_FREE_PROMPT_LIMIT, Math.floor(value));
}

export function getGuestPromptCount(): number {
  return clampQuotaCount(inMemoryGuestPromptCount);
}

export function setGuestPromptCount(count: number): number {
  inMemoryGuestPromptCount = clampQuotaCount(count);
  return inMemoryGuestPromptCount;
}

export function incrementGuestPromptCount(delta = 1): number {
  const step = Number.isFinite(delta) && delta > 0 ? Math.floor(delta) : 1;
  return setGuestPromptCount(inMemoryGuestPromptCount + step);
}

export function resetGuestPromptCount(): void {
  inMemoryGuestPromptCount = 0;
}

export function getGuestPromptsRemaining(usedCount = getGuestPromptCount()): number {
  return Math.max(0, GUEST_FREE_PROMPT_LIMIT - clampQuotaCount(usedCount));
}
