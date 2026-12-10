"use client";

import React, { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AlertTriangle, CheckCircle2, Loader2, Search, Send } from "lucide-react";
import { useI18n } from "@/lib/i18n/context";
import {
  inspectOnyxRealm,
  isRealmCapabilityParam,
  type RealmInspection,
  type RpcTraceEvent,
} from "@/lib/gno/rpc";
import { callRealmFuncViaAdena } from "@/lib/gno/adena";

interface InspectPaneProps {
  walletAddress: string | null;
  onTrace: (evt: RpcTraceEvent) => void;
  onConnectWallet: () => Promise<void>;
}

export function InspectPane({ walletAddress, onTrace, onConnectWallet }: InspectPaneProps) {
  const { t } = useI18n();
  const [realmPath, setRealmPath] = useState("gno.land/r/sys/users");
  const [loading, setLoading] = useState(false);
  const [inspection, setInspection] = useState<RealmInspection | null>(null);
  const [argInputs, setArgInputs] = useState<Record<string, string[]>>({});
  const [ugnotInputs, setUgnotInputs] = useState<Record<string, string>>({});
  const [callingFunc, setCallingFunc] = useState<string | null>(null);
  const [txNotice, setTxNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const handleInspect = async (target?: string) => {
    const pathToQuery = (target || realmPath).trim();
    if (!pathToQuery) return;
    setRealmPath(pathToQuery);
    setLoading(true);
    setTxNotice(null);
    try {
      const res = await inspectOnyxRealm(pathToQuery, onTrace);
      setInspection(res);
      const initialArgs: Record<string, string[]> = {};
      for (const fn of res.funcs) {
        const userParams = fn.Params.filter((p) => !isRealmCapabilityParam(p));
        initialArgs[fn.FuncName] = userParams.map(() => "");
      }
      setArgInputs(initialArgs);
    } finally {
      setLoading(false);
    }
  };

  const handleCall = async (funcName: string) => {
    if (!inspection) return;
    if (!walletAddress) {
      await onConnectWallet();
      return;
    }
    setCallingFunc(funcName);
    setTxNotice(null);
    try {
      const res = await callRealmFuncViaAdena({
        caller: walletAddress,
        pkgPath: inspection.realmPath,
        funcName,
        args: argInputs[funcName] || [],
        sendUgnot: ugnotInputs[funcName],
        onTrace,
      });
      setTxNotice({
        ok: true,
        text: `${t.inspect.txSuccess}: ${res.txHash || funcName}`,
      });
    } catch (err) {
      setTxNotice({
        ok: false,
        text: `${t.inspect.txError}: ${err instanceof Error ? err.message : "Failed"}`,
      });
    } finally {
      setCallingFunc(null);
    }
  };

  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div>
        <h2 className="text-sm font-semibold text-white">{t.inspect.title}</h2>
        <p className="mt-0.5 text-xs text-slate-400">{t.inspect.subtitle}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={realmPath}
          onChange={(e) => setRealmPath(e.target.value)}
          placeholder={t.inspect.realmPathPlaceholder}
          className="min-w-[260px] flex-1 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 font-mono text-xs text-sky-300 outline-none focus:border-sky-500"
        />
        <button
          type="button"
          disabled={loading}
          onClick={() => handleInspect()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-60"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
          <span>{loading ? t.inspect.inspecting : t.inspect.inspectButton}</span>
        </button>
      </div>

      {txNotice && (
        <div
          className={`rounded-lg border p-2.5 text-xs ${
            txNotice.ok
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
              : "border-rose-500/40 bg-rose-500/10 text-rose-200"
          }`}
        >
          {txNotice.text}
        </div>
      )}

      {inspection && (
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Left: Auto-UI Function Forms */}
          <div className="flex min-h-0 flex-col gap-2 overflow-y-auto rounded-xl border border-slate-800 bg-[#0b1120] p-3">
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
              <span className="text-xs font-semibold text-white">{t.inspect.functionsTitle}</span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  inspection.isInert
                    ? "bg-amber-500/15 text-amber-300"
                    : "bg-emerald-500/15 text-emerald-300"
                }`}
              >
                {inspection.isInert ? (
                  <AlertTriangle className="h-3 w-3" />
                ) : (
                  <CheckCircle2 className="h-3 w-3" />
                )}
                <span>{inspection.isInert ? "INERT" : t.inspect.activeStatus}</span>
              </span>
            </div>

            {inspection.isInert && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-200">
                {t.inspect.inertWarning}
              </div>
            )}

            {inspection.error && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-200">
                {inspection.error}
              </div>
            )}

            {inspection.funcs.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">{t.inspect.noFunctions}</p>
            ) : (
              inspection.funcs.map((fn) => {
                const userParams = fn.Params.filter((p) => !isRealmCapabilityParam(p));
                const isCrossing = fn.Params.some((p) => isRealmCapabilityParam(p));
                const values = argInputs[fn.FuncName] || [];

                return (
                  <div
                    key={fn.FuncName}
                    className="space-y-2 rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-sky-300">
                        {fn.FuncName}
                        {isCrossing ? "(cur realm, ...)" : "()"}
                      </span>
                      <button
                        type="button"
                        disabled={callingFunc === fn.FuncName}
                        onClick={() => handleCall(fn.FuncName)}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
                      >
                        {callingFunc === fn.FuncName ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Send className="h-3 w-3" />
                        )}
                        <span>
                          {callingFunc === fn.FuncName ? t.inspect.calling : t.inspect.callViaAdena}
                        </span>
                      </button>
                    </div>

                    {userParams.map((param, idx) => (
                      <div key={`${fn.FuncName}-${idx}`} className="space-y-1">
                        <label className="block font-mono text-[11px] text-slate-400">
                          {param.Name || `arg${idx}`} ({param.Type})
                        </label>
                        <input
                          type="text"
                          value={values[idx] || ""}
                          onChange={(e) => {
                            const next = [...values];
                            next[idx] = e.target.value;
                            setArgInputs({ ...argInputs, [fn.FuncName]: next });
                          }}
                          className="w-full rounded border border-slate-800 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100 outline-none focus:border-sky-500"
                        />
                      </div>
                    ))}

                    <div className="space-y-1">
                      <label className="block text-[11px] text-slate-500">
                        {t.inspect.sendUgnotLabel}
                      </label>
                      <input
                        type="text"
                        value={ugnotInputs[fn.FuncName] || ""}
                        onChange={(e) =>
                          setUgnotInputs({ ...ugnotInputs, [fn.FuncName]: e.target.value })
                        }
                        placeholder="0"
                        className="w-full rounded border border-slate-800 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100 outline-none focus:border-sky-500"
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Right: Live gnoweb Render() Output */}
          <div className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-slate-800 bg-[#0b1120] p-3">
            <div className="border-b border-slate-800 pb-2 text-xs font-semibold text-white">
              {t.inspect.renderTabTitle}
            </div>
            <div className="mt-2 flex-1 overflow-y-auto prose prose-invert prose-sm max-w-none prose-a:text-sky-400">
              {inspection.renderMarkdown ? (
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {inspection.renderMarkdown}
                </ReactMarkdown>
              ) : (
                <p className="text-xs text-slate-500">No Render() output returned.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
