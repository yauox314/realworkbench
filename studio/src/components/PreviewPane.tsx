"use client";

import React, { useCallback, useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Eye, Loader2, RefreshCw, SlidersHorizontal } from "lucide-react";
import { useI18n } from "@/lib/i18n/context";
import type { PackageFile } from "@/lib/gno/staticCheck";

interface PreviewPaneProps {
  modulePath: string;
  files: PackageFile[];
  autoRenderKey: number;
}

export function PreviewPane({ modulePath, files, autoRenderKey }: PreviewPaneProps) {
  const { t } = useI18n();
  const [renderPath, setRenderPath] = useState("");
  const [showSubpath, setShowSubpath] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [markdown, setMarkdown] = useState<string>("");
  const [error, setError] = useState<string>("");

  const handleRender = useCallback(async () => {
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
            disabled={rendering}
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
          <div className="prose prose-invert prose-sm max-w-none prose-headings:text-white prose-a:text-sky-400 prose-code:text-emerald-300 prose-table:border-collapse prose-th:border prose-th:border-slate-700 prose-th:px-3 prose-th:py-1.5 prose-td:border prose-td:border-slate-800 prose-td:px-3 prose-td:py-1.5">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{markdown}</ReactMarkdown>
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
