"use client";

import React from "react";
import { Hammer, KeyRound, Wallet, Globe, LogOut } from "lucide-react";
import { useI18n } from "@/lib/i18n/context";

interface HeaderProps {
  walletAddress: string | null;
  connectingWallet: boolean;
  hasByok: boolean;
  onConnectWallet: () => void;
  onDisconnectWallet: () => void;
  onOpenSettings: () => void;
}

export function Header({
  walletAddress,
  connectingWallet,
  hasByok,
  onConnectWallet,
  onDisconnectWallet,
  onOpenSettings,
}: HeaderProps) {
  const { locale, setLocale, t } = useI18n();

  const shortAddress = walletAddress
    ? `${walletAddress.slice(0, 8)}...${walletAddress.slice(-5)}`
    : null;

  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 bg-[#0b1120] px-4 py-2.5">
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-emerald-500 text-slate-950 shadow-sm">
          <Hammer className="h-5 w-5" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-base font-bold tracking-tight text-white">{t.brand.name}</h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              {t.brand.networkLabel}
            </span>
          </div>
          <p className="text-xs text-slate-400">{t.brand.subtitle}</p>
        </div>
      </div>

      <div className="flex items-center gap-2">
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

        {/* Model / BYOK Settings */}
        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
        >
          <KeyRound className={`h-3.5 w-3.5 ${hasByok ? "text-emerald-400" : "text-amber-400"}`} />
          <span>{t.header.settings}</span>
        </button>

        {/* Adena Wallet */}
        {walletAddress ? (
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-200">
            <Wallet className="h-3.5 w-3.5 text-emerald-400" />
            <span className="font-mono">{shortAddress}</span>
            <button
              type="button"
              onClick={onDisconnectWallet}
              title={t.header.disconnect}
              className="ml-1 rounded p-0.5 text-emerald-300/80 hover:bg-emerald-500/20 hover:text-white"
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
