"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  Code2,
  Database,
  Eye,
  Loader2,
  Play,
  Rocket,
  Search,
  Wrench,
} from "lucide-react";
import { useI18n } from "@/lib/i18n/context";
import type { AgentMode } from "@/lib/agent/prompts";
import type { PackageFile } from "@/lib/gno/staticCheck";
import type { RpcTraceEvent } from "@/lib/gno/rpc";
import { STARTER_TEMPLATES } from "@/lib/gno/templates";
import { connectAdenaWallet, isAdenaInstalled } from "@/lib/gno/adena";
import {
  createProjectFromTemplate,
  createProjectId,
  deriveProjectTitle,
  loadProjects,
  saveProjects,
  type StoredMessage,
  type WorkspaceProject,
} from "@/lib/projects/storage";
import { Header } from "@/components/Header";
import { HeroHome } from "@/components/HeroHome";
import { ProjectsDrawer } from "@/components/ProjectsDrawer";
import {
  AgentChatPane,
  type ExtractedBundle,
  type PendingPrompt,
} from "@/components/AgentChatPane";
import { EditorPane, type VerifyRunResult } from "@/components/EditorPane";
import { PreviewPane } from "@/components/PreviewPane";
import { InspectPane } from "@/components/InspectPane";
import { RpcTracerPane } from "@/components/RpcTracerPane";
import { RegistryPane } from "@/components/RegistryPane";
import { SettingsModal, type AISettings } from "@/components/SettingsModal";
import { DeployModal } from "@/components/DeployModal";

type ViewMode = "home" | "workspace";
type ActiveTab = "preview" | "editor" | "inspect" | "tracer" | "registry";

const SETTINGS_STORAGE_KEY = "realmworkbench_ai_settings";

const DEFAULT_SETTINGS: AISettings = {
  provider: "google",
  model: "auto",
  apiKey: "",
};

