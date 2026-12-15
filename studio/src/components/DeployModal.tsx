"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, ExternalLink, Loader2, Rocket, X } from "lucide-react";
import { useI18n } from "@/lib/i18n/context";
import type { PackageFile } from "@/lib/gno/staticCheck";
import { callRealmFuncViaAdena, deployPackageViaAdena } from "@/lib/gno/adena";
import { queryOnyxAbci, type RpcTraceEvent } from "@/lib/gno/rpc";

interface DeployModalProps {
  open: boolean;
  walletAddress: string | null;
  modulePath: string;
  files: PackageFile[];
  testsPassed: number;
  testsTotal: number;
  onClose: () => void;
  onTrace: (evt: RpcTraceEvent) => void;
  onConnectWallet: () => Promise<void>;
  onDeployed?: (deployedPath: string, txHash: string) => void;
}

const ONYX_GNOWEB = (process.env.NEXT_PUBLIC_ONYX_GNOWEB || "https://onyx.testnets.gno.land").replace(
  /\/$/,
  ""
);
const REGISTRY_PATH =
  process.env.NEXT_PUBLIC_REGISTRY_PATH || "gno.land/r/g1j46hhu72j644zqayhw4g7gz3g72afnm78ts8ku/registry";

export function DeployModal({
  open,
  walletAddress,
  modulePath,
  files,
  testsPassed,
  testsTotal,
  onClose,
  onTrace,
  onConnectWallet,
  onDeployed,
}: DeployModalProps) {
  const { t } = useI18n();
  const [targetPath, setTargetPath] = useState(modulePath);
  const [depositUgnot, setDepositUgnot] = useState("5000000");
  const [deploying, setDeploying] = useState(false);
  const [checkingInert, setCheckingInert] = useState(false);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [isInert, setIsInert] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [receiptRecorded, setReceiptRecorded] = useState(false);

  useEffect(() => {
    if (open) {
      const leaf = modulePath.split("/").pop() || "workbench_app";
      const kind = modulePath.includes("/p/") ? "p" : "r";
      if (walletAddress) {
        setTargetPath(`gno.land/${kind}/${walletAddress}/${leaf}`);
      } else {
        setTargetPath(modulePath);
      }
      setTxHash(null);
      setIsInert(false);
      setError(null);
      setReceiptRecorded(false);
    }
  }, [open, modulePath, walletAddress]);

  if (!open) return null;

  const updatedFiles = files.map((f) =>
    f.name === "gnomod.toml"
      ? { ...f, body: `module = "${targetPath.trim()}"\ngno = "0.9"\n` }
      : f
  );

  const gnowebUrl = `${ONYX_GNOWEB}/${targetPath.replace(/^gno\.land\//, "")}`;

  const handleDeploy = async () => {
    if (!walletAddress) {
      await onConnectWallet();
      return;
    }
    setDeploying(true);
    setError(null);
    setIsInert(false);

    try {
      const res = await deployPackageViaAdena({
        creator: walletAddress,
        modulePath: targetPath.trim(),
        depositUgnot: depositUgnot.trim(),
        files: updatedFiles,
        onTrace,
      });
      setTxHash(res.txHash || "broadcasted");
      onDeployed?.(targetPath.trim(), res.txHash || "broadcasted");

      setCheckingInert(true);
      await new Promise((r) => setTimeout(r, 2500));
      const meta = await queryOnyxAbci("vm/qpkgmeta_json", targetPath.trim(), onTrace);
      if (meta.decodedText.toLowerCase().includes("inert")) {
        setIsInert(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Deployment failed");
    } finally {
      setDeploying(false);
      setCheckingInert(false);
    }
  };

  const handleRecordReceipt = async () => {
    if (!walletAddress || !txHash) return;
    setRecording(true);
    setError(null);
    try {
      const status = isInert ? "inert" : "verified";
      await callRealmFuncViaAdena({
        caller: walletAddress,
        pkgPath: REGISTRY_PATH,
        funcName: "RecordDeployment",
        args: [
          "guestbook-starter",
          targetPath.trim(),
          txHash,
          status,
          String(testsPassed),
          String(testsTotal),
        ],
        onTrace,
      });
      setReceiptRecorded(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record receipt");
    } finally {
      setRecording(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-xl border border-slate-800 bg-[#0b1120] p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">{t.modals.deployTitle}</h2>
            <p className="mt-1 text-xs text-slate-400">{t.modals.deployDesc}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              {t.modals.creatorLabel}
            </label>
            <div className="rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 font-mono text-xs text-slate-300">
              {walletAddress || "Not connected"}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              {t.modals.targetPathLabel}
            </label>
            <input
              type="text"
              value={targetPath}
              onChange={(e) => setTargetPath(e.target.value)}
              className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-sky-500"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              {t.modals.depositLabel}
            </label>
            <input
              type="text"
              value={depositUgnot}
              onChange={(e) => setDepositUgnot(e.target.value)}
              className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-sky-500"
            />
            <p className="mt-1 text-[11px] text-amber-300/90">{t.modals.depositHint}</p>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              {error}
            </div>
          )}

          {txHash && (
            <div className="space-y-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-200">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                <span>{t.modals.deploySuccess}</span>
              </div>
              <div className="break-all font-mono text-[11px] text-emerald-300">Tx: {txHash}</div>
              {checkingInert && (
                <div className="flex items-center gap-1.5 text-slate-300">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>{t.modals.checkingInert}</span>
                </div>
              )}
              {isInert && (
                <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/15 p-2 text-amber-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <span>{t.modals.inertDetected}</span>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <a
                  href={gnowebUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-sky-300 hover:bg-slate-800"
                >
                  <span>{t.modals.openGnoweb}</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
                {!receiptRecorded ? (
                  <button
                    type="button"
                    disabled={recording}
                    onClick={handleRecordReceipt}
                    className="inline-flex items-center gap-1 rounded-md bg-emerald-500 px-2.5 py-1.5 text-[11px] font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
                  >
                    {recording ? t.modals.recordingReceipt : t.modals.recordReceiptButton}
                  </button>
                ) : (
                  <span className="text-[11px] font-medium text-emerald-300">
                    {t.modals.receiptRecorded}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
          >
            {t.modals.close}
          </button>
          <button
            type="button"
            disabled={deploying}
            onClick={handleDeploy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
          >
            {deploying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Rocket className="h-3.5 w-3.5" />}
            <span>{deploying ? t.modals.deploying : t.modals.deployButton}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
