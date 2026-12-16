import { NextRequest, NextResponse } from "next/server";
import { checkEndpointRateLimit } from "@/lib/agent/rateLimit";
import type { PackageFile } from "@/lib/gno/staticCheck";

export const maxDuration = 30;

const RUNNER_URL = (process.env.GNO_RUNNER_URL || "http://localhost:8080").replace(/\/$/, "");
const RUNNER_SECRET = (process.env.RUNNER_SHARED_SECRET || "").trim();

export async function POST(req: NextRequest) {
  try {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "local";
    const rl = checkEndpointRateLimit("preview", ip, 30);
    if (!rl.allowed) {
      return NextResponse.json(
        { success: false, error: "Too many preview requests. Please wait a moment." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds || 10) } }
      );
    }

    const body = (await req.json()) as {
      modulePath?: string;
      renderPath?: string;
      files?: PackageFile[];
    };
    const modulePath = body.modulePath || "gno.land/r/demo/workbench_app";
    const renderPath = body.renderPath ?? "";
    const files = Array.isArray(body.files) ? body.files : [];

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 22000);
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (RUNNER_SECRET) headers["X-Runner-Secret"] = RUNNER_SECRET;

      const res = await fetch(`${RUNNER_URL}/preview`, {
        method: "POST",
        headers,
        body: JSON.stringify({ modulePath, renderPath, files }),
        signal: controller.signal,
        cache: "no-store",
      }).finally(() => clearTimeout(timer));

      if (res.ok) {
        const data = await res.json();
        return NextResponse.json({
          mode: "gno-runner",
          ...data,
        });
      }
    } catch {
      // Fallback when runner container is offline.
    }

    const renderHint =
      files.find((f) => !f.name.endsWith("_test.gno") && f.body.includes("func Render("))?.name || "";

    return NextResponse.json({
      mode: "static-fallback",
      success: Boolean(renderHint),
      markdown: renderHint
        ? `> **Offline Preview Mode:** Gno Docker runner is not reachable right now. Start \`docker compose up\` to execute \`Render(${JSON.stringify(renderPath)})\` inside GnoVM.\n\nDetected \`Render()\` in \`${renderHint}\` for \`${modulePath}\`.`
        : "",
      error: renderHint ? "" : "No Render(path string) string function found.",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Preview request failed";
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}
