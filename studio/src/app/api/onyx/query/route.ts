import { NextRequest, NextResponse } from "next/server";
import { checkEndpointRateLimit } from "@/lib/agent/rateLimit";

const DEFAULT_ONYX_RPC = process.env.NEXT_PUBLIC_ONYX_RPC || "https://rpc.onyx.testnets.gno.land:443";

function encodeBase64Utf8(input: string): string {
  return Buffer.from(input, "utf8").toString("base64");
}

function decodeBase64Utf8(b64: string | null | undefined): string {
  if (!b64) return "";
  try {
    return Buffer.from(b64, "base64").toString("utf8");
  } catch {
    return "";
  }
}

export async function POST(req: NextRequest) {
  try {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "local";
    const rl = checkEndpointRateLimit("onyx_query", ip, 60);
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: "Too many Onyx RPC queries. Please wait a moment." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds || 10) } }
      );
    }

    const body = (await req.json()) as { path?: string; data?: string; rpcUrl?: string };
    const queryPath = (body.path || "").trim();
    const queryData = body.data ?? "";

    if (!queryPath) {
      return NextResponse.json({ ok: false, error: "Missing ABCI query path." }, { status: 400 });
    }

    const rpcEndpoint = (body.rpcUrl || DEFAULT_ONYX_RPC).replace(/\/$/, "");
    const payload = {
      jsonrpc: "2.0",
      id: Date.now(),
      method: "abci_query",
      params: {
        path: queryPath,
        data: encodeBase64Utf8(queryData),
        height: "0",
        prove: false,
      },
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);

    const rpcRes = await fetch(rpcEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
      cache: "no-store",
    }).finally(() => clearTimeout(timer));

    if (!rpcRes.ok) {
      return NextResponse.json(
        { ok: false, error: `Onyx RPC returned HTTP ${rpcRes.status}` },
        { status: 502 }
      );
    }

    const rpcJson = await rpcRes.json();
    const abci = rpcJson?.result?.response;
    if (!abci) {
      return NextResponse.json({
        ok: false,
        error: rpcJson?.error?.message || "Unexpected JSON-RPC response from Onyx.",
        raw: rpcJson,
      });
    }

    const rb = abci.ResponseBase;
    const hasError =
      Boolean(rb?.Error) || (abci.code !== undefined && Number(abci.code) !== 0);
    const decodedText =
      decodeBase64Utf8(rb?.Data) ||
      decodeBase64Utf8(abci.Value) ||
      decodeBase64Utf8(abci.value) ||
      decodeBase64Utf8(abci.data) ||
      "";
    const height = abci.Height || abci.height || undefined;

    if (hasError) {
      const errorMsg =
        rb?.Log ||
        rb?.Error?.["@type"] ||
        abci.log ||
        abci.info ||
        `ABCI error code ${abci.code ?? "unknown"}`;
      return NextResponse.json({
        ok: false,
        code: abci.code ?? 1,
        height,
        decodedText,
        error: errorMsg,
      });
    }

    return NextResponse.json({
      ok: true,
      code: 0,
      height,
      decodedText,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Onyx RPC query failed";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
