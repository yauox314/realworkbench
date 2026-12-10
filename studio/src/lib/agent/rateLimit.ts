interface RateEntry {
  count: number;
  resetAt: number;
}

const WINDOW_MS = 24 * 60 * 60 * 1000;
const store = new Map<string, RateEntry>();

export function checkDemoRateLimit(ip: string, dailyLimit: number): {
  allowed: boolean;
  remaining: number;
  resetAt: number;
} {
  const now = Date.now();
  const existing = store.get(ip);

  if (!existing || now > existing.resetAt) {
    const next: RateEntry = { count: 1, resetAt: now + WINDOW_MS };
    store.set(ip, next);
    return {
      allowed: true,
      remaining: Math.max(0, dailyLimit - 1),
      resetAt: next.resetAt,
    };
  }

  if (existing.count >= dailyLimit) {
    return {
      allowed: false,
      remaining: 0,
      resetAt: existing.resetAt,
    };
  }

  existing.count += 1;
  store.set(ip, existing);
  return {
    allowed: true,
    remaining: Math.max(0, dailyLimit - existing.count),
    resetAt: existing.resetAt,
  };
}
