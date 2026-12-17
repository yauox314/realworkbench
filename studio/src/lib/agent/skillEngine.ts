import fs from "node:fs";
import path from "node:path";
import type { AgentMode } from "./prompts";
import type { ChainProfile } from "./chainProfile";

export type SkillLayer = "always" | "auto" | "on-demand";
export type SkillSource = "local" | "remote";

export interface SkillDefinition {
  id: string;
  title: string;
  version: string;
  layer: SkillLayer;
  priority: number;
  chains: string[];
  summary: string;
  triggers: string[];
  body: string;
  source: SkillSource;
  fileName?: string;
}

export interface SkillSelectionResult {
  alwaysSkills: SkillDefinition[];
  autoSkills: SkillDefinition[];
  activeSkills: SkillDefinition[];
  catalogSkills: SkillDefinition[];
  catalogIndex: string;
}

export interface SkillRegistrySnapshot {
  skills: SkillDefinition[];
  remoteRegistryEnabled: boolean;
  remoteFetchedAt: number | null;
}

const DEFAULT_CACHE_TTL_MS = 600_000;
const REMOTE_TIMEOUT_MS = 4000;
const MAX_REMOTE_SKILLS = 30;
const MAX_SKILL_BODY_CHARS = 24_576;
const MAX_AUTO_SKILLS = 3;
const MAX_AUTO_SKILL_CHARS = 14_000;

interface RemoteCacheState {
  skills: SkillDefinition[];
  fetchedAt: number;
}

let remoteCache: RemoteCacheState | null = null;

export function resolveSkillsDir(): string {
  const cwdSkills = path.join(process.cwd(), "skills");
  if (fs.existsSync(cwdSkills)) return cwdSkills;
  return path.join(process.cwd(), "studio", "skills");
}

function splitCsv(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function normalizeLayer(raw?: string): SkillLayer {
  const val = (raw || "").trim().toLowerCase();
  if (val === "always" || val === "auto" || val === "on-demand") return val;
  return "auto";
}

function normalizePriority(raw?: unknown): number {
  const num = Number(raw);
  if (Number.isFinite(num) && num >= 1 && num <= 100) return Math.round(num);
  return 50;
}

/**
 * Parses YAML-style top frontmatter and markdown body from a skill file.
 */
export function parseSkillMarkdown(
  raw: string,
  fallbackId: string,
  source: SkillSource,
  fileName?: string
): SkillDefinition {
  const normalized = raw.replace(/\r\n/g, "\n");
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);

  const meta: Record<string, string> = {};
  let body = normalized.trim();

  if (match) {
    const headerLines = match[1].split("\n");
    for (const line of headerLines) {
      const idx = line.indexOf(":");
      if (idx <= 0) continue;
      const key = line.slice(0, idx).trim().toLowerCase();
      const val = line.slice(idx + 1).trim();
      if (key) meta[key] = val;
    }
    body = match[2].trim();
  }

  return {
    id: (meta.id || fallbackId).trim(),
    title: (meta.title || fallbackId).trim(),
    version: (meta.version || "1.0.0").trim(),
    layer: normalizeLayer(meta.layer),
    priority: normalizePriority(meta.priority),
    chains: meta.chains ? splitCsv(meta.chains) : ["all"],
    summary: (meta.summary || "Specialized Gno.land skill guide.").trim(),
    triggers: meta.triggers ? splitCsv(meta.triggers.toLowerCase()) : [],
    body: body.slice(0, MAX_SKILL_BODY_CHARS),
    source,
    fileName,
  };
}

/**
 * Synchronously reads and parses all markdown skill files inside studio/skills/.
 */
export function loadLocalSkills(): SkillDefinition[] {
  const dir = resolveSkillsDir();
  if (!fs.existsSync(dir)) return [];

  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".md") && f.toLowerCase() !== "readme.md")
    .sort();

  const parsed: SkillDefinition[] = [];
  for (const file of files) {
    try {
      const raw = fs.readFileSync(path.join(dir, file), "utf8");
      const fallbackId = file.replace(/^\d+-/, "").replace(/\.md$/, "");
      parsed.push(parseSkillMarkdown(raw, fallbackId, "local", file));
    } catch {
      // Skip unreadable file without crashing studio
    }
  }

  return parsed.sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
}

function isSafeHttpsUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    return u.protocol === "https:";
  } catch {
    return false;
  }
}