export default function StudioPage() {
  const { t } = useI18n();
  const initialTemplate = STARTER_TEMPLATES[0];

  const [viewMode, setViewMode] = useState<ViewMode>("home");
  const [mode, setMode] = useState<AgentMode>("build");
  const [activeTab, setActiveTab] = useState<ActiveTab>("preview");
  const [devMenuOpen, setDevMenuOpen] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);

  const [projects, setProjects] = useState<WorkspaceProject[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);

  const [modulePath, setModulePath] = useState<string>(initialTemplate.modulePath);
  const [files, setFiles] = useState<PackageFile[]>(initialTemplate.files);
  const [activeFileName, setActiveFileName] = useState<string>(initialTemplate.files[1].name);

  const [pendingPrompt, setPendingPrompt] = useState<PendingPrompt | null>(null);
  const [agentBusy, setAgentBusy] = useState(false);
  const [autoRenderKey, setAutoRenderKey] = useState(0);

  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<VerifyRunResult | null>(null);

  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [connectingWallet, setConnectingWallet] = useState(false);
  const [walletNotice, setWalletNotice] = useState<string | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [deployOpen, setDeployOpen] = useState(false);
  const [aiSettings, setAiSettings] = useState<AISettings>(DEFAULT_SETTINGS);
  const [traceEvents, setTraceEvents] = useState<RpcTraceEvent[]>([]);

  const devMenuRef = useRef<HTMLDivElement | null>(null);
  const hydratedRef = useRef(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<AISettings>;
        const rawModel = parsed.model || "auto";
        const migratedModel =
          rawModel === "gemini-2.5-flash" ||
          rawModel === "gemini-2.5-pro" ||
          rawModel === "gemini-2.5-flash-lite"
            ? "auto"
            : rawModel;
        setAiSettings({
          provider: parsed.provider || "google",
          model: migratedModel,
          apiKey: parsed.apiKey || "",
        });
      }
    } catch {
      // Ignore storage read errors.
    }

    const loaded = loadProjects();
    setProjects(loaded);
    hydratedRef.current = true;
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) return;
    saveProjects(projects);
  }, [projects]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (devMenuRef.current && !devMenuRef.current.contains(e.target as Node)) {
        setDevMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const updateActiveProject = useCallback(
    (updater: (proj: WorkspaceProject) => WorkspaceProject) => {
      if (!activeProjectId) return;
      setProjects((prev) =>
        prev.map((p) => (p.id === activeProjectId ? updater({ ...p, updatedAt: Date.now() }) : p))
      );
    },
    [activeProjectId]
  );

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

  const runVerifyForBundle = useCallback(
    async (targetPath: string, targetFiles: PackageFile[]) => {
      setVerifying(true);
      try {
        const res = await fetch("/api/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ modulePath: targetPath, files: targetFiles }),
        });
        const json = (await res.json()) as VerifyRunResult;
        setVerifyResult(json);
        pushTrace({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          timestamp: new Date().toLocaleTimeString(),
          kind: "runner",
          method: json.mode === "gno-runner" ? "gno test -v ." : "static-guardrail",
          target: targetPath,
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
    },
    [pushTrace]
  );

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

  const handleStartPrompt = (promptText: string) => {
    const newProj: WorkspaceProject = {
      id: createProjectId(),
      title: deriveProjectTitle(promptText),
      modulePath: "gno.land/r/demo/workbench_app",
      files: [],
      messages: [],
      updatedAt: Date.now(),
    };
    setProjects((prev) => [newProj, ...prev]);
    setActiveProjectId(newProj.id);
    setModulePath(newProj.modulePath);
    setFiles(newProj.files);
    setActiveFileName("");
    setVerifyResult(null);
    setViewMode("workspace");
    setActiveTab("preview");
    setPendingPrompt({ id: `${Date.now()}`, text: promptText });
  };

  const handleNewApp = () => {
    setPendingPrompt(null);
    setAgentBusy(false);
    setActiveProjectId(null);
    setVerifyResult(null);
    setViewMode("home");
  };

  const handleOpenDevTools = () => {
    if (!activeProjectId) {
      if (projects.length > 0) {
        const latest = projects[0];
        setActiveProjectId(latest.id);
        setModulePath(latest.modulePath);
        setFiles(latest.files);
      } else {
        const starter = createProjectFromTemplate(initialTemplate);
        setProjects([starter]);
        setActiveProjectId(starter.id);
        setModulePath(starter.modulePath);
        setFiles(starter.files);
      }
    }
    setViewMode("workspace");
    setActiveTab("inspect");
  };

  const handleSelectProject = (id: string) => {
    const found = projects.find((p) => p.id === id);
    if (!found) return;
    setPendingPrompt(null);
    setActiveProjectId(found.id);
    setModulePath(found.modulePath);
    setFiles(found.files);
    const primary = found.files.find((f) => f.name.endsWith(".gno") && !f.name.endsWith("_test.gno"));
    setActiveFileName(primary?.name || found.files[0]?.name || "gnomod.toml");
    setVerifyResult(null);
    setViewMode("workspace");
    setActiveTab("preview");
    setAutoRenderKey((k) => k + 1);
    void runVerifyForBundle(found.modulePath, found.files);
  };

  const handleRenameProject = (id: string, nextTitle: string) => {
    setProjects((prev) =>
      prev.map((p) => (p.id === id ? { ...p, title: nextTitle, updatedAt: Date.now() } : p))
    );
  };

  const handleDeleteProject = (id: string) => {
    const remaining = projects.filter((p) => p.id !== id);
    setProjects(remaining);
    if (activeProjectId === id) {
      setActiveProjectId(null);
      setPendingPrompt(null);
      setVerifyResult(null);
      setViewMode("home");
    }
  };

  const handleLoadTemplate = (slug: string) => {
    const tpl = STARTER_TEMPLATES.find((item) => item.slug === slug);
    if (!tpl) return;
    const newProj = createProjectFromTemplate(tpl);
    setProjects((prev) => [newProj, ...prev]);
    setActiveProjectId(newProj.id);
    setModulePath(newProj.modulePath);
    setFiles(newProj.files);
    const primary = newProj.files.find((f) => f.name.endsWith(".gno") && !f.name.endsWith("_test.gno"));
    setActiveFileName(primary?.name || newProj.files[0].name);
    setVerifyResult(null);
    setViewMode("workspace");
    setActiveTab("preview");
    setAutoRenderKey((k) => k + 1);
    void runVerifyForBundle(newProj.modulePath, newProj.files);
  };

  const handleApplyAgentFiles = useCallback(
    (bundle: ExtractedBundle, options?: { autoPreview?: boolean }) => {
      setModulePath(bundle.modulePath);
      setFiles(bundle.files);
      const primary = bundle.files.find(
        (f) => f.name.endsWith(".gno") && !f.name.endsWith("_test.gno")
      );
      setActiveFileName(primary?.name || bundle.files[0].name);
      setVerifyResult(null);
      setViewMode("workspace");
      if (options?.autoPreview) {
        setActiveTab("preview");
        setAutoRenderKey((k) => k + 1);
      } else {
        setActiveTab("editor");
      }
      updateActiveProject((proj) => ({
        ...proj,
        modulePath: bundle.modulePath,
        files: bundle.files,
      }));
      void runVerifyForBundle(bundle.modulePath, bundle.files);
    },
    [runVerifyForBundle, updateActiveProject]
  );

  const handleMessagesSync = useCallback(
    (nextMessages: StoredMessage[]) => {
      updateActiveProject((proj) => ({
        ...proj,
        messages: nextMessages,
      }));
    },
    [updateActiveProject]
  );

  const activeProject = projects.find((p) => p.id === activeProjectId) || null;
  const isDevTab = activeTab === "inspect" || activeTab === "tracer" || activeTab === "registry";

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#070b14] text-slate-200">
      <Header
        isWorkspace={viewMode === "workspace"}
        projectCount={projects.length}
        walletAddress={walletAddress}
        connectingWallet={connectingWallet}
        hasByok={Boolean(aiSettings.apiKey.trim())}
        onOpenProjects={() => setProjectsOpen(true)}
        onNewApp={handleNewApp}
        onOpenDevTools={handleOpenDevTools}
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

      {viewMode === "home" ? (
        <HeroHome
          mode={mode}
          onModeChange={setMode}
          onStartPrompt={handleStartPrompt}
          onOpenExplore={handleOpenDevTools}
        />
      ) : (
        <main className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[370px_minmax(0,1fr)] xl:grid-cols-[400px_minmax(0,1fr)]">
          {/* Left: AI Builder Chat */}
          <section className="min-h-0 overflow-hidden">
            <AgentChatPane
              key={activeProject?.id || "ephemeral"}
              projectId={activeProject?.id || "ephemeral"}
              initialMessages={activeProject?.messages || []}
              mode={mode}
              onModeChange={setMode}
              modulePath={modulePath}
              files={files}
              aiSettings={aiSettings}
              walletAddress={walletAddress}
              pendingPrompt={pendingPrompt}
              onPromptConsumed={() => setPendingPrompt(null)}
              onMessagesSync={handleMessagesSync}
              onApplyFiles={handleApplyAgentFiles}
              onBusyChange={setAgentBusy}
              onConnectWallet={handleConnectWallet}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          </section>

          {/* Right: Clean Preview / Code + Compact Dev Tools Menu */}
          <section className="flex min-h-0 flex-col overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-[#0b1120] px-3 py-2">
              <div className="flex items-center gap-2">
                {/* Primary 2-tab Segmented Control */}
                <div className="flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setActiveTab("preview")}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-medium transition ${
                      activeTab === "preview"
                        ? "bg-sky-500/20 text-sky-300"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>{t.tabs.preview}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("editor")}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-medium transition ${
                      activeTab === "editor"
                        ? "bg-sky-500/20 text-sky-300"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <Code2 className="h-3.5 w-3.5" />
                    <span>{t.tabs.editor}</span>
                  </button>
                </div>

                {/* Compact Dev Tools Dropdown */}
                <div ref={devMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setDevMenuOpen((o) => !o)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                      isDevTab
                        ? "border-sky-500/50 bg-sky-500/15 text-sky-300"
                        : "border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                    }`}
                  >
                    <Wrench className="h-3.5 w-3.5" />
                    <span>{t.tabs.devTools}</span>
                    <ChevronDown className="h-3 w-3" />
                  </button>

                  {devMenuOpen && (
                    <div className="absolute left-0 top-full z-30 mt-1.5 w-48 rounded-xl border border-slate-800 bg-[#0b1120] p-1.5 shadow-xl">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab("inspect");
                          setDevMenuOpen(false);
                        }}
                        className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                          activeTab === "inspect"
                            ? "bg-sky-500/15 text-sky-300"
                            : "text-slate-300 hover:bg-slate-800"
                        }`}
                      >
                        <Search className="h-3.5 w-3.5" />
                        <span>{t.tabs.inspect}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab("tracer");
                          setDevMenuOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition ${
                          activeTab === "tracer"
                            ? "bg-sky-500/15 text-sky-300"
                            : "text-slate-300 hover:bg-slate-800"
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <Activity className="h-3.5 w-3.5" />
                          <span>{t.tabs.tracer}</span>
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">
                          {traceEvents.length}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab("registry");
                          setDevMenuOpen(false);
                        }}
                        className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                          activeTab === "registry"
                            ? "bg-sky-500/15 text-sky-300"
                            : "text-slate-300 hover:bg-slate-800"
                        }`}
                      >
                        <Database className="h-3.5 w-3.5" />
                        <span>{t.tabs.registry}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Right: Status Badge + Verify + Launch App */}
              <div className="flex items-center gap-2">
                {verifying ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-[11px] font-medium text-sky-300">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    <span>{t.workspace.verifyingBadge}</span>
                  </span>
                ) : verifyResult ? (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                      verifyResult.passed
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                        : "border-rose-500/30 bg-rose-500/10 text-rose-300"
                    }`}
                  >
                    <CheckCircle2 className="h-3 w-3" />
                    <span>
                      {verifyResult.passed
                        ? `${t.workspace.verifiedCount}${
                            verifyResult.mode === "gno-runner"
                              ? ` · ${verifyResult.testsPassed}`
                              : ""
                          }`
                        : t.editor.runnerFailBadge}
                    </span>
                  </span>
                ) : null}

                <button
                  type="button"
                  disabled={verifying || files.length === 0}
                  onClick={() => void runVerifyForBundle(modulePath, files)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
                >
                  <Play className="h-3 w-3 text-sky-400" />
                  <span>{t.workspace.verifyButton}</span>
                </button>

                <button
                  type="button"
                  disabled={files.length === 0}
                  onClick={() => setDeployOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                >
                  <Rocket className="h-3.5 w-3.5" />
                  <span>{t.workspace.launchApp}</span>
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-hidden">
              {activeTab === "preview" && (
                <PreviewPane
                  modulePath={modulePath}
                  files={files}
                  autoRenderKey={autoRenderKey}
                  isBuilding={agentBusy}
                />
              )}

              {activeTab === "editor" && (
                <EditorPane
                  modulePath={modulePath}
                  files={files}
                  activeFileName={activeFileName}
                  verifying={verifying}
                  verifyResult={verifyResult}
                  onChangeModulePath={(nextPath) => {
                    setModulePath(nextPath);
                    updateActiveProject((proj) => ({ ...proj, modulePath: nextPath }));
                  }}
                  onSelectFile={setActiveFileName}
                  onUpdateFileBody={(name, body) => {
                    const next = files.map((f) => (f.name === name ? { ...f, body } : f));
                    setFiles(next);
                    updateActiveProject((proj) => ({ ...proj, files: next }));
                  }}
                  onAddFile={(name) => {
                    const next = [...files, { name, body: `package main\n` }];
                    setFiles(next);
                    updateActiveProject((proj) => ({ ...proj, files: next }));
                    setActiveFileName(name);
                  }}
                  onDeleteFile={(name) => {
                    const next = files.filter((f) => f.name !== name);
                    setFiles(next);
                    updateActiveProject((proj) => ({ ...proj, files: next }));
                    if (activeFileName === name) {
                      setActiveFileName(next[0]?.name || "");
                    }
                  }}
                  onLoadTemplate={handleLoadTemplate}
                  onRunVerify={() => void runVerifyForBundle(modulePath, files)}
                  onOpenDeploy={() => setDeployOpen(true)}
                />
              )}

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
      )}

      <ProjectsDrawer
        open={projectsOpen}
        projects={projects}
        activeProjectId={activeProjectId}
        onSelectProject={handleSelectProject}
        onRenameProject={handleRenameProject}
        onDeleteProject={handleDeleteProject}
        onNewProject={handleNewApp}
        onClose={() => setProjectsOpen(false)}
      />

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
        onDeployed={(deployedPath, txHash) =>
          updateActiveProject((proj) => ({
            ...proj,
            deployedPath,
            deployedTxHash: txHash,
          }))
        }
      />
    </div>
  );
}
