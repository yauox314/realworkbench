"use client";

import React, { useState } from "react";
import { Check, FolderKanban, Pencil, Plus, Rocket, Trash2, X } from "lucide-react";
import { useI18n } from "@/lib/i18n/context";
import type { WorkspaceProject } from "@/lib/projects/storage";

interface ProjectsDrawerProps {
  open: boolean;
  projects: WorkspaceProject[];
  activeProjectId: string | null;
  onSelectProject: (id: string) => void;
  onRenameProject: (id: string, nextTitle: string) => void;
  onDeleteProject: (id: string) => void;
  onNewProject: () => void;
  onClose: () => void;
}

export function ProjectsDrawer({
  open,
  projects,
  activeProjectId,
  onSelectProject,
  onRenameProject,
  onDeleteProject,
  onNewProject,
  onClose,
}: ProjectsDrawerProps) {
  const { t } = useI18n();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");

  if (!open) return null;

  const commitRename = (id: string) => {
    const clean = draftTitle.trim();
    if (clean) {
      onRenameProject(id, clean);
    }
    setEditingId(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex bg-black/60 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-sm flex-col border-r border-slate-800 bg-[#0b1120] shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div className="flex items-center gap-2">
            <FolderKanban className="h-4 w-4 text-sky-400" />
            <h2 className="text-sm font-semibold text-white">
              {t.projects.title} ({projects.length})
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onNewProject();
                onClose();
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-sky-500 px-2.5 py-1 text-xs font-semibold text-slate-950 hover:bg-sky-400"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t.projects.newProject}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto p-3">
          {projects.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
              {t.projects.empty}
            </div>
          ) : (
            projects.map((proj) => {
              const isActive = proj.id === activeProjectId;
              const isEditing = editingId === proj.id;

              return (
                <div
                  key={proj.id}
                  className={`group rounded-xl border p-3 text-xs transition ${
                    isActive
                      ? "border-sky-500/60 bg-sky-500/10"
                      : "border-slate-800 bg-slate-900/60 hover:border-slate-700"
                  }`}
                >
                  {isEditing ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        autoFocus
                        value={draftTitle}
                        onChange={(e) => setDraftTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") commitRename(proj.id);
                          if (e.key === "Escape") setEditingId(null);
                        }}
                        className="flex-1 rounded border border-sky-500 bg-slate-950 px-2 py-1 text-xs text-white outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => commitRename(proj.id)}
                        className="rounded bg-emerald-500 p-1 text-slate-950"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectProject(proj.id);
                          onClose();
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-semibold text-white">{proj.title}</span>
                          {proj.deployedPath && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                              <Rocket className="h-2.5 w-2.5" />
                              {t.projects.liveBadge}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 truncate font-mono text-[10px] text-slate-400">
                          {proj.modulePath}
                        </div>
                        <div className="mt-1.5 flex items-center gap-3 text-[10px] text-slate-500">
                          <span>
                            {proj.messages.length} {t.projects.messagesCount}
                          </span>
                          <span>
                            {proj.files.length} {t.projects.filesCount}
                          </span>
                          <span>{new Date(proj.updatedAt).toLocaleDateString()}</span>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-1 opacity-80 group-hover:opacity-100">
                        <button
                          type="button"
                          title={t.projects.rename}
                          onClick={() => {
                            setEditingId(proj.id);
                            setDraftTitle(proj.title);
                          }}
                          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          title={t.projects.delete}
                          onClick={() => onDeleteProject(proj.id)}
                          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-rose-400"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Click backdrop to close */}
      <div className="flex-1" onClick={onClose} />
    </div>
  );
}