async function fetchTextSafe(url: string, timeoutMs: number): Promise<string | null> {
  if (!isSafeHttpsUrl(url)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "GET",
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface RemoteSkillEntry {
  id?: unknown;
  title?: unknown;
  version?: unknown;
  layer?: unknown;
  priority?: unknown;
  chains?: unknown;
  summary?: unknown;
  triggers?: unknown;
  content?: unknown;
  contentUrl?: unknown;
}

/**
 * Fetches optional hot-reloaded skills from SKILL_REGISTRY_URL (HTTPS JSON manifest).
 */
export async function loadRemoteSkills(forceRefresh = false): Promise<SkillDefinition[]> {
  const registryUrl = (process.env.SKILL_REGISTRY_URL || "").trim();
  if (!registryUrl || !isSafeHttpsUrl(registryUrl)) {
    return [];
  }

  const ttlMs = Number(process.env.SKILL_CACHE_TTL_MS) || DEFAULT_CACHE_TTL_MS;
  const now = Date.now();
  if (!forceRefresh && remoteCache && now - remoteCache.fetchedAt < ttlMs) {
    return remoteCache.skills;
  }

  try {
    const rawText = await fetchTextSafe(registryUrl, REMOTE_TIMEOUT_MS);
    if (!rawText) return remoteCache?.skills || [];

    const parsed = JSON.parse(rawText) as { skills?: unknown };
    if (!Array.isArray(parsed.skills)) return remoteCache?.skills || [];

    const loaded: SkillDefinition[] = [];
    for (const rawEntry of parsed.skills.slice(0, MAX_REMOTE_SKILLS)) {
      if (!rawEntry || typeof rawEntry !== "object") continue;
      const entry = rawEntry as RemoteSkillEntry;
      const id = typeof entry.id === "string" ? entry.id.trim() : "";
      if (!id) continue;

      let body = typeof entry.content === "string" ? entry.content.trim() : "";
      if (!body && typeof entry.contentUrl === "string" && isSafeHttpsUrl(entry.contentUrl)) {
        const fetched = await fetchTextSafe(entry.contentUrl, REMOTE_TIMEOUT_MS);
        if (fetched) body = fetched.trim();
      }
      if (!body) continue;

      const chains = Array.isArray(entry.chains)
        ? entry.chains.filter((c): c is string => typeof c === "string" && Boolean(c.trim()))
        : typeof entry.chains === "string"
        ? splitCsv(entry.chains)
        : ["all"];

      const triggers = Array.isArray(entry.triggers)
        ? entry.triggers.filter((t): t is string => typeof t === "string").map((t) => t.trim().toLowerCase()).filter(Boolean)
        : typeof entry.triggers === "string"
        ? splitCsv(entry.triggers.toLowerCase())
        : [];

      loaded.push({
        id,
        title: typeof entry.title === "string" && entry.title.trim() ? entry.title.trim() : id,
        version: typeof entry.version === "string" && entry.version.trim() ? entry.version.trim() : "1.0.0",
        layer: normalizeLayer(typeof entry.layer === "string" ? entry.layer : undefined),
        priority: normalizePriority(entry.priority),
        chains: chains.length > 0 ? chains : ["all"],
        summary:
          typeof entry.summary === "string" && entry.summary.trim()
            ? entry.summary.trim()
            : "Remote hot-reloaded Gno.land skill.",
        triggers,
        body: body.slice(0, MAX_SKILL_BODY_CHARS),
        source: "remote",
      });
    }

    remoteCache = { skills: loaded, fetchedAt: now };
    return loaded;
  } catch {
    return remoteCache?.skills || [];
  }
}

function isSkillCompatibleWithChain(skill: SkillDefinition, chainProfile?: ChainProfile): boolean {
  if (!chainProfile) return true;
  if (skill.chains.length === 0 || skill.chains.some((c) => c.toLowerCase() === "all")) {
    return true;
  }
  const chainId = chainProfile.chainId.toLowerCase();
  const gnoVer = chainProfile.gnoVersion.toLowerCase();
  return skill.chains.some((c) => {
    const tag = c.toLowerCase();
    if (tag === chainId) return true;
    const normalizedTag = tag.replace(/^gno[-_\s]*/, "");
    return Boolean(normalizedTag) && gnoVer.includes(normalizedTag);
  });
}

/**
 * Merges local skills with optional remote hot-reloaded skills (remote wins on matching ID),
 * filtered by chain compatibility when chainProfile is supplied.
 */
export async function getSkillCatalog(options?: {
  forceRefresh?: boolean;
  chainProfile?: ChainProfile;
}): Promise<SkillRegistrySnapshot> {
  const local = loadLocalSkills();
  const remoteRegistryEnabled = isSafeHttpsUrl((process.env.SKILL_REGISTRY_URL || "").trim());
  const remote = remoteRegistryEnabled ? await loadRemoteSkills(options?.forceRefresh) : [];

  const mergedMap = new Map<string, SkillDefinition>();
  for (const s of local) mergedMap.set(s.id, s);
  for (const s of remote) mergedMap.set(s.id, s);

  const merged = Array.from(mergedMap.values())
    .filter((s) => isSkillCompatibleWithChain(s, options?.chainProfile))
    .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));

  return {
    skills: merged,
    remoteRegistryEnabled,
    remoteFetchedAt: remoteCache?.fetchedAt ?? null,
  };
}

