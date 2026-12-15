export type QuotaTier = "guest" | "wallet" | "byok";

export interface TieredQuotaResult {
  allowed: boolean;
  reason?: "daily_limit" | "burst_cooldown";
  tier: QuotaTier;
  limit: number; // -1 means unlimited (BYOK)
  remaining: number; // -1 means unlimited (BYOK)
  retryAfterSeconds?: number;
  resetAt: number;
}

interface DailyEntry {
  count: number;
  resetAt: number;
  lastRequestAt: number;
}

interface MinuteEntry {
  count: number;
  resetAt: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const MAX_STORE_ENTRIES = 10_000;

const dailyStore = new Map<string, DailyEntry>();
const burstStore = new Map<string, number>();
const endpointMinuteStore = new Map<string, MinuteEntry>();

export function isValidGnoAddress(addr?: string | null): boolean {
  if (!addr) return false;
  return /^g1[a-z0-9]{38}$/.test(addr.trim());
}

function pruneIfNeeded<V>(map: Map<string, V>) {
  if (map.size >= MAX_STORE_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      map.delete(oldestKey);
    }
  }
}

export function checkTieredAgentQuota(params: {
  ip: string;
  walletAddress?: string;
  hasByok: boolean;
}): TieredQuotaResult {
  const now = Date.now();
  const guestLimit = Math.max(1, Number(process.env.DEMO_GUEST_DAILY_LIMIT || "5") || 5);
  const walletLimit = Math.max(1, Number(process.env.DEMO_WALLET_DAILY_LIMIT || "20") || 20);
  const burstSeconds = Math.max(
    1,
    Number(process.env.DEMO_BURST_COOLDOWN_SECONDS || "4") || 4
  );

  if (params.hasByok) {
    const burstKey = `byok:${params.ip}`;
    const last = burstStore.get(burstKey) || 0;
    const minIntervalMs = 1500;
    if (now - last < minIntervalMs) {
      return {
        allowed: false,
        reason: "burst_cooldown",
        tier: "byok",
        limit: -1,
        remaining: -1,
        retryAfterSeconds: Math.ceil((minIntervalMs - (now - last)) / 1000),
        resetAt: now + minIntervalMs,
      };
    }
    pruneIfNeeded(burstStore);
    burstStore.set(burstKey, now);
    return {
      allowed: true,
      tier: "byok",
      limit: -1,
      remaining: -1,
      resetAt: now + DAY_MS,
    };
  }

  const walletClean = isValidGnoAddress(params.walletAddress)
    ? params.walletAddress!.trim()
    : null;
  const tier: QuotaTier = walletClean ? "wallet" : "guest";
  const dailyLimit = tier === "wallet" ? walletLimit : guestLimit;
  const bucketKey = walletClean ? `wallet:${params.ip}:${walletClean}` : `guest:${params.ip}`;

  // Burst protection across the caller IP regardless of wallet toggling.
  const burstKey = `burst:${params.ip}`;
  const lastAt = burstStore.get(burstKey) || 0;
  const cooldownMs = burstSeconds * 1000;
  if (now - lastAt < cooldownMs) {
    const existing = dailyStore.get(bucketKey);
    const remaining = existing && now <= existing.resetAt
      ? Math.max(0, dailyLimit - existing.count)
      : dailyLimit;
    return {
      allowed: false,
      reason: "burst_cooldown",
      tier,
      limit: dailyLimit,
      remaining,
      retryAfterSeconds: Math.max(1, Math.ceil((cooldownMs - (now - lastAt)) / 1000)),
      resetAt: existing?.resetAt || now + DAY_MS,
    };
  }

  const existing = dailyStore.get(bucketKey);
  if (!existing || now > existing.resetAt) {
    const entry: DailyEntry = {
      count: 1,
      resetAt: now + DAY_MS,
      lastRequestAt: now,
    };
    pruneIfNeeded(dailyStore);
    pruneIfNeeded(burstStore);
    dailyStore.set(bucketKey, entry);
    burstStore.set(burstKey, now);
    return {
      allowed: true,
      tier,
      limit: dailyLimit,
      remaining: Math.max(0, dailyLimit - 1),
      resetAt: entry.resetAt,
    };
  }

  if (existing.count >= dailyLimit) {
    return {
      allowed: false,
      reason: "daily_limit",
      tier,
      limit: dailyLimit,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      resetAt: existing.resetAt,
    };
  }

  existing.count += 1;
  existing.lastRequestAt = now;
  dailyStore.set(bucketKey, existing);
  burstStore.set(burstKey, now);

  return {
    allowed: true,
    tier,
    limit: dailyLimit,
    remaining: Math.max(0, dailyLimit - existing.count),
    resetAt: existing.resetAt,
  };
}

export function checkEndpointRateLimit(
  bucket: string,
  ip: string,
  maxPerMinute: number
): { allowed: boolean; retryAfterSeconds?: number } {
  const now = Date.now();
  const key = `${bucket}:${ip}`;
  const existing = endpointMinuteStore.get(key);

  if (!existing || now > existing.resetAt) {
    pruneIfNeeded(endpointMinuteStore);
    endpointMinuteStore.set(key, { count: 1, resetAt: now + MINUTE_MS });
    return { allowed: true };
  }

  if (existing.count >= maxPerMinute) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  endpointMinuteStore.set(key, existing);
  return { allowed: true };
}
