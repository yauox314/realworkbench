"use client";

import React from "react";
import { FolderKanban, Globe, Hammer, KeyRound, LogOut, Plus, Wallet, Wrench } from "lucide-react";
import { useI18n } from "@/lib/i18n/context";

interface HeaderProps {
  isWorkspace: boolean;
  projectCount: number;
  walletAddress: string | null;
  connectingWallet: boolean;
  hasByok: boolean;
  onOpenProjects: () => void;
  onNewApp: () => void;
  onOpenDevTools: () => void;
  onConnectWallet: () => void;
  onDisconnectWallet: () => void;
  onOpenSettings: () => void;
}

export function Header({
  isWorkspace,
  projectCount,
  walletAddress,
  connectingWallet,
  hasByok,
  onOpenProjects,
  onNewApp,
  onOpenDevTools,
  onConnectWallet,
  onDisconnectWallet,
  onOpenSettings,
}: HeaderProps) {
  const { locale, setLocale, t } = useI18n();

  const shortAddress = walletAddress
    ? `${walletAddress.slice(0, 7)}...${walletAddress.slice(-4)}`
    : null;

  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/70 bg-[#0b1120]/95 px-4 py-2.5 backdrop-blur">
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={onNewApp}
          className="flex items-center gap-2.5 text-left transition hover:opacity-90"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-sky-400 to-emerald-400 text-slate-950 shadow-sm">
            <Hammer className="h-4 w-4" />
          </div>
          <span className="text-sm font-bold tracking-tight text-white">{t.brand.name}</span>
        </button>

        <span className="hidden items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300 sm:inline-flex">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          {t.brand.networkLabel}
        </span>

        <button
          type="button"
          onClick={onOpenProjects}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:border-slate-700 hover:text-white"
        >
          <FolderKanban className="h-3.5 w-3.5 text-sky-400" />
          <span>{t.header.projectsButton}</span>
          <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-sky-300">
            {projectCount}
          </span>
        </button>

        {isWorkspace && (
          <button
            type="button"
            onClick={onNewApp}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:border-slate-700 hover:text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t.header.newApp}</span>
          </button>
        )}
      </div>

      <div className="flex items-center gap-2">
        {!isWorkspace && (
          <button
            type="button"
            onClick={onOpenDevTools}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-700 hover:text-white"
          >
            <Wrench className="h-3.5 w-3.5 text-slate-400" />
            <span className="hidden sm:inline">{t.header.openDevTools}</span>
          </button>
        )}

        {/* Language switcher (EN | 한국어) */}
        <div
          className="flex items-center rounded-lg border border-slate-800 bg-slate-900/90 p-0.5 text-xs"
          aria-label={t.header.languageLabel}
        >
          <Globe className="ml-1.5 mr-1 h-3.5 w-3.5 text-slate-400" />
          <button
            type="button"
            onClick={() => setLocale("en")}
            className={`rounded-md px-2 py-1 font-medium transition ${
              locale === "en"
                ? "bg-sky-500/20 text-sky-300"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            EN
          </button>
          <button
            type="button"
            onClick={() => setLocale("ko")}
            className={`rounded-md px-2 py-1 font-medium transition ${
              locale === "ko"
                ? "bg-sky-500/20 text-sky-300"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            한국어
          </button>
        </div>

        {/* Settings */}
        <button
          type="button"
          onClick={onOpenSettings}
          title={t.header.settings}
          className="relative inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-700 hover:text-white"
        >
          <KeyRound className={`h-3.5 w-3.5 ${hasByok ? "text-emerald-400" : "text-slate-400"}`} />
          <span className="hidden md:inline">{t.header.settings}</span>
        </button>

        {/* Adena Wallet */}
        {walletAddress ? (
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-200">
            <Wallet className="h-3.5 w-3.5 text-emerald-400" />
            <span className="font-mono">{shortAddress}</span>
            <button
              type="button"
              onClick={onDisconnectWallet}
              title={t.header.disconnect}
              className="ml-0.5 rounded p-0.5 text-emerald-300/80 hover:bg-emerald-500/20 hover:text-white"
            >
              <LogOut className="h-3 w-3" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={connectingWallet}
            onClick={onConnectWallet}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-60"
          >
            <Wallet className="h-3.5 w-3.5" />
            <span>{connectingWallet ? t.header.connecting : t.header.connectWallet}</span>
          </button>
        )}
      </div>
    </header>
  );
}
