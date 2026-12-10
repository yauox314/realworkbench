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
      ? "Respond to the user in Korean (한국어) for explanations, while keeping ALL Gno code, comments, identifiers, test names, and file contents strictly in English."
      : "Respond to the user in clear, concise English.";

  const modeInstruction =
    params.mode === "plan"
      ? "CURRENT MODE: PLAN. Do NOT emit a final ```realmworkbench-files``` bundle unless the user explicitly switches to Build. Focus on architecture, state model, crossing security boundaries, Render() routes, and test plan. You may still call inspect_onyx_realm or load_gno_skill to verify facts."
      : "CURRENT MODE: BUILD. Design and generate complete Gno code + unit tests, load relevant skills with load_gno_skill, verify your generated package with verify_gno_package (auto-repairing any errors up to 3 times), and conclude with a ```realmworkbench-files``` JSON block containing the verified files.";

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
