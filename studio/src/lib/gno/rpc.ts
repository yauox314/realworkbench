export interface RpcTraceEvent {
  id: string;
  timestamp: string;
  kind: "abci_query" | "adena_tx" | "runner";
  method: string;
  target: string;
  status: "ok" | "error" | "inert";
  latencyMs: number;
  summary: string;
  raw?: string;
}

export interface ExportedFuncParam {
  Name: string;
  Type: string;
}

export interface ExportedFunc {
  FuncName: string;
  Params: ExportedFuncParam[];
  Results: ExportedFuncParam[];
}

export interface PkgMetaInfo {
  status?: string;
  inert?: boolean;
  raw?: unknown;
}

export interface RealmInspection {
  realmPath: string;
  funcs: ExportedFunc[];
  renderMarkdown: string;
  pkgMeta: PkgMetaInfo;
  isInert: boolean;
  height?: string;
  error?: string;
}

export async function queryOnyxAbci(
  path: string,
  data: string,
  onTrace?: (evt: RpcTraceEvent) => void
): Promise<{ ok: boolean; decodedText: string; height?: string; error?: string; latencyMs: number }> {
  const started = performance.now();
  try {
    const res = await fetch("/api/onyx/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path, data }),
    });
    const json = await res.json();
    const latencyMs = Math.round(performance.now() - started);

    const ok = Boolean(json.ok);
    const decodedText = typeof json.decodedText === "string" ? json.decodedText : "";
    const error = typeof json.error === "string" ? json.error : undefined;

    onTrace?.({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toLocaleTimeString(),
      kind: "abci_query",
      method: path,
      target: data,
      status: ok ? (decodedText.toLowerCase().includes("inert") ? "inert" : "ok") : "error",
      latencyMs,
      summary: ok ? decodedText.slice(0, 260) || "(empty response)" : error || "Query failed",
      raw: decodedText || error,
    });

    return { ok, decodedText, height: json.height, error, latencyMs };
  } catch (err) {
    const latencyMs = Math.round(performance.now() - started);
    const msg = err instanceof Error ? err.message : "Network error";
    onTrace?.({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toLocaleTimeString(),
      kind: "abci_query",
      method: path,
      target: data,
      status: "error",
      latencyMs,
      summary: msg,
    });
    return { ok: false, decodedText: "", error: msg, latencyMs };
  }
}

export function isRealmCapabilityParam(p: ExportedFuncParam): boolean {
  return (
    p.Type === "realm" ||
    (p.Type.includes(".seal func()") && p.Type.includes("Previous func()"))
  );
}

export function parseQFuncs(raw: string): ExportedFunc[] {
  if (!raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.FuncName === "string")
      .map((item) => ({
        FuncName: item.FuncName,
        Params: Array.isArray(item.Params) ? item.Params : [],
        Results: Array.isArray(item.Results) ? item.Results : [],
      }));
  } catch {
    return [];
  }
}

export async function inspectOnyxRealm(
  realmPath: string,
  onTrace?: (evt: RpcTraceEvent) => void
): Promise<RealmInspection> {
  const cleanPath = realmPath.trim();
  const renderTarget = cleanPath.includes(":") ? cleanPath : `${cleanPath}:`;
  const [funcsRes, renderRes, metaRes] = await Promise.all([
    queryOnyxAbci("vm/qfuncs", cleanPath, onTrace),
    queryOnyxAbci("vm/qrender", renderTarget, onTrace),
    queryOnyxAbci("vm/qpkgmeta_json", cleanPath, onTrace),
  ]);

  const funcs = funcsRes.ok ? parseQFuncs(funcsRes.decodedText) : [];
  let pkgMeta: PkgMetaInfo = {};
  let isInert = false;

  if (metaRes.ok && metaRes.decodedText.trim()) {
    try {
      const parsed = JSON.parse(metaRes.decodedText);
      pkgMeta = {
        status: typeof parsed.Status === "string" ? parsed.Status : typeof parsed.status === "string" ? parsed.status : undefined,
        inert: Boolean(parsed.Inert ?? parsed.inert),
        raw: parsed,
      };
      const metaStr = metaRes.decodedText.toLowerCase();
      isInert = Boolean(pkgMeta.inert) || pkgMeta.status?.toLowerCase() === "inert" || metaStr.includes("\"inert\"");
    } catch {
      pkgMeta = { raw: metaRes.decodedText };
      isInert = metaRes.decodedText.toLowerCase().includes("inert");
    }
  }

  return {
    realmPath: cleanPath,
    funcs,
    renderMarkdown: renderRes.ok ? renderRes.decodedText : "",
    pkgMeta,
    isInert,
    height: renderRes.height || funcsRes.height,
    error: !funcsRes.ok && !renderRes.ok ? funcsRes.error || renderRes.error : undefined,
  };
}
