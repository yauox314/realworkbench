import { loadLocalSkills } from "./skillEngine";

export {
  getSkillCatalog,
  selectSkillsForRequest,
  getSkillBundleByTagsOrIds,
  getSkillById,
  loadLocalSkills,
  loadRemoteSkills,
  parseSkillMarkdown,
  type SkillLayer,
  type SkillSource,
  type SkillAxis,
  type SkillDefinition,
  type SkillSelectionResult,
  type SkillBundleResult,
  type SkillRegistrySnapshot,
} from "./skillEngine";

export {
  inferUserExpertise,
  formatUserExpertiseContext,
  type UserExpertiseLevel,
  type UserExpertiseProfile,
} from "./userProfile";

export type SkillTopic = string;

/**
 * Synchronous helper for loading a local skill by ID (used as fallback when
 * building prompts without async catalog resolution).
 */
export function loadGnoSkill(topic: SkillTopic): string {
  const clean = topic.trim();
  const skills = loadLocalSkills();
  const match = skills.find((s) => s.id === clean);
  if (!match) {
    return `Unknown skill topic "${clean}". Available local topics: ${skills.map((s) => s.id).join(", ")}.`;
  }
  return match.body;
}
