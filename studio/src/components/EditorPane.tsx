"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import JSZip from "jszip";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCode2,
  Loader2,
  Play,
  Plus,
  Rocket,
  Trash2,
} from "lucide-react";
import { useI18n } from "@/lib/i18n/context";
import { runStaticCheck, type PackageFile } from "@/lib/gno/staticCheck";
import { STARTER_TEMPLATES } from "@/lib/gno/templates";
import { ResizeHandle } from "@/components/ResizeHandle";

const FILES_WIDTH_KEY = "realmworkbench_files_width_v1";
const DEFAULT_FILES_WIDTH = 200;
const MIN_FILES_WIDTH = 140;
const MAX_FILES_WIDTH = 420;

export interface VerifyRunResult {
  mode: "gno-runner" | "static-fallback";
  passed: boolean;
  testsPassed: number;
  testsFailed: number;
  durationMs: number;
  stdout: string;
  stderr: string;
  error?: string;
}

interface EditorPaneProps {
  modulePath: string;
  files: PackageFile[];
  activeFileName: string;
  verifying: boolean;
  verifyResult: VerifyRunResult | null;
  onChangeModulePath: (next: string) => void;
  onSelectFile: (name: string) => void;
  onUpdateFileBody: (name: string, body: string) => void;
  onAddFile: (name: string) => void;
  onDeleteFile: (name: string) => void;
  onLoadTemplate: (slug: string) => void;
  onRunVerify: () => void;
  onOpenDeploy: () => void;
}

