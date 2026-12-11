import { NextRequest, NextResponse } from "next/server";
import { discoverModels, type AIProvider } from "@/lib/agent/modelDiscovery";

function getServerKey(provider: AIProvider): string | undefined {
  if (provider === "anthropic") return process.env.ANTHROPIC_API_KEY;
  if (provider === "openai") return process.env.OPENAI_API_KEY;
  return process.env.GEMINI_API_KEY;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      provider?: string;
      forceRefresh?: boolean;
    };

    const provider: AIProvider =
      body.provider === "anthropic" || body.provider === "openai" ? body.provider : "google";
    const byokKey = req.headers.get("x-byok-key")?.trim();
    const apiKey = byokKey || getServerKey(provider);

    const discovery = await discoverModels(provider, apiKey, Boolean(body.forceRefresh));
    return NextResponse.json({
      ...discovery,
      defaultModel: "auto",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to discover models";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
