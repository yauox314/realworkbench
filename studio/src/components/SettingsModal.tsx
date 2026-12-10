"use client";

import React, { useState } from "react";
import { X } from "lucide-react";
import { useI18n } from "@/lib/i18n/context";

export type AIProvider = "google" | "anthropic" | "openai";

export interface AISettings {
  provider: AIProvider;
  model: string;
  apiKey: string;
}

const DEFAULT_MODELS: Record<AIProvider, string[]> = {
  google: ["gemini-2.5-flash", "gemini-2.5-pro"],
  anthropic: ["claude-sonnet-4-20250514", "claude-3-7-sonnet-latest"],
  openai: ["gpt-4.1-mini", "gpt-4.1", "o4-mini"],
};

interface SettingsModalProps {
  open: boolean;
  settings: AISettings;
  onSave: (next: AISettings) => void;
  onClose: () => void;
}

export function SettingsModal({ open, settings, onSave, onClose }: SettingsModalProps) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<AISettings>(settings);

  if (!open) return null;

  const handleProviderChange = (provider: AIProvider) => {
    setDraft({
      ...draft,
      provider,
      model: DEFAULT_MODELS[provider][0],
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-xl border border-slate-800 bg-[#0b1120] p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">{t.modals.settingsTitle}</h2>
            <p className="mt-1 text-xs text-slate-400">{t.modals.settingsDesc}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              {t.modals.providerLabel}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(["google", "anthropic", "openai"] as AIProvider[]).map((prov) => (
                <button
                  key={prov}
                  type="button"
                  onClick={() => handleProviderChange(prov)}
                  className={`rounded-lg border px-2.5 py-2 text-xs font-medium capitalize transition ${
                    draft.provider === prov
                      ? "border-sky-500 bg-sky-500/15 text-sky-300"
                      : "border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700"
                  }`}
                >
                  {prov === "google" ? "Gemini" : prov === "anthropic" ? "Claude" : "OpenAI"}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              {t.modals.modelLabel}
            </label>
            <select
              value={draft.model}
              onChange={(e) => setDraft({ ...draft, model: e.target.value })}
              className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-100 outline-none focus:border-sky-500"
            >
              {DEFAULT_MODELS[draft.provider].map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              {t.modals.apiKeyLabel}
            </label>
            <input
              type="password"
              value={draft.apiKey}
              onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
              placeholder={t.modals.apiKeyPlaceholder}
              className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-sky-500"
            />
            <p className="mt-1 text-[11px] text-slate-500">{t.modals.apiKeyHint}</p>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setDraft({ ...draft, apiKey: "" })}
            className="text-xs text-slate-400 hover:text-rose-300"
          >
            {t.modals.clearKey}
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              {t.modals.close}
            </button>
            <button
              type="button"
              onClick={() => {
                onSave(draft);
                onClose();
              }}
              className="rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
            >
              {t.modals.saveSettings}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
