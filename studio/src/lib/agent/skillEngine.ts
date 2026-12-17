import fs from "node:fs";
import path from "node:path";
import type { AgentMode } from "./prompts";
import type { ChainProfile } from "./chainProfile";
import type { UserExpertiseProfile } from "./userProfile";

export type SkillLayer = "always" | "auto" | "on-demand";
export type SkillSource = "local" | "remote";
export type SkillAxis = "domain" | "primitive" | "security" | "lifecycle" | "reference";

export interface SkillDefinition {
  id: string;
  title: string;
  version: string;
  layer: SkillLayer;
  priority: number;
  chains: string[];
  axis: SkillAxis;
  tags: string[];
  requires: string[];
  excludes: string[];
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

export interface SkillBundleResult {
  requested: { tags: string[]; skillIds: string[] };
  resolvedIds: string[];
  totalChars: number;
  bundleMarkdown: string;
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
const MAX_AUTO_SKILLS = 5;
const MAX_AUTO_SKILL_CHARS = 18_000;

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

function toStringArray(raw: unknown, lower = false): string[] {
  let items: string[] = [];
  if (Array.isArray(raw)) {
    items = raw.filter((v): v is string => typeof v === "string").map((v) => v.trim());
  } else if (typeof raw === "string") {
    items = splitCsv(raw);
  }
  const clean = items.filter(Boolean);
  return lower ? clean.map((s) => s.toLowerCase()) : clean;
}

function normalizeLayer(raw?: string): SkillLayer {
  const val = (raw || "").trim().toLowerCase();
  if (val === "always" || val === "auto" || val === "on-demand") return val;
  return "auto";
}

function normalizeAxis(raw?: string): SkillAxis {
  const val = (raw || "").trim().toLowerCase();
  if (
    val === "domain" ||
    val === "primitive" ||
    val === "security" ||
    val === "lifecycle" ||
    val === "reference"
  ) {
    return val;
  }
  return "domain";
}

function normalizePriority(raw?: unknown): number {
  const num = Number(raw);
  if (Number.isFinite(num) && num >= 1 && num <= 100) return Math.round(num);
  return 50;
}

/**
 * Parses YAML-style top frontmatter (including taxonomy & dependency graph fields)
 * and markdown body from a skill file.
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
    axis: normalizeAxis(meta.axis),
    tags: meta.tags ? splitCsv(meta.tags.toLowerCase()) : [],
    requires: meta.requires ? splitCsv(meta.requires) : [],
    excludes: meta.excludes ? splitCsv(meta.excludes) : [],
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
  axis?: unknown;
  tags?: unknown;
  requires?: unknown;
  excludes?: unknown;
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

      const chains = toStringArray(entry.chains);
      loaded.push({
        id,
        title: typeof entry.title === "string" && entry.title.trim() ? entry.title.trim() : id,
        version: typeof entry.version === "string" && entry.version.trim() ? entry.version.trim() : "1.0.0",
        layer: normalizeLayer(typeof entry.layer === "string" ? entry.layer : undefined),
        priority: normalizePriority(entry.priority),
        chains: chains.length > 0 ? chains : ["all"],
        axis: normalizeAxis(typeof entry.axis === "string" ? entry.axis : undefined),
        tags: toStringArray(entry.tags, true),
        requires: toStringArray(entry.requires),
        excludes: toStringArray(entry.excludes),
        summary:
          typeof entry.summary === "string" && entry.summary.trim()
            ? entry.summary.trim()
            : "Remote hot-reloaded Gno.land skill.",
        triggers: toStringArray(entry.triggers, true),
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

function matchesKeyword(textLower: string, kw: string): boolean {
  if (!kw) return false;
  if (/^[a-z0-9]{1,3}$/.test(kw)) {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`\\b${escaped}\\b`, "i").test(textLower);
  }
  return textLower.includes(kw);
}

function scoreAutoSkill(
  skill: SkillDefinition,
  latestLower: string,
  historyLower: string,
  mode: AgentMode,
  hasExistingFiles: boolean,
  userExpertise?: UserExpertiseProfile
): number {
  let score = 0;
  const matchedTags = new Set<string>();

  for (const tag of skill.tags) {
    if (matchesKeyword(latestLower, tag)) {
      score += 4;
      matchedTags.add(tag);
    } else if (historyLower && matchesKeyword(historyLower, tag)) {
      score += 1.5;
      matchedTags.add(tag);
    }
  }

  for (const trig of skill.triggers) {
    if (matchedTags.has(trig)) continue;
    if (matchesKeyword(latestLower, trig)) score += 3;
    else if (historyLower && matchesKeyword(historyLower, trig)) score += 1;
  }

  if (skill.id === "self-healing-debugger" && hasExistingFiles) {
    if (/(fix|error|fail|broken|debug|change|update|modify|add|bug|수정|오류)/i.test(latestLower)) {
      score += 4;
    }
  }

  if (skill.id === "gnoweb-render-txlink" && mode === "build" && !hasExistingFiles && latestLower.length > 18) {
    score += 2;
  }

  if (skill.id === "senior-protocol-architect" && userExpertise?.level === "lead") {
    score += 3;
  }

  return score;
}

/**
 * Resolves a dependency-aware bundle from ordered seed skills while respecting
 * excludes, cycle detection, and character/count caps.
 */
function resolveDependencyBundle(params: {
  seeds: SkillDefinition[];
  allSkills: SkillDefinition[];
  skipIds?: Set<string>;
  maxSkills: number;
  maxChars: number;
}): SkillDefinition[] {
  const byId = new Map(params.allSkills.map((s) => [s.id, s]));
  const selected: SkillDefinition[] = [];
  const selectedIds = new Set<string>();
  const excludedIds = new Set<string>();
  let remainingChars = params.maxChars;

  const canAdd = (skill: SkillDefinition): boolean => {
    if (params.skipIds?.has(skill.id)) return false;
    if (selectedIds.has(skill.id) || excludedIds.has(skill.id)) return false;
    if (selected.length >= params.maxSkills) return false;
    if (skill.body.length > remainingChars && selected.length > 0) return false;
    if (skill.excludes.some((exId) => selectedIds.has(exId))) return false;
    return true;
  };

  const addWithRequires = (root: SkillDefinition, visiting: Set<string>) => {
    if (!canAdd(root) || visiting.has(root.id)) return;
    visiting.add(root.id);

    // Add primary skill first so exclusions take precedence cleanly
    selected.push(root);
    selectedIds.add(root.id);
    remainingChars -= root.body.length;
    for (const ex of root.excludes) excludedIds.add(ex);

    // Pull transitive requirements declared by this skill
    for (const reqId of root.requires) {
      const dep = byId.get(reqId);
      if (dep) addWithRequires(dep, visiting);
    }
  };

  for (const seed of params.seeds) {
    if (selected.length >= params.maxSkills) break;
    addWithRequires(seed, new Set<string>());
  }

  return selected;
}

function buildCompactCatalogIndex(catalogSkills: SkillDefinition[]): string {
  if (catalogSkills.length === 0) {
    return "- (All available skills are already active in your context.)";
  }

  const axisOrder: SkillAxis[] = ["domain", "primitive", "security", "lifecycle", "reference"];
  const sections: string[] = [];

  for (const axis of axisOrder) {
    const group = catalogSkills.filter((s) => s.axis === axis);
    if (group.length === 0) continue;
    sections.push(`### ${axis.toUpperCase()}`);
    for (const s of group) {
      const tagStr = s.tags.length > 0 ? ` · tags: [${s.tags.join(", ")}]` : "";
      sections.push(`- \`${s.id}\` (${s.title}${tagStr}): ${s.summary}`);
    }
  }

  return sections.join("\n");
}

/**
 * Selects always-on skills, top matched auto domain/lifecycle skills plus their
 * transitive dependency requirements, and returns a compact Tier-1 Discovery Index.
 */
export async function selectSkillsForRequest(params: {
  prompt: string;
  recentUserMessages?: string[];
  mode: AgentMode;
  hasExistingFiles: boolean;
  chainProfile?: ChainProfile;
  userExpertise?: UserExpertiseProfile;
}): Promise<SkillSelectionResult> {
  const { skills } = await getSkillCatalog({ chainProfile: params.chainProfile });

  const alwaysSkills = skills.filter((s) => s.layer === "always");
  const skipIds = new Set(alwaysSkills.map((s) => s.id));
  if (!params.userExpertise || params.userExpertise.level === "non-tech" || params.userExpertise.level === "junior") {
    skipIds.add("senior-protocol-architect");
  }
  const candidateAuto = skills.filter((s) => s.layer === "auto");

  const latestLower = (params.prompt || "").toLowerCase();
  const historyLower = (params.recentUserMessages || []).join("\n").toLowerCase();

  const scored = candidateAuto
    .map((skill) => ({
      skill,
      score: scoreAutoSkill(
        skill,
        latestLower,
        historyLower,
        params.mode,
        params.hasExistingFiles,
        params.userExpertise
      ),
    }))
    .filter((entry) => entry.score > 0 && !skipIds.has(entry.skill.id))
    .sort((a, b) => {
      // Prioritize matched domain skills ahead of lifecycle skills so domain security/math deps never get crowded out
      const aDomain = a.skill.axis === "domain" && a.score >= 3 ? 1 : 0;
      const bDomain = b.skill.axis === "domain" && b.score >= 3 ? 1 : 0;
      if (bDomain !== aDomain) return bDomain - aDomain;
      if (b.score !== a.score) return b.score - a.score;
      return b.skill.priority - a.skill.priority;
    });

  const autoSkills = resolveDependencyBundle({
    seeds: scored.map((entry) => entry.skill),
    allSkills: skills,
    skipIds,
    maxSkills: MAX_AUTO_SKILLS,
    maxChars: MAX_AUTO_SKILL_CHARS,
  });

  const activeIds = new Set([...alwaysSkills, ...autoSkills].map((s) => s.id));
  const catalogSkills = skills.filter((s) => !activeIds.has(s.id));

  return {
    alwaysSkills,
    autoSkills,
    activeSkills: [...alwaysSkills, ...autoSkills],
    catalogSkills,
    catalogIndex: buildCompactCatalogIndex(catalogSkills),
  };
}

/**
 * Loads a coordinated bundle of skills by tags and/or skill IDs in a single call,
 * automatically pulling transitive `requires` and honoring `excludes`.
 */
export async function getSkillBundleByTagsOrIds(params: {
  tags?: string[];
  skillIds?: string[];
  chainProfile?: ChainProfile;
}): Promise<SkillBundleResult> {
  const { skills } = await getSkillCatalog({ chainProfile: params.chainProfile });
  const reqTags = (params.tags || []).map((t) => t.trim().toLowerCase()).filter(Boolean);
  const reqIds = (params.skillIds || []).map((id) => id.trim()).filter(Boolean);

  const scoredSeeds = skills
    .map((skill) => {
      let matchScore = 0;
      if (reqIds.includes(skill.id)) matchScore += 10;
      for (const rt of reqTags) {
        if (skill.id.toLowerCase() === rt) matchScore += 8;
        if (skill.tags.includes(rt)) matchScore += 5;
        else if (skill.triggers.includes(rt)) matchScore += 2;
      }
      return { skill, matchScore };
    })
    .filter((entry) => entry.matchScore > 0)
    .sort((a, b) => b.matchScore - a.matchScore || b.skill.priority - a.skill.priority);

  const resolved = resolveDependencyBundle({
    seeds: scoredSeeds.map((e) => e.skill),
    allSkills: skills,
    maxSkills: 5,
    maxChars: 22_000,
  });

  if (resolved.length === 0) {
    const available = skills.map((s) => `${s.id} [${s.tags.join(",")}]`).join("; ");
    return {
      requested: { tags: reqTags, skillIds: reqIds },
      resolvedIds: [],
      totalChars: 0,
      bundleMarkdown: `No matching skills found. Available catalog: ${available}`,
    };
  }

  const bundleMarkdown = resolved
    .map((s) => `## [Skill: ${s.id} · v${s.version} (${s.axis})]\n${s.body}`)
    .join("\n\n---\n\n");

  return {
    requested: { tags: reqTags, skillIds: reqIds },
    resolvedIds: resolved.map((s) => s.id),
    totalChars: bundleMarkdown.length,
    bundleMarkdown,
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
