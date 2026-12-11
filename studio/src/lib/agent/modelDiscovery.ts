import crypto from "node:crypto";

export type AIProvider = "google" | "anthropic" | "openai";

export interface DiscoveredModel {
  id: string;
  label: string;
  recommended?: boolean;
}

export interface DiscoveryResult {
  provider: AIProvider;
  source: "live" | "fallback";
  models: DiscoveredModel[];
}

const DISCOVERY_TTL_MS = 20 * 60 * 1000;
const COOLDOWN_429_MS = 10 * 60 * 1000;
const COOLDOWN_404_MS = 60 * 60 * 1000;

const discoveryCache = new Map<string, { expiresAt: number; result: DiscoveryResult }>();
const unhealthyModels = new Map<string, number>();

const FALLBACK_MODELS: Record<AIProvider, DiscoveredModel[]> = {
  google: [
    { id: "gemini-flash-lite-latest", label: "gemini-flash-lite-latest (Floating Alias)", recommended: true },
    { id: "gemini-3.5-flash-lite", label: "gemini-3.5-flash-lite" },
    { id: "gemini-flash-latest", label: "gemini-flash-latest (Floating Alias)" },
    { id: "gemini-3.5-flash", label: "gemini-3.5-flash" },
    { id: "gemini-pro-latest", label: "gemini-pro-latest (Floating Alias)" },
  ],
  anthropic: [
    { id: "claude-sonnet-4-20250514", label: "claude-sonnet-4-20250514", recommended: true },
    { id: "claude-3-7-sonnet-latest", label: "claude-3-7-sonnet-latest" },
    { id: "claude-3-5-haiku-latest", label: "claude-3-5-haiku-latest" },
  ],
  openai: [
    { id: "gpt-4.1-mini", label: "gpt-4.1-mini", recommended: true },
    { id: "gpt-4.1", label: "gpt-4.1" },
    { id: "o4-mini", label: "o4-mini" },
  ],
};

function makeCacheKey(provider: AIProvider, apiKey: string): string {
  const hash = crypto.createHash("sha256").update(apiKey).digest("hex").slice(0, 12);
  return `${provider}:${hash}`;
}

export function markModelUnhealthy(provider: AIProvider, modelId: string, statusCode: number): void {
  const ttl = statusCode === 404 ? COOLDOWN_404_MS : COOLDOWN_429_MS;
  unhealthyModels.set(`${provider}:${modelId}`, Date.now() + ttl);
}

export function isModelTemporarilyBlocked(provider: AIProvider, modelId: string): boolean {
  const key = `${provider}:${modelId}`;
  const until = unhealthyModels.get(key);
  if (!until) return false;
  if (Date.now() > until) {
    unhealthyModels.delete(key);
    return false;
  }
  return true;
}

function googlePriorityScore(id: string): number {
  const lower = id.toLowerCase();
  if (lower === "gemini-flash-lite-latest") return 1000;
  if (lower === "gemini-flash-latest") return 920;
  if (lower === "gemini-pro-latest") return 700;

  // Legacy generations deprioritized behind modern floating aliases & 3.x models.
  if (/gemini-(1\.0|1\.5|2\.0|2\.5)/.test(lower)) {
    return 100;
  }

  const verMatch = lower.match(/gemini-(\d+)(?:\.(\d+))?/);
  const major = verMatch ? Number(verMatch[1]) : 0;
  const minor = verMatch && verMatch[2] ? Number(verMatch[2]) : 0;
  let score = 400 + major * 50 + minor * 5;

  if (lower.includes("flash-lite")) score += 45;
  else if (lower.includes("flash")) score += 30;
  else if (lower.includes("pro")) score += 10;

  if (lower.includes("preview")) score -= 8;
  return score;
}

