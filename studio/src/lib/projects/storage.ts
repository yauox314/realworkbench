import type { PackageFile } from "@/lib/gno/staticCheck";
import { STARTER_TEMPLATES, type StarterTemplate } from "@/lib/gno/templates";

export interface WorkspaceSnapshot {
  modulePath: string;
  files: PackageFile[];
}

export interface StoredMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  snapshotBefore?: WorkspaceSnapshot;
}

export interface WorkspaceProject {
  id: string;
  title: string;
  modulePath: string;
  files: PackageFile[];
  messages: StoredMessage[];
  updatedAt: number;
  deployedPath?: string;
  deployedTxHash?: string;
}

const STORAGE_KEY = "realmworkbench_projects_v1";
const MAX_PROJECTS = 25;

export function createProjectId(): string {
  return `proj-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function deriveProjectTitle(rawPrompt: string): string {
  const clean = rawPrompt.trim().replace(/\s+/g, " ");
  if (!clean) return "Untitled Realm";
  return clean.length > 42 ? `${clean.slice(0, 42)}...` : clean;
}

export function createProjectFromTemplate(
  template: StarterTemplate = STARTER_TEMPLATES[0],
  customTitle?: string
): WorkspaceProject {
  return {
    id: createProjectId(),
    title: customTitle || template.title,
    modulePath: template.modulePath,
    files: template.files.map((f) => ({ ...f })),
    messages: [],
    updatedAt: Date.now(),
  };
}

export function loadProjects(): WorkspaceProject[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (p): p is WorkspaceProject =>
          Boolean(p) &&
          typeof p.id === "string" &&
          typeof p.title === "string" &&
          typeof p.modulePath === "string" &&
          Array.isArray(p.files) &&
          Array.isArray(p.messages)
      )
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .slice(0, MAX_PROJECTS);
  } catch {
    return [];
  }
}

export function saveProjects(projects: WorkspaceProject[]): void {
  if (typeof window === "undefined") return;
  try {
    const sorted = [...projects]
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .slice(0, MAX_PROJECTS);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sorted));
  } catch {
    // Ignore storage quota errors in restricted modes.
  }
}
