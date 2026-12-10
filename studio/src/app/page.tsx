"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Activity, Code2, Database, Eye, Search } from "lucide-react";
import { useI18n } from "@/lib/i18n/context";
import type { AgentMode } from "@/lib/agent/prompts";
import type { PackageFile } from "@/lib/gno/staticCheck";
import type { RpcTraceEvent } from "@/lib/gno/rpc";
import { STARTER_TEMPLATES } from "@/lib/gno/templates";
import { connectAdenaWallet, isAdenaInstalled } from "@/lib/gno/adena";
import { Header } from "@/components/Header";
import { AgentChatPane, type ExtractedBundle } from "@/components/AgentChatPane";
import { EditorPane, type VerifyRunResult } from "@/components/EditorPane";
import { PreviewPane } from "@/components/PreviewPane";
import { InspectPane } from "@/components/InspectPane";
import { RpcTracerPane } from "@/components/RpcTracerPane";
import { RegistryPane } from "@/components/RegistryPane";
import { SettingsModal, type AISettings } from "@/components/SettingsModal";
import { DeployModal } from "@/components/DeployModal";

type ActiveTab = "editor" | "preview" | "inspect" | "tracer" | "registry";

const SETTINGS_STORAGE_KEY = "realmworkbench_ai_settings";

const DEFAULT_SETTINGS: AISettings = {
  provider: "google",
  model: "gemini-2.5-flash",
  apiKey: "",
};

