"use client";

import React, { useEffect, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Bot,
  CheckCircle2,
  FolderInput,
  Loader2,
  Send,
  Sparkles,
  Square,
  Wrench,
} from "lucide-react";
import { useI18n } from "@/lib/i18n/context";
import type { AgentMode } from "@/lib/agent/prompts";
import type { PackageFile } from "@/lib/gno/staticCheck";
import type { AISettings } from "./SettingsModal";

export interface ExtractedBundle {
  modulePath: string;
  files: PackageFile[];
}

export interface PendingPrompt {
  id: string;
  text: string;
}

interface AgentChatPaneProps {
  mode: AgentMode;
  onModeChange: (mode: AgentMode) => void;
  modulePath: string;
  files: PackageFile[];
  aiSettings: AISettings;
  pendingPrompt: PendingPrompt | null;
  sessionNonce: number;
  onApplyFiles: (bundle: ExtractedBundle, options?: { autoPreview?: boolean }) => void;
}

const BUNDLE_REGEX = /```realmworkbench-files\s*([\s\S]*?)```/g;

function extractFileBundle(text: string): ExtractedBundle | null {
  let lastMatch: string | null = null;
  for (const match of text.matchAll(BUNDLE_REGEX)) {
    if (match[1]) lastMatch = match[1];
  }
  if (!lastMatch) return null;

  try {
    const parsed = JSON.parse(lastMatch.trim()) as {
      modulePath?: string;
      files?: PackageFile[];
    };
    if (!Array.isArray(parsed.files) || parsed.files.length === 0) return null;
    const validFiles = parsed.files.filter(
      (f) => f && typeof f.name === "string" && typeof f.body === "string"
    );
    if (validFiles.length === 0) return null;
    return {
      modulePath:
        typeof parsed.modulePath === "string" && parsed.modulePath.trim()
          ? parsed.modulePath.trim()
          : "gno.land/r/demo/workbench_app",
      files: validFiles,
    };
  } catch {
    return null;
  }
}

function stripBundleBlock(text: string): string {
  return text.replace(BUNDLE_REGEX, "").trim();
}

