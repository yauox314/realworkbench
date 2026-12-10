import { NextRequest, NextResponse } from "next/server";
import { runStaticCheck, type PackageFile } from "@/lib/gno/staticCheck";

const RUNNER_URL = (process.env.GNO_RUNNER_URL || "http://localhost:8080").replace(/\/$/, "");

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { modulePath?: string; files?: PackageFile[] };
    const modulePath = body.modulePath || "gno.land/r/demo/workbench_app";
    const files = Array.isArray(body.files) ? body.files : [];

    const staticResult = runStaticCheck(modulePath, files);
    const started = Date.now();

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 14000);
      const runnerRes = await fetch(`${RUNNER_URL}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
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
