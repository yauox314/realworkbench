import type { Locale } from "../i18n/types";
import type { PackageFile } from "../gno/staticCheck";
import { loadGnoSkill } from "./skills";

export type AgentMode = "plan" | "build";

export function buildSystemPrompt(params: {
  mode: AgentMode;
  locale: Locale;
  modulePath: string;
  files: PackageFile[];
}): string {
  const coreGuardrails = loadGnoSkill("core-guardrails");
  const localeInstruction =
    params.locale === "ko"
      ? "Match the user's message language for conversational explanations (defaulting to Korean / 한국어), while keeping ALL generated Gno code, comments, identifiers, test names, and file contents strictly in English."
      : "Match the user's message language for conversational explanations (defaulting to clear, concise English), while keeping ALL generated Gno code, comments, identifiers, test names, and file contents strictly in English.";

  const modeInstruction =
    params.mode === "plan"
      ? "CURRENT MODE: PLAN. Do NOT emit a final ```realmworkbench-files``` bundle unless the user explicitly switches to Build. Focus on architecture, state model, crossing security boundaries, Render() routes, and test plan. Answer general questions directly without calling tools unless inspecting a live Onyx path."
      : "CURRENT MODE: BUILD. If the user is asking a general/informational question (such as what apps can be built or how Gno works), answer directly in 1 response WITHOUT calling tools or emitting a file bundle. When the user asks to build, create, or modify an app/realm, write clean Gno code + unit tests, call verify_gno_package (auto-repairing any errors), and conclude with a ```realmworkbench-files``` JSON block.";

  const fileList = params.files.map((f) => `- ${f.name} (${f.body.length} chars)`).join("\n");

  return [
    coreGuardrails,
    "",
    "---",
    localeInstruction,
    modeInstruction,
    "",
    `Active workspace module path: ${params.modulePath}`,
    "Current workspace files:",
    fileList || "(empty)",
  ].join("\n");
}
