"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Eye, Loader2, RefreshCw, SlidersHorizontal } from "lucide-react";
import { useI18n } from "@/lib/i18n/context";
import type { PackageFile } from "@/lib/gno/staticCheck";
import { MarkdownRenderer } from "./MarkdownRenderer";

interface PreviewPaneProps {
  modulePath: string;
  files: PackageFile[];
  autoRenderKey: number;
  isBuilding?: boolean;
}

export function PreviewPane({
  modulePath,
  files,
  autoRenderKey,
  isBuilding = false,
}: PreviewPaneProps) {
  const { t } = useI18n();
  const [renderPath, setRenderPath] = useState("");
  const [showSubpath, setShowSubpath] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [markdown, setMarkdown] = useState<string>("");
  const [error, setError] = useState<string>("");

  const handleRender = useCallback(async () => {
    if (files.length === 0) {
      setMarkdown("");
      setError("");
      setRendering(false);
      return;
    }
    setRendering(true);
    setError("");
    try {
      const res = await fetch("/api/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modulePath, renderPath, files }),
      });
      const data = await res.json();
      if (data.success) {
        setMarkdown(data.markdown || "");
      } else {
        setMarkdown(data.markdown || "");
        setError(data.error || "Render failed");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Preview request failed");
    } finally {
      setRendering(false);
    }
  }, [modulePath, renderPath, files]);

  // Automatically render live preview when entering preview or receiving new files.
  useEffect(() => {
    void handleRender();
  }, [autoRenderKey, handleRender]);

  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Eye className="h-4 w-4 text-sky-400" />
          <h2 className="text-sm font-semibold text-white">{t.preview.title}</h2>
          <span className="hidden text-xs text-slate-500 sm:inline">· {t.preview.sourceNote}</span>
        </div>

        <div className="flex items-center gap-2">
          {showSubpath && (
            <input
              type="text"
              value={renderPath}
              onChange={(e) => setRenderPath(e.target.value)}
              placeholder='"" or blueprint/guestbook-starter'
              className="w-44 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 font-mono text-xs text-slate-100 outline-none focus:border-sky-500"
            />
          )}
          <button
            type="button"
            onClick={() => setShowSubpath((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>{t.preview.subpathToggle}</span>
          </button>
          <button
            type="button"
            disabled={rendering || files.length === 0}
            onClick={handleRender}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-60"
          >
            {rendering ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5 text-sky-400" />
            )}
            <span>{rendering ? t.preview.rendering : t.preview.renderButton}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      <div className="flex-1 overflow-y-auto rounded-2xl border border-slate-800/90 bg-[#0b1120] p-6 shadow-inner">
        {markdown ? (
          <MarkdownRenderer content={markdown} />
        ) : files.length === 0 && isBuilding ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-sky-500/30 bg-sky-500/10">
              <Loader2 className="h-6 w-6 animate-spin text-sky-400" />
            </div>
            <div className="space-y-1">
              <div className="text-sm font-semibold text-white">{t.preview.buildingTitle}</div>
              <p className="mx-auto max-w-sm text-xs leading-relaxed text-slate-400">
                {t.preview.buildingSubtitle}
              </p>
            </div>
          </div>
        ) : (
          <div className="flex h-full items-center justify-center text-center text-xs text-slate-500">
            {rendering ? t.preview.rendering : t.preview.emptyHint}
          </div>
        )}
      </div>
    </div>
  );
}
