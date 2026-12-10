"use client";

import React from "react";
import { Activity, Trash2 } from "lucide-react";
import { useI18n } from "@/lib/i18n/context";
import type { RpcTraceEvent } from "@/lib/gno/rpc";

interface RpcTracerPaneProps {
  events: RpcTraceEvent[];
  onClear: () => void;
}

export function RpcTracerPane({ events, onClear }: RpcTracerPaneProps) {
  const { t } = useI18n();

  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Activity className="h-4 w-4 text-sky-400" />
            <span>{t.tracer.title}</span>
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">{t.tracer.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={onClear}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>{t.tracer.clear}</span>
        </button>
      </div>

      {events.length === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-950/50 p-8 text-center text-xs text-slate-500">
          {t.tracer.empty}
        </div>
      ) : (
        <div className="flex-1 space-y-2 overflow-y-auto pr-1">
          {events.map((evt) => (
            <div
              key={evt.id}
              className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                      evt.status === "ok"
                        ? "bg-emerald-500/15 text-emerald-300"
                        : evt.status === "inert"
                        ? "bg-amber-500/15 text-amber-300"
                        : "bg-rose-500/15 text-rose-300"
                    }`}
                  >
                    {evt.status}
                  </span>
                  <span className="font-mono font-semibold text-sky-300">{evt.method}</span>
                  <span className="font-mono text-slate-400">{evt.target}</span>
                </div>
                <div className="flex items-center gap-3 font-mono text-[11px] text-slate-500">
                  <span>{evt.latencyMs}ms</span>
                  <span>{evt.timestamp}</span>
                </div>
              </div>
              <pre className="mt-2 max-h-28 overflow-auto whitespace-pre-wrap rounded bg-slate-950/80 p-2 font-mono text-[11px] text-slate-300">
                {evt.summary}
              </pre>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
