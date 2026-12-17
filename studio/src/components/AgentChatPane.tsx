"use client";

import React, { useEffect, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import {
  Bot,
  CheckCircle2,
  FolderInput,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Wrench,
} from "lucide-react";
import { useI18n } from "@/lib/i18n/context";
import type { AgentMode } from "@/lib/agent/prompts";
import type { PackageFile } from "@/lib/gno/staticCheck";
import type { StoredMessage, WorkspaceSnapshot } from "@/lib/projects/storage";
import type { AISettings } from "./SettingsModal";
import { MarkdownRenderer } from "./MarkdownRenderer";

export interface ExtractedBundle {
  modulePath: string;
  files: PackageFile[];
}

export interface PendingPrompt {
  id: string;
  text: string;
}

interface QuotaBannerState {
  tier: string;
  remaining: number;
  limit: number;
}

interface AgentChatPaneProps {
  projectId: string;
  initialMessages: StoredMessage[];
  mode: AgentMode;
  onModeChange: (mode: AgentMode) => void;
  modulePath: string;
  files: PackageFile[];
  aiSettings: AISettings;
  walletAddress: string | null;
  pendingPrompt: PendingPrompt | null;
  onPromptConsumed: () => void;
  onMessagesSync: (messages: StoredMessage[]) => void;
  onRestoreCheckpoint?: (
    snapshot: WorkspaceSnapshot | null,
    remainingMessages: StoredMessage[]
  ) => void;
  onApplyFiles: (bundle: ExtractedBundle, options?: { autoPreview?: boolean }) => void;
  onBusyChange?: (busy: boolean) => void;
  onConnectWallet?: () => void;
  onOpenSettings?: () => void;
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

const STREAMING_BUNDLE_REGEX = /```realmworkbench-files[\s\S]*$/;

function stripBundleForDisplay(text: string): {
  displayText: string;
  isStreamingBundle: boolean;
} {
  const withoutComplete = text.replace(BUNDLE_REGEX, "");
  const isStreamingBundle = STREAMING_BUNDLE_REGEX.test(withoutComplete);
  const displayText = withoutComplete.replace(STREAMING_BUNDLE_REGEX, "").trim();
  return { displayText, isStreamingBundle };
}

function extractVerifiedToolBundle(
  parts?: ReadonlyArray<{ type: string; [key: string]: unknown }>
): ExtractedBundle | null {
  if (!Array.isArray(parts)) return null;
  for (let i = parts.length - 1; i >= 0; i--) {
    const part = parts[i];
    if (!part || part.type !== "tool-invocation") continue;
    const inv = part.toolInvocation as
      | {
          toolName?: string;
          state?: string;
          args?: { modulePath?: unknown; files?: unknown };
          result?: { passed?: unknown };
        }
      | undefined;
    if (!inv || inv.toolName !== "verify_gno_package" || inv.state !== "result") continue;
    if (!inv.result || inv.result.passed !== true) continue;
    const rawFiles = inv.args?.files;
    if (!Array.isArray(rawFiles) || rawFiles.length === 0) continue;
    const validFiles = rawFiles.filter(
      (f): f is PackageFile =>
        Boolean(f) &&
        typeof (f as PackageFile).name === "string" &&
        typeof (f as PackageFile).body === "string"
    );
    if (validFiles.length === 0) continue;
    const rawPath = inv.args?.modulePath;
    return {
      modulePath:
        typeof rawPath === "string" && rawPath.trim()
          ? rawPath.trim()
          : "gno.land/r/demo/workbench_app",
      files: validFiles,
    };
  }
  return null;
}

function formatAgentError(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as { error?: unknown };
    if (parsed && typeof parsed.error === "string" && parsed.error.trim()) {
      return parsed.error.trim();
    }
  } catch {
    // Raw message is plain text, not JSON.
  }
  return raw;
}

export function AgentChatPane({
  projectId,
  initialMessages,
  mode,
  onModeChange,
  modulePath,
  files,
  aiSettings,
  walletAddress,
  pendingPrompt,
  onPromptConsumed,
  onMessagesSync,
  onRestoreCheckpoint,
  onApplyFiles,
  onBusyChange,
  onConnectWallet,
  onOpenSettings,
}: AgentChatPaneProps) {
  const { locale, t } = useI18n();
  const [appliedMessageIds, setAppliedMessageIds] = useState<Record<string, boolean>>({});
  const [quotaInfo, setQuotaInfo] = useState<QuotaBannerState | null>(null);
  const [undoNotice, setUndoNotice] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const lastConsumedPromptIdRef = useRef<string | null>(null);
  const lastAutoAppliedMsgIdRef = useRef<string | null>(null);
  const lastSyncedSigRef = useRef<string>("");
  const pendingSnapshotRef = useRef<WorkspaceSnapshot | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const snapshotsByMsgIdRef = useRef<Record<string, WorkspaceSnapshot>>(
    Object.fromEntries(
      initialMessages
        .filter((m) => m.role === "user" && Boolean(m.snapshotBefore))
        .map((m) => [m.id, m.snapshotBefore as WorkspaceSnapshot])
    )
  );

  const requestHeaders: Record<string, string> = {};
  if (aiSettings.apiKey.trim()) {
    requestHeaders["x-byok-key"] = aiSettings.apiKey.trim();
  }
  if (walletAddress) {
    requestHeaders["x-wallet-address"] = walletAddress;
  }

  const {
    messages,
    setMessages,
    input,
    setInput,
    handleInputChange,
    handleSubmit,
    append,
    stop,
    status,
    error,
  } = useChat({
    id: projectId,
    initialMessages: initialMessages.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
    })),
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
    onResponse: (res) => {
      const tier = res.headers.get("x-quota-tier");
      const remaining = Number(res.headers.get("x-quota-remaining"));
      const limit = Number(res.headers.get("x-quota-limit"));
      if (tier && Number.isFinite(remaining) && Number.isFinite(limit)) {
        setQuotaInfo({ tier, remaining, limit });
      }
    },
  });

  const isBusy = status === "submitted" || status === "streaming";

  useEffect(() => {
    onBusyChange?.(isBusy);
  }, [isBusy, onBusyChange]);

  const captureCurrentSnapshot = (): WorkspaceSnapshot => ({
    modulePath,
    files: files.map((f) => ({ ...f })),
  });

  // Consume initial prompt submitted from HeroHome exactly once (StrictMode-safe).
  useEffect(() => {
    if (!pendingPrompt) return;
    if (lastConsumedPromptIdRef.current === pendingPrompt.id) return;
    lastConsumedPromptIdRef.current = pendingPrompt.id;
    pendingSnapshotRef.current = {
      modulePath,
      files: files.map((f) => ({ ...f })),
    };
    onPromptConsumed();
    void append({ role: "user", content: pendingPrompt.text });
  }, [pendingPrompt, append, onPromptConsumed, modulePath, files]);

  // Attach pre-prompt workspace snapshots to newly added user messages.
  useEffect(() => {
    for (const m of messages) {
      if (m.role !== "user") continue;
      if (!snapshotsByMsgIdRef.current[m.id]) {
        snapshotsByMsgIdRef.current[m.id] = pendingSnapshotRef.current ?? {
          modulePath,
          files: files.map((f) => ({ ...f })),
        };
        pendingSnapshotRef.current = null;
      }
    }
  }, [messages, modulePath, files]);

  // Persist conversation history back to the active WorkspaceProject when a turn finishes.
  useEffect(() => {
    if (status !== "ready" || messages.length === 0) return;
    const cleaned: StoredMessage[] = messages
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => ({
        id: m.id,
        role: m.role as "user" | "assistant",
        content: m.content || "",
        ...(m.role === "user" && snapshotsByMsgIdRef.current[m.id]
          ? { snapshotBefore: snapshotsByMsgIdRef.current[m.id] }
          : {}),
      }));
    const sig = cleaned.map((m) => `${m.id}:${m.content.length}`).join("|");
    if (sig && sig !== lastSyncedSigRef.current) {
      lastSyncedSigRef.current = sig;
      onMessagesSync(cleaned);
    }
  }, [status, messages, onMessagesSync]);

  // Auto-apply & auto-preview the latest finished assistant file bundle.
  useEffect(() => {
    if (status !== "ready" || messages.length === 0) return;
    const latest = messages[messages.length - 1];
    if (!latest || latest.role !== "assistant") return;
    if (lastAutoAppliedMsgIdRef.current === latest.id) return;

    const bundle =
      extractFileBundle(latest.content || "") || extractVerifiedToolBundle(latest.parts);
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
    pendingSnapshotRef.current = captureCurrentSnapshot();
    await append({ role: "user", content: prompt });
  };

  const handleFormSubmit = (e?: React.FormEvent<HTMLFormElement>) => {
    if (e) e.preventDefault();
    if (isBusy || !input.trim()) return;
    pendingSnapshotRef.current = captureCurrentSnapshot();
    handleSubmit(e);
  };

  const handleUndoToIndex = (targetIndex: number) => {
    if (isBusy) return;
    const targetMsg = messages[targetIndex];
    if (!targetMsg || targetMsg.role !== "user") return;

    const remaining = messages.slice(0, targetIndex);
    let snapshot: WorkspaceSnapshot | null = snapshotsByMsgIdRef.current[targetMsg.id] ?? null;
    if (!snapshot) {
      for (let i = remaining.length - 1; i >= 0; i--) {
        const rm = remaining[i];
        if (rm.role !== "assistant") continue;
        const found = extractFileBundle(rm.content || "") || extractVerifiedToolBundle(rm.parts);
        if (found) {
          snapshot = { modulePath: found.modulePath, files: found.files };
          break;
        }
      }
    }

    for (const removed of messages.slice(targetIndex)) {
      delete snapshotsByMsgIdRef.current[removed.id];
    }

    const lastRemainingAssistant = [...remaining]
      .reverse()
      .find((m) => m.role === "assistant");
    lastAutoAppliedMsgIdRef.current = lastRemainingAssistant?.id ?? null;

    const remainingStored: StoredMessage[] = remaining
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => ({
        id: m.id,
        role: m.role as "user" | "assistant",
        content: m.content || "",
        ...(m.role === "user" && snapshotsByMsgIdRef.current[m.id]
          ? { snapshotBefore: snapshotsByMsgIdRef.current[m.id] }
          : {}),
      }));
    lastSyncedSigRef.current = remainingStored
      .map((m) => `${m.id}:${m.content.length}`)
      .join("|");

    setMessages(remaining);
    setInput(targetMsg.content || "");
    onRestoreCheckpoint?.(snapshot, remainingStored);

    setUndoNotice(true);
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    undoTimerRef.current = setTimeout(() => setUndoNotice(false), 3500);
  };

  const applyBundleForMessage = (msgId: string, bundle: ExtractedBundle) => {
    onApplyFiles(bundle, { autoPreview: true });
    setAppliedMessageIds((prev) => ({ ...prev, [msgId]: true }));
  };

  const quotaLabel = (() => {
    if (aiSettings.apiKey.trim()) {
      return `${t.quota.byokTier} · ${t.quota.unlimited}`;
    }
    if (quotaInfo) {
      const tierText =
        quotaInfo.tier === "wallet"
          ? t.quota.walletTier
          : quotaInfo.tier === "byok"
          ? t.quota.byokTier
          : t.quota.guestTier;
      return quotaInfo.limit < 0
        ? `${tierText} · ${t.quota.unlimited}`
        : `${tierText} · ${quotaInfo.remaining}/${quotaInfo.limit}`;
    }
    if (walletAddress) {
      return `${t.quota.walletTier} · 20/20`;
    }
    return t.agent.demoNotice;
  })();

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

        {messages.map((m, msgIndex) => {
          const isUser = m.role === "user";
          const rawText = m.content || "";
          const bundle = !isUser
            ? extractFileBundle(rawText) || extractVerifiedToolBundle(m.parts)
            : null;
          const { displayText, isStreamingBundle } = !isUser
            ? stripBundleForDisplay(rawText)
            : { displayText: rawText, isStreamingBundle: false };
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
              <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] font-medium text-slate-400">
                <span className="flex items-center gap-1.5">
                  {!isUser && <Bot className="h-3.5 w-3.5 text-sky-400" />}
                  <span>{isUser ? "You" : t.agent.title}</span>
                </span>
                {isUser && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleUndoToIndex(msgIndex)}
                    title={t.agent.undoToHere}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-400 transition hover:bg-sky-500/20 hover:text-sky-300 disabled:pointer-events-none disabled:opacity-40"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>{t.agent.undoToHere}</span>
                  </button>
                )}
              </div>

              {/* Human-Friendly Tool Step Cards */}
              {toolParts.length > 0 && (
                <div className="mb-2.5 space-y-1">
                  {toolParts.map((part, idx) => {
                    if (part.type !== "tool-invocation") return null;
                    const inv = part.toolInvocation;
                    const done = inv.state === "result";
                    const baseLabel = t.agent.toolLabels[inv.toolName] || inv.toolName;
                    let detailSuffix = "";
                    const invArgs = (inv as { args?: { topic?: unknown; tags?: unknown; skillIds?: unknown } }).args;
                    if (inv.toolName === "load_gno_skill" && typeof invArgs?.topic === "string" && invArgs.topic.trim()) {
                      detailSuffix = invArgs.topic.trim();
                    } else if (inv.toolName === "load_skill_bundle") {
                      const tagList = Array.isArray(invArgs?.tags)
                        ? invArgs.tags.filter((v): v is string => typeof v === "string")
                        : [];
                      const idList = Array.isArray(invArgs?.skillIds)
                        ? invArgs.skillIds.filter((v): v is string => typeof v === "string")
                        : [];
                      const combined = [...tagList, ...idList].filter(Boolean);
                      if (combined.length > 0) detailSuffix = combined.join(", ");
                    }
                    const friendlyLabel = detailSuffix ? `${baseLabel} · ${detailSuffix}` : baseLabel;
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

              {displayText && <MarkdownRenderer content={displayText} compact />}

              {!bundle && isStreamingBundle && (
                <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-[11px] font-medium text-sky-300">
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-400" />
                  <span>{t.agent.packagingFiles}</span>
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

        {error &&
          (() => {
            const formattedError = formatAgentError(error.message || "");
            const showUpgradeActions = /limit|api key|byok/i.test(formattedError);
            return (
              <div className="space-y-2 rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-200">
                <div>
                  <strong>{t.agent.errorPrefix}:</strong> {formattedError}
                </div>
                {showUpgradeActions && (onConnectWallet || onOpenSettings) && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {!walletAddress && onConnectWallet && (
                      <button
                        type="button"
                        onClick={onConnectWallet}
                        className="rounded-md bg-sky-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-sky-400"
                      >
                        {t.header.connectWallet}
                      </button>
                    )}
                    {onOpenSettings && (
                      <button
                        type="button"
                        onClick={onOpenSettings}
                        className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-100 hover:bg-slate-800"
                      >
                        {t.header.settings}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })()}
      </div>

      {undoNotice && (
        <div className="mx-3 mt-1 flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-300">
          <RotateCcw className="h-3 w-3 shrink-0" />
          <span>{t.agent.undoRestored}</span>
        </div>
      )}

      {/* Prompt Form */}
      <form onSubmit={handleFormSubmit} className="border-t border-slate-800/80 p-3">
        <div className="flex flex-col gap-2 rounded-xl border border-slate-800 bg-slate-900/90 p-2 focus-within:border-sky-500">
          <textarea
            rows={2}
            value={input}
            onChange={handleInputChange}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (!isBusy && input.trim()) {
                  handleFormSubmit();
                }
              }
            }}
            placeholder={t.agent.inputPlaceholder}
            className="w-full resize-none bg-transparent px-1.5 py-1 text-xs text-slate-100 placeholder-slate-500 outline-none"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="truncate px-1 text-[10px] text-slate-400">{quotaLabel}</span>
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
