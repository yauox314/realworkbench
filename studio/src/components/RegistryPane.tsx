"use client";

import React, { useEffect, useState } from "react";
import { Database, ExternalLink, Loader2, RefreshCw } from "lucide-react";
import { useI18n } from "@/lib/i18n/context";
import { queryOnyxAbci, type RpcTraceEvent } from "@/lib/gno/rpc";
import { STARTER_TEMPLATES } from "@/lib/gno/templates";

interface BlueprintItem {
  slug: string;
  title: string;
  category: string;
  summary: string;
  pkgPath: string;
  usageCount: number;
}

interface ReceiptItem {
  id: number;
  slug: string;
  realmPath: string;
  txHash: string;
  status: string;
  testsPassed: number;
  testsTotal: number;
  blockHeight: number;
}

interface RegistrySnapshot {
  totalBlueprints: number;
  totalReceipts: number;
  verifiedReceipts: number;
  inertReceipts: number;
  blueprints: BlueprintItem[];
  receipts: ReceiptItem[];
}

interface RegistryPaneProps {
  onLoadTemplate: (slug: string) => void;
  onTrace: (evt: RpcTraceEvent) => void;
}

const ONYX_GNOWEB = (process.env.NEXT_PUBLIC_ONYX_GNOWEB || "https://onyx.testnets.gno.land").replace(
  /\/$/,
  ""
);

const REGISTRY_PATH =
  process.env.NEXT_PUBLIC_REGISTRY_PATH || "gno.land/r/g1j46hhu72j644zqayhw4g7gz3g72afnm78ts8ku/registry";

const FALLBACK_SNAPSHOT: RegistrySnapshot = {
  totalBlueprints: STARTER_TEMPLATES.length,
  totalReceipts: 0,
  verifiedReceipts: 0,
  inertReceipts: 0,
  blueprints: STARTER_TEMPLATES.map((tpl, idx) => ({
    slug: tpl.slug,
    title: tpl.title,
    category: tpl.category,
    summary: tpl.summary,
    pkgPath: tpl.modulePath,
    usageCount: idx === 0 ? 1 : 0,
  })),
  receipts: [],
};

export function RegistryPane({ onLoadTemplate, onTrace }: RegistryPaneProps) {
  const { t } = useI18n();
  const [loading, setLoading] = useState(false);
  const [isLive, setIsLive] = useState(false);
  const [snapshot, setSnapshot] = useState<RegistrySnapshot>(FALLBACK_SNAPSHOT);

  const registryGnowebUrl = `${ONYX_GNOWEB}/${REGISTRY_PATH.replace(/^gno\.land\//, "")}`;

  const fetchRegistry = async () => {
    setLoading(true);
    try {
      const statsRes = await queryOnyxAbci("vm/qeval", `${REGISTRY_PATH}.StatsJSON()`, onTrace);
      if (statsRes.ok && statsRes.decodedText.includes("{")) {
        const start = statsRes.decodedText.indexOf("{");
        const end = statsRes.decodedText.lastIndexOf("}");
        if (start >= 0 && end > start) {
          const rawJson = statsRes.decodedText.slice(start, end + 1).replace(/\\"/g, "\"");
          const parsed = JSON.parse(rawJson) as RegistrySnapshot;
          if (Array.isArray(parsed.blueprints)) {
            setSnapshot(parsed);
            setIsLive(true);
            return;
          }
        }
      }
      setIsLive(false);
    } catch {
      setIsLive(false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchRegistry();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-sky-400" />
            <h2 className="text-sm font-semibold text-white">{t.registry.title}</h2>
            <span
              className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                isLive
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "bg-amber-500/15 text-amber-300"
              }`}
            >
              {isLive ? t.registry.liveBadge : t.registry.fallbackBadge}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            {t.registry.subtitle} (<span className="font-mono text-sky-300">{REGISTRY_PATH}</span>)
          </p>
        </div>

        <div className="flex items-center gap-2">
          <a
            href={registryGnowebUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-sky-300 hover:bg-slate-800"
          >
            <span>Open on Onyx</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>

          <button
            type="button"
            disabled={loading}
            onClick={fetchRegistry}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            <span>{loading ? t.registry.loading : t.registry.refresh}</span>
          </button>
        </div>
      </div>

      {/* Telemetry Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: t.registry.statsBlueprints, value: snapshot.totalBlueprints, color: "text-white" },
          { label: t.registry.statsReceipts, value: snapshot.totalReceipts, color: "text-sky-300" },
          {
            label: t.registry.statsVerified,
            value: snapshot.verifiedReceipts,
            color: "text-emerald-300",
          },
          { label: t.registry.statsInert, value: snapshot.inertReceipts, color: "text-amber-300" },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-slate-800 bg-[#0b1120] p-3"
          >
            <div className="text-[11px] text-slate-400">{card.label}</div>
            <div className={`mt-1 font-mono text-xl font-bold ${card.color}`}>{card.value}</div>
          </div>
        ))}
      </div>

      {/* Blueprints */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          {t.registry.blueprintsTitle}
        </h3>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {snapshot.blueprints.map((bp) => (
            <div
              key={bp.slug}
              className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#0b1120] p-3.5 text-xs"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-white">{bp.title}</span>
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-sky-300">
                    {bp.category}
                  </span>
                </div>
                <div className="mt-1 font-mono text-[11px] text-slate-400">{bp.pkgPath}</div>
                <p className="mt-2 text-slate-300">{bp.summary}</p>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-slate-800/80 pt-2.5">
                <span className="font-mono text-[11px] text-slate-500">uses: {bp.usageCount}</span>
                {STARTER_TEMPLATES.some((tpl) => tpl.slug === bp.slug) && (
                  <button
                    type="button"
                    onClick={() => onLoadTemplate(bp.slug)}
                    className="rounded-md bg-sky-500/15 px-2.5 py-1 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/25"
                  >
                    {t.registry.loadIntoStudio}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Receipts */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          {t.registry.receiptsTitle}
        </h3>
        {snapshot.receipts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
            {t.registry.emptyReceipts}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#0b1120]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-[11px] text-slate-400">
                <tr>
                  <th className="px-3 py-2">#</th>
                  <th className="px-3 py-2">Realm Path</th>
                  <th className="px-3 py-2">Blueprint</th>
                  <th className="px-3 py-2">Tests</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {snapshot.receipts.map((rc) => (
                  <tr key={rc.id}>
                    <td className="px-3 py-2 font-mono text-slate-400">{rc.id}</td>
                    <td className="px-3 py-2 font-mono text-sky-300">{rc.realmPath}</td>
                    <td className="px-3 py-2 font-mono text-slate-300">{rc.slug}</td>
                    <td className="px-3 py-2 font-mono text-slate-300">
                      {rc.testsPassed}/{rc.testsTotal}
                    </td>
                    <td className="px-3 py-2 font-mono uppercase text-emerald-300">{rc.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
