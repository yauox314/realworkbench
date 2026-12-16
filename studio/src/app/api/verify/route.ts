import { NextRequest, NextResponse } from "next/server";
import { checkEndpointRateLimit } from "@/lib/agent/rateLimit";
import { runStaticCheck, type PackageFile } from "@/lib/gno/staticCheck";

export const maxDuration = 30;

const RUNNER_URL = (process.env.GNO_RUNNER_URL || "http://localhost:8080").replace(/\/$/, "");
const RUNNER_SECRET = (process.env.RUNNER_SHARED_SECRET || "").trim();

export async function POST(req: NextRequest) {
  try {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "local";
    const rl = checkEndpointRateLimit("verify", ip, 30);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many verification requests. Please wait a moment." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds || 10) } }
      );
    }

    const body = (await req.json()) as { modulePath?: string; files?: PackageFile[] };
    const modulePath = body.modulePath || "gno.land/r/demo/workbench_app";
    const files = Array.isArray(body.files) ? body.files : [];

    const staticResult = runStaticCheck(modulePath, files);
    const started = Date.now();

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 22000);
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (RUNNER_SECRET) headers["X-Runner-Secret"] = RUNNER_SECRET;

      const runnerRes = await fetch(`${RUNNER_URL}/verify`, {
        method: "POST",
        headers,
        body: JSON.stringify({ modulePath, files }),
        signal: controller.signal,
        cache: "no-store",
      }).finally(() => clearTimeout(timer));

      if (runnerRes.ok) {
        const runnerJson = await runnerRes.json();
        return NextResponse.json({
          mode: "gno-runner",
          passed: Boolean(runnerJson.passed) && staticResult.passed,
          testsPassed: Number(runnerJson.testsPassed ?? 0),
          testsFailed: Number(runnerJson.testsFailed ?? 0),
          durationMs: Number(runnerJson.durationMs ?? Date.now() - started),
          stdout: runnerJson.stdout || "",
          stderr: runnerJson.stderr || "",
          error: runnerJson.error || "",
          staticCheck: staticResult,
        });
      }
    } catch {
      // Runner unavailable: degrade cleanly to TypeScript static guardrails.
    }

    return NextResponse.json({
      mode: "static-fallback",
      passed: staticResult.passed,
      testsPassed: 0,
      testsFailed: 0,
      durationMs: Date.now() - started,
      stdout: "",
      stderr: "",
      error: "Gno Docker runner is offline; executed Onyx 2026 TypeScript static guardrails.",
      staticCheck: staticResult,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Verification request failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