export function EditorPane({
  modulePath,
  files,
  activeFileName,
  verifying,
  verifyResult,
  onChangeModulePath,
  onSelectFile,
  onUpdateFileBody,
  onAddFile,
  onDeleteFile,
  onLoadTemplate,
  onRunVerify,
  onOpenDeploy,
}: EditorPaneProps) {
  const { t } = useI18n();
  const [filesWidth, setFilesWidth] = useState<number>(DEFAULT_FILES_WIDTH);
  const filesWidthRef = useRef<number>(DEFAULT_FILES_WIDTH);
  const dragStartFilesWidthRef = useRef<number>(DEFAULT_FILES_WIDTH);

  useEffect(() => {
    try {
      const saved = Number(window.localStorage.getItem(FILES_WIDTH_KEY));
      if (Number.isFinite(saved) && saved >= MIN_FILES_WIDTH && saved <= MAX_FILES_WIDTH) {
        filesWidthRef.current = saved;
        setFilesWidth(saved);
      }
    } catch {
      // Ignore storage read errors.
    }
  }, []);

  const clampFilesWidth = useCallback((w: number) => {
    return Math.max(MIN_FILES_WIDTH, Math.min(MAX_FILES_WIDTH, Math.round(w)));
  }, []);

  const persistFilesWidth = useCallback((w: number) => {
    try {
      window.localStorage.setItem(FILES_WIDTH_KEY, String(w));
    } catch {
      // Ignore storage write errors.
    }
  }, []);

  const activeFile = files.find((f) => f.name === activeFileName) ?? files[0];
  const staticCheck = useMemo(() => runStaticCheck(modulePath, files), [modulePath, files]);

  const handleAddFile = () => {
    const raw = window.prompt("New file name (e.g. helpers.gno or extra_test.gno):", "helpers.gno");
    if (!raw) return;
    const clean = raw.trim();
    if (!clean.endsWith(".gno") && clean !== "gnomod.toml") return;
    if (files.some((f) => f.name === clean)) {
      onSelectFile(clean);
      return;
    }
    onAddFile(clean);
  };

  const handleDownloadZip = async () => {
    const zip = new JSZip();
    const folderName = modulePath.split("/").pop() || "realmworkbench_pkg";
    const folder = zip.folder(folderName);
    if (!folder) return;
    for (const f of files) {
      folder.file(f.name, f.body);
    }
    const blob = await zip.generateAsync({ type: "blob" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${folderName}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex h-full flex-col">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/60 px-3 py-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="shrink-0 text-[11px] font-medium text-slate-400">
            {t.editor.modulePathLabel}:
          </span>
          <input
            type="text"
            value={modulePath}
            onChange={(e) => onChangeModulePath(e.target.value)}
            className="min-w-[200px] flex-1 rounded-md border border-slate-800 bg-slate-900 px-2.5 py-1 font-mono text-xs text-sky-300 outline-none focus:border-sky-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <select
            aria-label={t.editor.loadTemplate}
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) {
                onLoadTemplate(e.target.value);
                e.target.value = "";
              }
            }}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 outline-none hover:border-slate-600"
          >
            <option value="" disabled>
              {t.editor.loadTemplate}
            </option>
            {STARTER_TEMPLATES.map((tpl) => (
              <option key={tpl.slug} value={tpl.slug}>
                {tpl.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={verifying}
            onClick={onRunVerify}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-60"
          >
            {verifying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            <span>{verifying ? t.editor.verifying : t.editor.runVerify}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadZip}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{t.editor.downloadZip}</span>
          </button>

          <button
            type="button"
            onClick={onOpenDeploy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
          >
            <Rocket className="h-3.5 w-3.5" />
            <span>{t.editor.deployOnyx}</span>
          </button>
        </div>
      </div>

      {/* Main Editor Area */}
      <div className="flex min-h-0 flex-1">
        {/* Resizable File Tree */}
        <aside
          style={{ width: `${filesWidth}px` }}
          className="flex shrink-0 flex-col border-r border-slate-800 bg-[#080d1a]"
        >
          <div className="flex items-center justify-between border-b border-slate-800/80 px-3 py-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {t.editor.filesHeader}
            </span>
            <button
              type="button"
              onClick={handleAddFile}
              className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] text-sky-400 hover:bg-slate-800"
            >
              <Plus className="h-3 w-3" />
              <span>{t.editor.newFile}</span>
            </button>
          </div>
          <div className="flex-1 space-y-0.5 overflow-y-auto p-1.5">
            {files.map((f) => {
              const selected = f.name === activeFile?.name;
              return (
                <div
                  key={f.name}
                  className={`group flex items-center justify-between rounded-md px-2 py-1.5 text-xs ${
                    selected
                      ? "bg-sky-500/15 font-medium text-sky-300"
                      : "text-slate-300 hover:bg-slate-900"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectFile(f.name)}
                    className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                  >
                    <FileCode2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="truncate font-mono text-[11px]">{f.name}</span>
                  </button>
                  {files.length > 1 && f.name !== "gnomod.toml" && (
                    <button
                      type="button"
                      onClick={() => onDeleteFile(f.name)}
                      className="hidden rounded p-0.5 text-slate-500 hover:text-rose-400 group-hover:block"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </aside>

        <ResizeHandle
          ariaLabel="Resize file explorer panel"
          className="flex"
          onDragStart={() => {
            dragStartFilesWidthRef.current = filesWidthRef.current;
          }}
          onDragMove={(deltaX) => {
            const next = clampFilesWidth(dragStartFilesWidthRef.current + deltaX);
            filesWidthRef.current = next;
            setFilesWidth(next);
          }}
          onDragEnd={() => {
            persistFilesWidth(filesWidthRef.current);
          }}
          onStep={(stepDelta) => {
            const next = clampFilesWidth(filesWidthRef.current + stepDelta);
            filesWidthRef.current = next;
            setFilesWidth(next);
            persistFilesWidth(next);
          }}
          onReset={() => {
            filesWidthRef.current = DEFAULT_FILES_WIDTH;
            setFilesWidth(DEFAULT_FILES_WIDTH);
            persistFilesWidth(DEFAULT_FILES_WIDTH);
          }}
        />

        {/* Code Textarea */}
        <div className="flex min-w-0 flex-1 flex-col bg-[#060a12]">
          {activeFile && (
            <textarea
              value={activeFile.body}
              onChange={(e) => onUpdateFileBody(activeFile.name, e.target.value)}
              spellCheck={false}
              className="h-full w-full flex-1 resize-none bg-transparent p-4 font-mono text-xs leading-relaxed text-slate-100 outline-none"
            />
          )}
        </div>
      </div>

      {/* Bottom Verification & Guardrail Strip */}
      <div className="max-h-48 overflow-y-auto border-t border-slate-800 bg-[#090f1d] p-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold text-slate-200">
            <span>{t.editor.runnerResultTitle}</span>
            {verifyResult && (
              <span
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                  verifyResult.passed
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-rose-500/20 text-rose-300"
                }`}
              >
                {verifyResult.passed ? t.editor.runnerPassBadge : t.editor.runnerFailBadge}
              </span>
            )}
            {verifyResult?.mode === "static-fallback" && (
              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                {t.editor.runnerFallbackBadge}
              </span>
            )}
            {verifyResult && verifyResult.mode === "gno-runner" && (
              <span className="font-mono text-[11px] text-slate-400">
                {verifyResult.testsPassed} {t.editor.testsSummary} ({verifyResult.durationMs}ms)
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-[11px]">
            {staticCheck.issues.length === 0 ? (
              <span className="inline-flex items-center gap-1 text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {t.editor.staticLintClean}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5" />
                {staticCheck.issues.length} {t.editor.staticLintTitle}
              </span>
            )}
          </div>
        </div>

        {staticCheck.issues.length > 0 && (
          <div className="mt-2 space-y-1">
            {staticCheck.issues.map((issue, idx) => (
              <div
                key={`${issue.file}-${idx}`}
                className={`flex items-start gap-1.5 rounded px-2 py-1 text-[11px] ${
                  issue.level === "error"
                    ? "bg-rose-500/10 text-rose-200"
                    : "bg-amber-500/10 text-amber-200"
                }`}
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  <strong className="font-mono">{issue.file}:</strong> {issue.message}
                </span>
              </div>
            ))}
          </div>
        )}

        {verifyResult ? (
          (verifyResult.stdout || verifyResult.stderr || verifyResult.error) && (
            <pre className="mt-2 max-h-28 overflow-auto whitespace-pre-wrap rounded-md border border-slate-800 bg-slate-950 p-2 font-mono text-[11px] text-slate-300">
              {[verifyResult.error, verifyResult.stdout, verifyResult.stderr].filter(Boolean).join("\n")}
            </pre>
          )
        ) : (
          <p className="mt-1.5 text-[11px] text-slate-500">{t.editor.noTestRunYet}</p>
        )}
      </div>
    </div>
  );
}
