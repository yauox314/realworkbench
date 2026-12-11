"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw, X } from "lucide-react";
import { useI18n } from "@/lib/i18n/context";

export type AIProvider = "google" | "anthropic" | "openai";

export interface AISettings {
  provider: AIProvider;
  model: string;
  apiKey: string;
}

interface DiscoveredModel {
  id: string;
  label: string;
  recommended?: boolean;
}

interface SettingsModalProps {
  open: boolean;
  settings: AISettings;
  onSave: (next: AISettings) => void;
  onClose: () => void;
}

export function SettingsModal({ open, settings, onSave, onClose }: SettingsModalProps) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<AISettings>(settings);
  const [models, setModels] = useState<DiscoveredModel[]>([]);
  const [source, setSource] = useState<"live" | "fallback">("fallback");
  const [loadingModels, setLoadingModels] = useState(false);
  const [customModel, setCustomModel] = useState("");

  const fetchModels = useCallback(
    async (provider: AIProvider, apiKey: string, forceRefresh = false) => {
      setLoadingModels(true);
      try {
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (apiKey.trim()) {
          headers["x-byok-key"] = apiKey.trim();
        }
        const res = await fetch("/api/models", {
          method: "POST",
          headers,
          body: JSON.stringify({ provider, forceRefresh }),
        });
        const data = (await res.json()) as {
          source?: "live" | "fallback";
          models?: DiscoveredModel[];
        };
        if (Array.isArray(data.models)) {
          setModels(data.models);
          setSource(data.source === "live" ? "live" : "fallback");
        }
      } catch {
        setModels([]);
        setSource("fallback");
      } finally {
        setLoadingModels(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!open) return;
    setDraft(settings);
    setCustomModel("");
    void fetchModels(settings.provider, settings.apiKey, false);
  }, [open, settings, fetchModels]);

  if (!open) return null;

  const handleProviderChange = (provider: AIProvider) => {
    const next = { ...draft, provider, model: "auto" };
    setDraft(next);
    setCustomModel("");
    void fetchModels(provider, next.apiKey, false);
  };

  const selectValue =
    draft.model === "auto" || models.some((m) => m.id === draft.model) ? draft.model : "auto";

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
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <label className="text-xs font-medium text-slate-300">
                  {t.modals.modelLabel}
                </label>
                <span
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                    source === "live"
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-slate-800 text-slate-400"
                  }`}
                >
                  {source === "live" ? t.modals.liveModelsBadge : t.modals.fallbackModelsBadge}
                </span>
              </div>
              <button
                type="button"
                disabled={loadingModels}
                onClick={() => void fetchModels(draft.provider, draft.apiKey, true)}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-sky-400 hover:bg-slate-800 disabled:opacity-50"
              >
                {loadingModels ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <RefreshCw className="h-3 w-3" />
                )}
                <span>{loadingModels ? t.modals.loadingModels : t.modals.refreshModels}</span>
              </button>
            </div>

            <select
              value={selectValue}
              onChange={(e) => {
                setCustomModel("");
                setDraft({ ...draft, model: e.target.value });
              }}
              className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-100 outline-none focus:border-sky-500"
            >
              <option value="auto">{t.modals.autoModelOption}</option>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.recommended ? `★ ${m.label}` : m.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              {t.modals.customModelLabel}
            </label>
            <input
              type="text"
              value={customModel}
              onChange={(e) => setCustomModel(e.target.value)}
              placeholder={t.modals.customModelPlaceholder}
              className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-sky-500"
            />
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
                const finalModel = customModel.trim() || draft.model || "auto";
                onSave({ ...draft, model: finalModel });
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
