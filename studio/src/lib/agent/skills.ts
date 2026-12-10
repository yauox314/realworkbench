import fs from "node:fs";
import path from "node:path";

export type SkillTopic =
  | "core-guardrails"
  | "interrealm-security"
  | "gnoweb-render-txlink"
  | "tokens-and-banker"
  | "golden-examples";

const SKILL_FILES: Record<SkillTopic, string> = {
  "core-guardrails": "00-core-guardrails.md",
  "interrealm-security": "01-interrealm-security.md",
  "gnoweb-render-txlink": "02-gnoweb-render-txlink.md",
  "tokens-and-banker": "03-tokens-and-banker.md",
  "golden-examples": "04-golden-examples.md",
};

function resolveSkillsDir(): string {
  const cwdSkills = path.join(process.cwd(), "skills");
  if (fs.existsSync(cwdSkills)) return cwdSkills;
  return path.join(process.cwd(), "studio", "skills");
}

export function loadGnoSkill(topic: SkillTopic): string {
  const file = SKILL_FILES[topic];
  if (!file) {
    return `Unknown skill topic "${topic}". Available topics: ${Object.keys(SKILL_FILES).join(", ")}.`;
  }
  const fullPath = path.join(resolveSkillsDir(), file);
  if (!fs.existsSync(fullPath)) {
    return `Skill file not found: ${file}`;
  }
  return fs.readFileSync(fullPath, "utf8");
}