export function AgentChatPane({
  mode,
  onModeChange,
  modulePath,
  files,
  aiSettings,
  pendingPrompt,
  sessionNonce,
  onApplyFiles,
}: AgentChatPaneProps) {
  const { locale, t } = useI18n();
  const [appliedMessageIds, setAppliedMessageIds] = useState<Record<string, boolean>>({});
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const lastConsumedPromptIdRef = useRef<string | null>(null);
  const lastAutoAppliedMsgIdRef = useRef<string | null>(null);

  const requestHeaders: Record<string, string> = {};
  if (aiSettings.apiKey.trim()) {
    requestHeaders["x-byok-key"] = aiSettings.apiKey.trim();
  }

  const {
    messages,
    input,
    handleInputChange,
    handleSubmit,
    append,
    stop,
    setMessages,
    status,
    error,
  } = useChat({
    api: "/api/agent",
    headers: requestHeaders,
    body: {
      mode,
      locale,
      modulePath,
      files,
      provider: aiSettings.provider,
      model: aiSettings.model,
    },
  });

  const isBusy = status === "submitted" || status === "streaming";

  // Reset chat cleanly when user clicks "+ New App".
  useEffect(() => {
    setMessages([]);
    setAppliedMessageIds({});
    lastAutoAppliedMsgIdRef.current = null;
  }, [sessionNonce, setMessages]);

  // Consume initial prompt submitted from HeroHome exactly once (StrictMode-safe).
  useEffect(() => {
    if (!pendingPrompt) return;
    if (lastConsumedPromptIdRef.current === pendingPrompt.id) return;
    lastConsumedPromptIdRef.current = pendingPrompt.id;
    void append({ role: "user", content: pendingPrompt.text });
  }, [pendingPrompt, append]);

  // Auto-apply & auto-preview the latest finished assistant file bundle.
  useEffect(() => {
    if (status !== "ready" || messages.length === 0) return;
    const latest = messages[messages.length - 1];
    if (!latest || latest.role !== "assistant") return;
    if (lastAutoAppliedMsgIdRef.current === latest.id) return;

    const bundle = extractFileBundle(latest.content || "");
    if (!bundle) return;

    lastAutoAppliedMsgIdRef.current = latest.id;
    onApplyFiles(bundle, { autoPreview: true });
    setAppliedMessageIds((prev) => ({ ...prev, [latest.id]: true }));
  }, [status, messages, onApplyFiles]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, status]);

  const handleQuickPrompt = async (prompt: string) => {
    if (isBusy) return;
    await append({ role: "user", content: prompt });
  };

  const applyBundleForMessage = (msgId: string, bundle: ExtractedBundle) => {
    onApplyFiles(bundle, { autoPreview: true });
    setAppliedMessageIds((prev) => ({ ...prev, [msgId]: true }));
  };

  return (
    <div className="flex h-full flex-col border-r border-slate-800/80 bg-[#090e1a]">
      {/* Compact Agent Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-sky-400" />
          <h2 className="text-xs font-semibold text-white">{t.agent.title}</h2>
        </div>

        <div className="flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => onModeChange("build")}
            className={`rounded-md px-2 py-0.5 font-medium transition ${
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
            className={`rounded-md px-2 py-0.5 font-medium transition ${
              mode === "plan"
                ? "bg-amber-500/20 text-amber-300"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            {t.agent.modePlan}
          </button>
        </div>
      </div>

      {/* Chat Timeline */}
      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-3.5">
        {messages.length === 0 && !pendingPrompt && (
          <div className="space-y-2.5 rounded-xl border border-slate-800/80 bg-slate-900/40 p-3">
            <div className="text-xs font-medium text-slate-300">{t.agent.quickStartsTitle}</div>
            <div className="grid grid-cols-1 gap-1.5">
              {t.agent.quickStarts.map((qs) => (
                <button
                  key={qs.label}
                  type="button"
                  onClick={() => handleQuickPrompt(qs.prompt)}
                  className="rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-2 text-left text-xs transition hover:border-sky-500/50 hover:bg-slate-800"
                >
                  <div className="font-medium text-sky-300">{qs.label}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) => {
          const isUser = m.role === "user";
          const rawText = m.content || "";
          const bundle = !isUser ? extractFileBundle(rawText) : null;
          const displayText = !isUser ? stripBundleBlock(rawText) : rawText;
          const toolParts = (m.parts || []).filter((p) => p.type === "tool-invocation");

          return (
            <div
              key={m.id}
              className={`rounded-xl border p-3 text-xs ${
                isUser
                  ? "ml-6 border-sky-500/30 bg-sky-500/10 text-slate-100"
                  : "mr-1 border-slate-800 bg-slate-900/70 text-slate-200"
              }`}
            >
              <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                {!isUser && <Bot className="h-3.5 w-3.5 text-sky-400" />}
                <span>{isUser ? "You" : t.agent.title}</span>
              </div>

              {/* Human-Friendly Tool Step Cards */}
              {toolParts.length > 0 && (
                <div className="mb-2.5 space-y-1">
                  {toolParts.map((part, idx) => {
                    if (part.type !== "tool-invocation") return null;
                    const inv = part.toolInvocation;
                    const done = inv.state === "result";
                    const friendlyLabel = t.agent.toolLabels[inv.toolName] || inv.toolName;
                    const passBadge =
                      done &&
                      inv.toolName === "verify_gno_package" &&
                      typeof inv.result === "object" &&
                      inv.result !== null &&
                      "passed" in inv.result
                        ? Boolean((inv.result as { passed?: boolean }).passed)
                        : null;

                    return (
                      <div
                        key={`${inv.toolCallId}-${idx}`}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-800/90 bg-slate-950/60 px-2.5 py-1.5 text-[11px]"
                      >
                        <span className="flex min-w-0 items-center gap-1.5 text-slate-200">
                          {done ? (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                          ) : (
                            <Wrench className="h-3.5 w-3.5 shrink-0 animate-pulse text-sky-400" />
                          )}
                          <span className="truncate">{friendlyLabel}</span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5">
                          {passBadge !== null && (
                            <span
                              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                                passBadge
                                  ? "bg-emerald-500/20 text-emerald-300"
                                  : "bg-rose-500/20 text-rose-300"
                              }`}
                            >
                              {passBadge ? "PASS" : "FAIL"}
                            </span>
                          )}
                          <span className={done ? "text-emerald-400" : "text-amber-300"}>
                            {done ? t.agent.toolDone : t.agent.toolRunning}
                          </span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              {displayText && (
                <div className="prose prose-invert prose-xs max-w-none prose-pre:bg-slate-950 prose-code:text-emerald-300">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{displayText}</ReactMarkdown>
                </div>
              )}

              {bundle && (
                <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2">
                  <div className="min-w-0">
                    <div className="truncate font-mono text-[11px] font-semibold text-emerald-300">
                      {bundle.modulePath}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {bundle.files.length} files
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => applyBundleForMessage(m.id, bundle)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-emerald-400"
                  >
                    {appliedMessageIds[m.id] ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : (
                      <FolderInput className="h-3 w-3" />
                    )}
                    <span>
                      {appliedMessageIds[m.id] ? t.agent.filesApplied : t.agent.applyFiles}
                    </span>
                  </button>
                </div>
              )}
            </div>
          );
        })}

        {isBusy && (
          <div className="flex items-center gap-2 text-xs text-sky-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>{t.agent.toolRunning}...</span>
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-200">
            <strong>{t.agent.errorPrefix}:</strong> {error.message}
          </div>
        )}
      </div>

      {/* Prompt Form */}
      <form onSubmit={handleSubmit} className="border-t border-slate-800/80 p-3">
        <div className="flex flex-col gap-2 rounded-xl border border-slate-800 bg-slate-900/90 p-2 focus-within:border-sky-500">
          <textarea
            rows={2}
            value={input}
            onChange={handleInputChange}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (!isBusy && input.trim()) {
                  handleSubmit();
                }
              }
            }}
            placeholder={t.agent.inputPlaceholder}
            className="w-full resize-none bg-transparent px-1.5 py-1 text-xs text-slate-100 placeholder-slate-500 outline-none"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="truncate px-1 text-[10px] text-slate-500">
              {aiSettings.apiKey.trim()
                ? `${t.agent.byokActive} (${aiSettings.model})`
                : t.agent.demoNotice}
            </span>
            {isBusy ? (
              <button
                type="button"
                onClick={stop}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-rose-500 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-400"
              >
                <Square className="h-3 w-3" />
                <span>{t.agent.stop}</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-sky-500 px-3 py-1 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
              >
                <Send className="h-3 w-3" />
                <span>{t.agent.send}</span>
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}
