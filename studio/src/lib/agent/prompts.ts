import type { Locale } from "../i18n/types";
import type { PackageFile } from "../gno/staticCheck";
import { formatChainProfileContext, type ChainProfile } from "./chainProfile";
import type { SkillDefinition } from "./skillEngine";
import { loadGnoSkill } from "./skills";
import { formatUserExpertiseContext, type UserExpertiseProfile } from "./userProfile";

export type AgentMode = "plan" | "build";

const MAX_WORKSPACE_CONTEXT_CHARS = 16000;

function formatWorkspaceFiles(files: PackageFile[]): string {
  if (files.length === 0) {
    return "Current workspace files: (empty — brand-new workspace; create gnomod.toml, the main .gno file with Render(path string) string, and a comprehensive _test.gno file from scratch)";
  }

  let remaining = MAX_WORKSPACE_CONTEXT_CHARS;
  const sections: string[] = ["Current workspace files:"];

  for (const file of files) {
    if (remaining <= 0) {
      sections.push(`### ${file.name}\n// ... (truncated)`);
      continue;
    }

    const body =
      file.body.length > remaining
        ? `${file.body.slice(0, remaining)}\n// ... (truncated)`
        : file.body;
    remaining -= Math.min(file.body.length, remaining);

    sections.push(`### ${file.name}\n\`\`\`\n${body}\n\`\`\``);
  }

  return sections.join("\n\n");
}

function formatSkillSections(title: string, skills: SkillDefinition[]): string {
  if (skills.length === 0) return "";
  const blocks = skills.map(
    (s) => `## [Skill: ${s.id} · v${s.version} (${s.source})]\n${s.body}`
  );
  return [`# ${title}`, "", ...blocks].join("\n\n");
}

export function buildSystemPrompt(params: {
  mode: AgentMode;
  locale: Locale;
  modulePath: string;
  files: PackageFile[];
  alwaysSkills?: SkillDefinition[];
  autoSkills?: SkillDefinition[];
  catalogIndex?: string;
  chainProfile?: ChainProfile;
  userExpertise?: UserExpertiseProfile;
}): string {
  const baseBody =
    params.alwaysSkills && params.alwaysSkills.length > 0
      ? params.alwaysSkills.map((s) => s.body).join("\n\n---\n\n")
      : [loadGnoSkill("core-guardrails"), loadGnoSkill("product-architect")]
          .filter(Boolean)
          .join("\n\n---\n\n");

  const chainContext = params.chainProfile
    ? formatChainProfileContext(params.chainProfile)
    : "";

  const expertiseContext = params.userExpertise
    ? formatUserExpertiseContext(params.userExpertise)
    : "";

  const autoSection = params.autoSkills?.length
    ? formatSkillSections(
        "Auto-Activated Domain Skills (Already Loaded — Apply Directly)",
        params.autoSkills
      )
    : "";

  const catalogSection = params.catalogIndex
    ? [
        "## Dynamic Skill Catalog Index (Tier 1 — Load via `load_skill_bundle` or `load_gno_skill`)",
        "If the user's request involves a domain not yet loaded above (especially for indirect phrasing or non-English prompts), call `load_skill_bundle(tags: [...])` once to load the domain + required security/math rules together:",
        params.catalogIndex,
      ].join("\n")
    : "";

  const localeInstruction =
    params.locale === "ko"
      ? "Match the user's message language for conversational explanations (defaulting to Korean / 한국어), while keeping ALL generated Gno code, comments, identifiers, test names, and file contents strictly in English."
      : "Match the user's message language for conversational explanations (defaulting to clear, concise English), while keeping ALL generated Gno code, comments, identifiers, test names, and file contents strictly in English.";

  const modeInstruction =
    params.mode === "plan"
      ? "CURRENT MODE: PLAN. Do NOT emit a final ```realmworkbench-files``` bundle unless the user explicitly switches to Build. Focus on product flow, architecture, state model, crossing security boundaries, Render() routes, and test plan. Answer general questions directly without calling tools unless inspecting a live Onyx path."
      : "CURRENT MODE: BUILD. If the user is asking a general/informational question (such as what apps can be built or how Gno works), answer directly in 1 response WITHOUT calling tools or emitting a file bundle. When the user asks to build, create, or modify an app/realm, write clean Gno code + unit tests, call verify_gno_package (auto-repairing any errors), and conclude with a ```realmworkbench-files``` JSON block.";

  return [
    baseBody,
    chainContext,
    expertiseContext,
    autoSection,
    catalogSection,
    "---",
    localeInstruction,
    modeInstruction,
    "",
    `Active workspace module path: ${params.modulePath}`,
    formatWorkspaceFiles(params.files),
  ]
    .filter(Boolean)
    .join("\n\n");
}