export default function StudioPage() {
  const { t } = useI18n();
  const initialTemplate = STARTER_TEMPLATES[0];

  const [mode, setMode] = useState<AgentMode>("build");
  const [activeTab, setActiveTab] = useState<ActiveTab>("editor");
  const [modulePath, setModulePath] = useState<string>(initialTemplate.modulePath);
  const [files, setFiles] = useState<PackageFile[]>(initialTemplate.files);
  const [activeFileName, setActiveFileName] = useState<string>(initialTemplate.files[1].name);

  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<VerifyRunResult | null>(null);

  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [connectingWallet, setConnectingWallet] = useState(false);
  const [walletNotice, setWalletNotice] = useState<string | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [deployOpen, setDeployOpen] = useState(false);
  const [aiSettings, setAiSettings] = useState<AISettings>(DEFAULT_SETTINGS);
  const [traceEvents, setTraceEvents] = useState<RpcTraceEvent[]>([]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<AISettings>;
        setAiSettings({
          provider: parsed.provider || "google",
          model: parsed.model || "gemini-2.5-flash",
          apiKey: parsed.apiKey || "",
        });
      }
    } catch {
      // Ignore storage read errors.
    }
  }, []);

  const handleSaveSettings = (next: AISettings) => {
    setAiSettings(next);
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage write errors.
    }
  };

  const pushTrace = useCallback((evt: RpcTraceEvent) => {
    setTraceEvents((prev) => [evt, ...prev].slice(0, 100));
  }, []);

  const handleConnectWallet = async () => {
    if (!isAdenaInstalled()) {
      setWalletNotice(t.header.noAdenaTitle);
      return;
    }
    setConnectingWallet(true);
    setWalletNotice(null);
    try {
      const acc = await connectAdenaWallet(process.env.NEXT_PUBLIC_ONYX_CHAIN_ID || "onyx-1");
      setWalletAddress(acc.address);
    } catch (err) {
      setWalletNotice(err instanceof Error ? err.message : "Failed to connect Adena");
    } finally {
      setConnectingWallet(false);
    }
  };

  const handleLoadTemplate = (slug: string) => {
    const tpl = STARTER_TEMPLATES.find((item) => item.slug === slug);
    if (!tpl) return;
    setModulePath(tpl.modulePath);
    setFiles(tpl.files);
    const primary = tpl.files.find((f) => f.name.endsWith(".gno") && !f.name.endsWith("_test.gno"));
    setActiveFileName(primary?.name || tpl.files[0].name);
    setVerifyResult(null);
    setActiveTab("editor");
  };

  const handleApplyAgentFiles = (bundle: ExtractedBundle) => {
    setModulePath(bundle.modulePath);
    setFiles(bundle.files);
    const primary = bundle.files.find(
      (f) => f.name.endsWith(".gno") && !f.name.endsWith("_test.gno")
    );
    setActiveFileName(primary?.name || bundle.files[0].name);
    setVerifyResult(null);
    setActiveTab("editor");
  };

  const handleRunVerify = async () => {
    setVerifying(true);
    try {
      const res = await fetch("/api/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modulePath, files }),
      });
      const json = (await res.json()) as VerifyRunResult;
      setVerifyResult(json);
      pushTrace({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: new Date().toLocaleTimeString(),
        kind: "runner",
        method: json.mode === "gno-runner" ? "gno test -v ." : "static-guardrail",
        target: modulePath,
        status: json.passed ? "ok" : "error",
        latencyMs: json.durationMs || 0,
        summary:
          json.mode === "gno-runner"
            ? `${json.testsPassed} passed, ${json.testsFailed} failed`
            : json.error || "Static check completed",
      });
    } finally {
      setVerifying(false);
    }
  };

  const tabItems: { id: ActiveTab; label: string; icon: React.ReactNode }[] = [
    { id: "editor", label: t.tabs.editor, icon: <Code2 className="h-3.5 w-3.5" /> },
    { id: "preview", label: t.tabs.preview, icon: <Eye className="h-3.5 w-3.5" /> },
    { id: "inspect", label: t.tabs.inspect, icon: <Search className="h-3.5 w-3.5" /> },
    { id: "tracer", label: `${t.tabs.tracer} (${traceEvents.length})`, icon: <Activity className="h-3.5 w-3.5" /> },
    { id: "registry", label: t.tabs.registry, icon: <Database className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#070b14] text-slate-200">
      <Header
        walletAddress={walletAddress}
        connectingWallet={connectingWallet}
        hasByok={Boolean(aiSettings.apiKey.trim())}
        onConnectWallet={handleConnectWallet}
        onDisconnectWallet={() => setWalletAddress(null)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {walletNotice && (
        <div className="flex items-center justify-between border-b border-amber-500/30 bg-amber-500/10 px-4 py-1.5 text-xs text-amber-200">
          <span>{walletNotice}</span>
          <button
            type="button"
            onClick={() => setWalletNotice(null)}
            className="text-amber-300 hover:text-white"
          >
            ✕
          </button>
        </div>
      )}

      <main className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[380px_minmax(0,1fr)] xl:grid-cols-[420px_minmax(0,1fr)]">
        {/* Left: AI Architect */}
        <section className="min-h-0 overflow-hidden">
          <AgentChatPane
            mode={mode}
            onModeChange={setMode}
            modulePath={modulePath}
            files={files}
            aiSettings={aiSettings}
            onApplyFiles={handleApplyAgentFiles}
          />
        </section>

        {/* Right: Multi-tab Workbench */}
        <section className="flex min-h-0 flex-col overflow-hidden">
          <nav className="flex items-center gap-1 overflow-x-auto border-b border-slate-800 bg-[#0b1120] px-3 pt-2">
            {tabItems.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-t-lg border-b-2 px-3 py-2 text-xs font-medium transition ${
                    active
                      ? "border-sky-400 bg-[#070b14] text-sky-300"
                      : "border-transparent text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="min-h-0 flex-1 overflow-hidden">
            {activeTab === "editor" && (
              <EditorPane
                modulePath={modulePath}
                files={files}
                activeFileName={activeFileName}
                verifying={verifying}
                verifyResult={verifyResult}
                onChangeModulePath={setModulePath}
                onSelectFile={setActiveFileName}
                onUpdateFileBody={(name, body) =>
                  setFiles((prev) => prev.map((f) => (f.name === name ? { ...f, body } : f)))
                }
                onAddFile={(name) => {
                  setFiles((prev) => [...prev, { name, body: `package main\n` }]);
                  setActiveFileName(name);
                }}
                onDeleteFile={(name) => {
                  setFiles((prev) => prev.filter((f) => f.name !== name));
                  if (activeFileName === name) {
                    setActiveFileName(files[0].name);
                  }
                }}
                onLoadTemplate={handleLoadTemplate}
                onRunVerify={handleRunVerify}
                onOpenDeploy={() => setDeployOpen(true)}
              />
            )}

            {activeTab === "preview" && <PreviewPane modulePath={modulePath} files={files} />}

            {activeTab === "inspect" && (
              <InspectPane
                walletAddress={walletAddress}
                onTrace={pushTrace}
                onConnectWallet={handleConnectWallet}
              />
            )}

            {activeTab === "tracer" && (
              <RpcTracerPane events={traceEvents} onClear={() => setTraceEvents([])} />
            )}

            {activeTab === "registry" && (
              <RegistryPane onLoadTemplate={handleLoadTemplate} onTrace={pushTrace} />
            )}
          </div>
        </section>
      </main>

      <SettingsModal
        open={settingsOpen}
        settings={aiSettings}
        onSave={handleSaveSettings}
        onClose={() => setSettingsOpen(false)}
      />

      <DeployModal
        open={deployOpen}
        walletAddress={walletAddress}
        modulePath={modulePath}
        files={files}
        testsPassed={verifyResult?.testsPassed ?? 0}
        testsTotal={verifyResult ? verifyResult.testsPassed + verifyResult.testsFailed : 0}
        onClose={() => setDeployOpen(false)}
        onTrace={pushTrace}
        onConnectWallet={handleConnectWallet}
      />
    </div>
  );
}