async function fetchLiveGoogleModels(apiKey: string): Promise<DiscoveredModel[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models", {
      headers: { "x-goog-api-key": apiKey },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) return [];

    const json = (await res.json()) as {
      models?: { name?: string; displayName?: string; supportedGenerationMethods?: string[] }[];
    };
    const raw = Array.isArray(json.models) ? json.models : [];

    const excluded = /(tts|image|embedding|aqa|nano-banana|omni|learnlm|vision|robotics)/i;
    const filtered = raw
      .filter((m) => {
        const id = (m.name || "").replace(/^models\//, "");
        const methods = m.supportedGenerationMethods || [];
        return (
          id.startsWith("gemini") &&
          !excluded.test(id) &&
          methods.includes("generateContent")
        );
      })
      .map((m) => {
        const id = (m.name || "").replace(/^models\//, "");
        return {
          id,
          label: id,
          score: googlePriorityScore(id),
        };
      })
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));

    return filtered.slice(0, 20).map((m, idx) => ({
      id: m.id,
      label: m.id,
      recommended: idx === 0,
    }));
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function fetchLiveAnthropicModels(apiKey: string): Promise<DiscoveredModel[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch("https://api.anthropic.com/v1/models", {
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) return [];

    const json = (await res.json()) as {
      data?: { id?: string; display_name?: string; created_at?: string }[];
    };
    const raw = Array.isArray(json.data) ? json.data : [];

    const models = raw
      .filter((m) => typeof m.id === "string" && m.id.startsWith("claude-"))
      .sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""))
      .slice(0, 20)
      .map((m, idx) => ({
        id: m.id as string,
        label: m.id as string,
        recommended: idx === 0,
      }));

    return models;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function fetchLiveOpenAIModels(apiKey: string): Promise<DiscoveredModel[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch("https://api.openai.com/v1/models", {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) return [];

    const json = (await res.json()) as {
      data?: { id?: string; created?: number }[];
    };
    const raw = Array.isArray(json.data) ? json.data : [];

    const included = /^(gpt-|o[134]|codex)/i;
    const excluded = /(audio|realtime|tts|whisper|image|dall-e|embedding|moderation|instruct|transcribe|search)/i;

    const models = raw
      .filter((m) => {
        const id = m.id || "";
        return included.test(id) && !excluded.test(id);
      })
      .sort((a, b) => (b.created || 0) - (a.created || 0))
      .slice(0, 24)
      .map((m, idx) => ({
        id: m.id as string,
        label: m.id as string,
        recommended: idx === 0,
      }));

    return models;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function discoverModels(
  provider: AIProvider,
  apiKey?: string,
  forceRefresh = false
): Promise<DiscoveryResult> {
  const cleanKey = (apiKey || "").trim();
  if (!cleanKey) {
    return {
      provider,
      source: "fallback",
      models: FALLBACK_MODELS[provider],
    };
  }

  const cacheKey = makeCacheKey(provider, cleanKey);
  if (!forceRefresh) {
    const hit = discoveryCache.get(cacheKey);
    if (hit && Date.now() < hit.expiresAt) {
      return hit.result;
    }
  }

  let liveModels: DiscoveredModel[] = [];
  if (provider === "google") {
    liveModels = await fetchLiveGoogleModels(cleanKey);
  } else if (provider === "anthropic") {
    liveModels = await fetchLiveAnthropicModels(cleanKey);
  } else if (provider === "openai") {
    liveModels = await fetchLiveOpenAIModels(cleanKey);
  }

  const result: DiscoveryResult =
    liveModels.length > 0
      ? { provider, source: "live", models: liveModels }
      : { provider, source: "fallback", models: FALLBACK_MODELS[provider] };

  if (liveModels.length > 0) {
    discoveryCache.set(cacheKey, {
      expiresAt: Date.now() + DISCOVERY_TTL_MS,
      result,
    });
  }

  return result;
}

function isLegacyGeminiId(modelId: string): boolean {
  return /^gemini-(1\.0|1\.5|2\.0|2\.5)/i.test(modelId);
}

/**
 * Resolves an ordered candidate list of model IDs for the given provider.
 * Healthy discovered models are placed first, with unhealthy/cooled-down models
 * kept only as last-resort backups.
 */
export async function resolveModelCandidates(
  provider: AIProvider,
  requestedModel: string | undefined,
  apiKey?: string
): Promise<string[]> {
  const discovery = await discoverModels(provider, apiKey, false);
  const discoveredIds = discovery.models.map((m) => m.id);
  const fallbackIds = FALLBACK_MODELS[provider].map((m) => m.id);

  const pool = Array.from(new Set([...discoveredIds, ...fallbackIds]));
  const healthyPool = pool.filter((id) => !isModelTemporarilyBlocked(provider, id));
  const orderedPool = healthyPool.length > 0 ? healthyPool : pool;

  const cleanRequested = (requestedModel || "").trim();
  const treatAsAuto =
    !cleanRequested ||
    cleanRequested.toLowerCase() === "auto" ||
    (provider === "google" && isLegacyGeminiId(cleanRequested));

  if (treatAsAuto) {
    return orderedPool.slice(0, 5);
  }

  const others = orderedPool.filter((id) => id !== cleanRequested);
  return [cleanRequested, ...others].slice(0, 5);
}
