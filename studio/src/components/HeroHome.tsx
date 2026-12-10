"use client";

import React, { useState } from "react";
import { ArrowRight, Compass, Lock, MessageSquare, Sparkles, Vote } from "lucide-react";
import { useI18n } from "@/lib/i18n/context";
import type { AgentMode } from "@/lib/agent/prompts";

interface HeroHomeProps {
  mode: AgentMode;
  onModeChange: (mode: AgentMode) => void;
  onStartPrompt: (prompt: string) => void;
  onOpenExplore: () => void;
}

const EXAMPLE_ICONS: Record<string, React.ReactNode> = {
  guestbook: <MessageSquare className="h-4 w-4 text-sky-400" />,
  vault: <Lock className="h-4 w-4 text-emerald-400" />,
  poll: <Vote className="h-4 w-4 text-violet-400" />,
  explore: <Compass className="h-4 w-4 text-amber-400" />,
};

export function HeroHome({
  mode,
  onModeChange,
  onStartPrompt,
  onOpenExplore,
}: HeroHomeProps) {
  const { t } = useI18n();
  const [draft, setDraft] = useState("");

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const clean = draft.trim();
    if (!clean) return;
    onStartPrompt(clean);
  };

  return (
    <div className="relative flex flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-10">
      {/* Soft ambient background glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-12 h-72 w-[620px] rounded-full bg-sky-500/10 blur-3xl"
      />

      <div className="relative z-10 w-full max-w-2xl space-y-7">
        {/* Hero Headline */}
        <div className="text-center">
          <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-sky-500/25 bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-300">
            <Sparkles className="h-3.5 w-3.5" />
            <span>{t.home.badge}</span>
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-white sm:text-4xl">
            {t.home.headline}
          </h2>
          <p className="mx-auto mt-2.5 max-w-xl text-sm leading-relaxed text-slate-400">
            {t.home.subheadline}
          </p>
        </div>

        {/* Prompt-First Composer */}
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-slate-800 bg-[#0b1120]/95 p-3 shadow-2xl shadow-black/40 transition focus-within:border-sky-500/70"
        >
          <textarea
            rows={3}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
              }
            }}
            placeholder={t.home.inputPlaceholder}
            className="w-full resize-none bg-transparent px-2 py-1.5 text-sm text-slate-100 placeholder-slate-500 outline-none"
          />

          <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-800/80 pt-2.5">
            <div className="flex items-center rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => onModeChange("build")}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  mode === "build"
                    ? "bg-sky-500/20 text-sky-300"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {t.agent.modeBuild}
              </button>
              <button
                type="button"
                onClick={() => onModeChange("plan")}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  mode === "plan"
                    ? "bg-amber-500/20 text-amber-300"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {t.agent.modePlan}
              </button>
            </div>

            <button
              type="submit"
              disabled={!draft.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-40"
            >
              <span>{t.home.buildButton}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </form>

        {/* 4 Clean Plain-Language Example Cards */}
        <div className="space-y-2.5">
          <div className="text-center text-xs font-medium text-slate-500">
            {t.home.orTryStarter}
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {t.home.examples.map((ex) => (
              <button
                key={ex.id}
                type="button"
                onClick={() => {
                  if (ex.kind === "inspect") {
                    onOpenExplore();
                  } else if (ex.prompt) {
                    onStartPrompt(ex.prompt);
                  }
                }}
                className="group flex items-start gap-3 rounded-xl border border-slate-800/90 bg-[#0b1120]/70 p-3.5 text-left transition hover:border-sky-500/50 hover:bg-slate-900/90"
              >
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 ring-1 ring-slate-800 group-hover:ring-sky-500/30">
                  {EXAMPLE_ICONS[ex.id] || <Sparkles className="h-4 w-4 text-sky-400" />}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-100 group-hover:text-sky-300">
                    {ex.title}
                  </div>
                  <div className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
                    {ex.description}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