function matchesTrigger(textLower: string, trigger: string): boolean {
  if (!trigger) return false;
  // Use word boundaries for short ASCII tokens to avoid noisy substring hits
  if (/^[a-z0-9]{1,3}$/.test(trigger)) {
    const escaped = trigger.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`\\b${escaped}\\b`, "i").test(textLower);
  }
  return textLower.includes(trigger);
}

function scoreAutoSkill(
  skill: SkillDefinition,
  latestLower: string,
  historyLower: string,
  mode: AgentMode,
  hasExistingFiles: boolean
): number {
  let score = 0;
  for (const trig of skill.triggers) {
    if (matchesTrigger(latestLower, trig)) score += 3;
    else if (historyLower && matchesTrigger(historyLower, trig)) score += 1;
  }

  if (skill.id === "self-healing-debugger" && hasExistingFiles) {
    if (/(fix|error|fail|broken|debug|change|update|modify|add|bug|수정|오류)/i.test(latestLower)) {
      score += 4;
    }
  }

  if (skill.id === "gnoweb-render-txlink" && mode === "build" && !hasExistingFiles && latestLower.length > 18) {
    score += 2;
  }

  return score;
}

/**
 * Selects always-on skills, up to 3 high-relevance auto skills within budget,
 * and builds the compact Skill Catalog Index for on-demand tool loading.
 */
export async function selectSkillsForRequest(params: {
  prompt: string;
  recentUserMessages?: string[];
  mode: AgentMode;
  hasExistingFiles: boolean;
  chainProfile?: ChainProfile;
}): Promise<SkillSelectionResult> {
  const { skills } = await getSkillCatalog({ chainProfile: params.chainProfile });

  const alwaysSkills = skills.filter((s) => s.layer === "always");
  const candidateAuto = skills.filter((s) => s.layer === "auto");

  const latestLower = (params.prompt || "").toLowerCase();
  const historyLower = (params.recentUserMessages || []).join("\n").toLowerCase();

  const scored = candidateAuto
    .map((skill) => ({
      skill,
      score: scoreAutoSkill(skill, latestLower, historyLower, params.mode, params.hasExistingFiles),
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || b.skill.priority - a.skill.priority);

  const autoSkills: SkillDefinition[] = [];
  let charBudget = MAX_AUTO_SKILL_CHARS;

  for (const { skill } of scored) {
    if (autoSkills.length >= MAX_AUTO_SKILLS) break;
    if (skill.body.length > charBudget && autoSkills.length > 0) continue;
    autoSkills.push(skill);
    charBudget -= skill.body.length;
  }

  const activeIds = new Set([...alwaysSkills, ...autoSkills].map((s) => s.id));
  const catalogSkills = skills.filter((s) => !activeIds.has(s.id));

  const catalogLines =
    catalogSkills.length > 0
      ? catalogSkills.map(
          (s) => `- \`${s.id}\` (${s.title} · v${s.version} · ${s.source}): ${s.summary}`
        )
      : ["- (All available skills are already active in your context.)"];

  return {
    alwaysSkills,
    autoSkills,
    activeSkills: [...alwaysSkills, ...autoSkills],
    catalogSkills,
    catalogIndex: catalogLines.join("\n"),
  };
}

/**
 * Looks up any skill from the merged local + remote catalog by ID.
 */
export async function getSkillById(
  topic: string,
  chainProfile?: ChainProfile
): Promise<{ found: boolean; topic: string; content: string; version?: string; source?: SkillSource }> {
  const cleanId = topic.trim();
  const { skills } = await getSkillCatalog({ chainProfile });
  const hit = skills.find((s) => s.id === cleanId);
  if (!hit) {
    const ids = skills.map((s) => s.id).join(", ");
    return {
      found: false,
      topic: cleanId,
      content: `Unknown skill ID "${cleanId}". Available skill IDs: ${ids}.`,
    };
  }
  return {
    found: true,
    topic: hit.id,
    version: hit.version,
    source: hit.source,
    content: hit.body,
  };
}
