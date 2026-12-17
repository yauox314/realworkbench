const RUNNER_URL = (process.env.GNO_RUNNER_URL || "http://localhost:8080").replace(/\/$/, "");
const ONYX_RPC = (
  process.env.NEXT_PUBLIC_ONYX_RPC || "https://rpc.onyx.testnets.gno.land:443"
).replace(/\/$/, "");
const DEFAULT_CHAIN_ID = (process.env.NEXT_PUBLIC_ONYX_CHAIN_ID || "onyx-1").trim();

const CHAIN_PROFILE_TTL_MS = 5 * 60 * 1000;
const PROBE_TIMEOUT_MS = 2500;

export interface ChainProfile {
  chainId: string;
  gnoVersion: string;
  blockHeight: number | null;
  rpcUrl: string;
  runnerOnline: boolean;
  probedAt: number;
  source: "live" | "fallback";
}

let cachedProfile: ChainProfile | null = null;

async function fetchJsonWithTimeout(url: string, timeoutMs: number): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "GET",
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Probes the configured Gno RPC node and Go runner health endpoint to detect
 * the live chain ID, block height, and Gno binary version, caching for 5 minutes.
 */
export async function getLiveChainProfile(forceRefresh = false): Promise<ChainProfile> {
  const now = Date.now();
  if (!forceRefresh && cachedProfile && now - cachedProfile.probedAt < CHAIN_PROFILE_TTL_MS) {
    return cachedProfile;
  }

  const [runnerHealth, rpcStatus] = await Promise.all([
    fetchJsonWithTimeout(`${RUNNER_URL}/health`, PROBE_TIMEOUT_MS),
    fetchJsonWithTimeout(`${ONYX_RPC}/status`, PROBE_TIMEOUT_MS),
  ]);

  let chainId = DEFAULT_CHAIN_ID;
  let blockHeight: number | null = null;
  let gnoVersion = "gno 0.9";
  let runnerOnline = false;
  let gotLiveSignal = false;

  if (runnerHealth && typeof runnerHealth === "object") {
    const rh = runnerHealth as { status?: unknown; gnoAvailable?: unknown; gnoVersion?: unknown };
    if (rh.status === "ok" && rh.gnoAvailable === true) {
      runnerOnline = true;
      gotLiveSignal = true;
    }
    if (typeof rh.gnoVersion === "string" && rh.gnoVersion.trim()) {
      gnoVersion = rh.gnoVersion.trim();
      gotLiveSignal = true;
    }
  }

  if (rpcStatus && typeof rpcStatus === "object") {
    const rs = rpcStatus as {
      result?: {
        node_info?: { network?: unknown };
        sync_info?: { latest_block_height?: unknown };
      };
    };
    const network = rs.result?.node_info?.network;
    if (typeof network === "string" && network.trim()) {
      chainId = network.trim();
      gotLiveSignal = true;
    }
    const rawHeight = rs.result?.sync_info?.latest_block_height;
    if (typeof rawHeight === "string" || typeof rawHeight === "number") {
      const parsed = Number(rawHeight);
      if (Number.isFinite(parsed) && parsed >= 0) {
        blockHeight = parsed;
        gotLiveSignal = true;
      }
    }
  }

  cachedProfile = {
    chainId,
    gnoVersion,
    blockHeight,
    rpcUrl: ONYX_RPC,
    runnerOnline,
    probedAt: now,
    source: gotLiveSignal ? "live" : "fallback",
  };
  return cachedProfile;
}

/**
 * Formats live chain metadata into a concise prompt block for the AI Architect.
 */
export function formatChainProfileContext(profile: ChainProfile): string {
  const heightLabel = profile.blockHeight !== null ? `#${profile.blockHeight}` : "unknown";
  const runnerLabel = profile.runnerOnline ? "online (real gno test active)" : "offline (static-fallback)";
  return [
    "Live Chain & Runner Context:",
    `- Target Chain: ${profile.chainId} (${profile.source}) · RPC: ${profile.rpcUrl}`,
    `- Latest Block Height: ${heightLabel} · Runner Gno Version: ${profile.gnoVersion}`,
    `- Verification Runner: ${runnerLabel}`,
  ].join("\n");
}
