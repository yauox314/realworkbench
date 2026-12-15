import type { PackageFile } from "./staticCheck";
import type { RpcTraceEvent } from "./rpc";

export interface AdenaAccount {
  address: string;
  coins?: string;
  chainId?: string;
}

interface AdenaProvider {
  AddEstablish: (name: string) => Promise<{ code: number; status: string; message?: string }>;
  GetAccount: () => Promise<{ code: number; status: string; data?: AdenaAccount; message?: string }>;
  SwitchNetwork?: (chainId: string) => Promise<{ code: number; status: string; message?: string }>;
  DoContract: (params: {
    messages: { type: string; value: Record<string, unknown> }[];
    gasFee?: number;
    gasWanted?: number;
    memo?: string;
  }) => Promise<{ code: number; status: string; data?: { hash?: string }; message?: string }>;
}

declare global {
  interface Window {
    adena?: AdenaProvider;
  }
}

export function isAdenaInstalled(): boolean {
  return typeof window !== "undefined" && Boolean(window.adena);
}

export async function connectAdenaWallet(chainId = "onyx-1"): Promise<AdenaAccount> {
  if (!window.adena) {
    throw new Error("Adena Wallet extension is not installed.");
  }

  await window.adena.AddEstablish("RealmWorkbench");
  if (window.adena.SwitchNetwork) {
    try {
      await window.adena.SwitchNetwork(chainId);
    } catch {
      // Some Adena builds throw when already on the requested network.
    }
  }

  const acc = await window.adena.GetAccount();
  if (!acc.data?.address) {
    throw new Error(acc.message || "Failed to read Adena account.");
  }
  return acc.data;
}

export async function deployPackageViaAdena(params: {
  creator: string;
  modulePath: string;
  depositUgnot: string;
  files: PackageFile[];
  onTrace?: (evt: RpcTraceEvent) => void;
}): Promise<{ txHash: string }> {
  if (!window.adena) {
    throw new Error("Adena Wallet extension is not installed.");
  }

  const deployableFiles = params.files
    .filter((f) => !f.name.endsWith("_test.gno") && !f.name.endsWith("_filetest.gno"))
    .slice()
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const declaredPkg = deployableFiles
    .filter((f) => f.name.endsWith(".gno"))
    .map((f) => f.body.match(/^\s*package\s+([a-z][a-z0-9_]*)/m)?.[1])
    .find(Boolean);
  const pkgName = declaredPkg || params.modulePath.split("/").pop() || "realm";
  const maxDeposit =
    params.depositUgnot && Number(params.depositUgnot) > 0
      ? `${params.depositUgnot.trim()}ugnot`
      : "";
  const started = performance.now();

  const res = await window.adena.DoContract({
    messages: [
      {
        type: "/vm.m_addpkg",
        value: {
          creator: params.creator,
          package: {
            name: pkgName,
            path: params.modulePath,
            files: deployableFiles.map((f) => ({ name: f.name, body: f.body })),
          },
          send: "",
          max_deposit: maxDeposit,
        },
      },
    ],
    gasFee: 1_000_000,
    gasWanted: 15_000_000,
    memo: "Deployed via RealmWorkbench",
  });

  const latencyMs = Math.round(performance.now() - started);
  const ok = res.code === 0 || res.status === "success";
  const txHash = res.data?.hash || "";

  params.onTrace?.({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toLocaleTimeString(),
    kind: "adena_tx",
    method: "/vm.m_addpkg",
    target: params.modulePath,
    status: ok ? "ok" : "error",
    latencyMs,
    summary: ok ? `Broadcast tx: ${txHash || "submitted"}` : res.message || "Deployment rejected",
    raw: JSON.stringify(res, null, 2),
  });

  if (!ok) {
    throw new Error(res.message || "Adena deployment transaction failed.");
  }

  return { txHash };
}

export async function callRealmFuncViaAdena(params: {
  caller: string;
  pkgPath: string;
  funcName: string;
  args: string[];
  sendUgnot?: string;
  onTrace?: (evt: RpcTraceEvent) => void;
}): Promise<{ txHash: string }> {
  if (!window.adena) {
    throw new Error("Adena Wallet extension is not installed.");
  }

  const started = performance.now();
  const send = params.sendUgnot && Number(params.sendUgnot) > 0 ? `${params.sendUgnot.trim()}ugnot` : "";

  const res = await window.adena.DoContract({
    messages: [
      {
        type: "/vm.m_call",
        value: {
          caller: params.caller,
          send,
          pkg_path: params.pkgPath,
          func: params.funcName,
          args: params.args,
        },
      },
    ],
    gasFee: 1_000_000,
    gasWanted: 5_000_000,
    memo: `RealmWorkbench call ${params.funcName}`,
  });

  const latencyMs = Math.round(performance.now() - started);
  const ok = res.code === 0 || res.status === "success";
  const txHash = res.data?.hash || "";

  params.onTrace?.({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toLocaleTimeString(),
    kind: "adena_tx",
    method: `/vm.m_call (${params.funcName})`,
    target: params.pkgPath,
    status: ok ? "ok" : "error",
    latencyMs,
    summary: ok ? `Broadcast tx: ${txHash || "submitted"}` : res.message || "Call rejected",
    raw: JSON.stringify(res, null, 2),
  });

  if (!ok) {
    throw new Error(res.message || "Adena function call failed.");
  }

  return { txHash };
}
