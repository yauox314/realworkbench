import { NextRequest } from "next/server";
import { streamText, tool } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { z } from "zod";
import { buildSystemPrompt, type AgentMode } from "@/lib/agent/prompts";
import { getLiveChainProfile } from "@/lib/agent/chainProfile";
import {
  createGeminiThoughtSignatureFetch,
  createJsonModelFailoverFetch,
} from "@/lib/agent/geminiFetch";
import { resolveModelCandidates, type AIProvider } from "@/lib/agent/modelDiscovery";
import { getSkillBundleByTagsOrIds, getSkillById, selectSkillsForRequest } from "@/lib/agent/skillEngine";
import { inferUserExpertise } from "@/lib/agent/userProfile";
import { checkTieredAgentQuota } from "@/lib/agent/rateLimit";
import { runStaticCheck, type PackageFile } from "@/lib/gno/staticCheck";
import type { Locale } from "@/lib/i18n/types";

export const maxDuration = 60;

const RUNNER_URL = (process.env.GNO_RUNNER_URL || "http://localhost:8080").replace(/\/$/, "");
const RUNNER_SECRET = (process.env.RUNNER_SHARED_SECRET || "").trim();
const ONYX_RPC = (process.env.NEXT_PUBLIC_ONYX_RPC || "https://rpc.onyx.testnets.gno.land:443").replace(
  /\/$/,
  ""
);

function getRunnerHeaders(): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (RUNNER_SECRET) {
    headers["X-Runner-Secret"] = RUNNER_SECRET;
  }
  return headers;
}

function getClientIp(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local"
  );
}

function getEffectiveApiKey(provider: AIProvider, byokKey?: string): string {
  if (byokKey) return byokKey;
  if (provider === "anthropic") return (process.env.ANTHROPIC_API_KEY || "").trim();
  if (provider === "openai") return (process.env.OPENAI_API_KEY || "").trim();
  return (process.env.GEMINI_API_KEY || "").trim();
}

async function selectModel(provider: AIProvider, requestedModel: string, byokKey?: string) {
  const apiKey = getEffectiveApiKey(provider, byokKey);
  if (!apiKey) {
    const label =
      provider === "anthropic" ? "Anthropic" : provider === "openai" ? "OpenAI" : "GEMINI_API_KEY";
    throw new Error(
      `Missing ${label} API key. Open 'AI Settings' in the top bar to paste your own key (BYOK).`
    );
  }

  const candidates = await resolveModelCandidates(provider, requestedModel, apiKey);
  const primaryModel = candidates[0];

  if (provider === "anthropic") {
    const anthropic = createAnthropic({
      apiKey,
      fetch: createJsonModelFailoverFetch("anthropic", candidates),
    });
    return { model: anthropic(primaryModel), resolvedModel: primaryModel };
  }

  if (provider === "openai") {
    const openai = createOpenAI({
      apiKey,
      fetch: createJsonModelFailoverFetch("openai", candidates),
    });
    return { model: openai(primaryModel), resolvedModel: primaryModel };
  }

  const google = createGoogleGenerativeAI({
    apiKey,
    fetch: createGeminiThoughtSignatureFetch(candidates),
  });
  return { model: google(primaryModel), resolvedModel: primaryModel };
}

async function queryOnyxDirect(abciPath: string, data: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(ONYX_RPC, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: Date.now(),
        method: "abci_query",
        params: {
          path: abciPath,
          data: Buffer.from(data, "utf8").toString("base64"),
          height: "0",
          prove: false,
        },
      }),
      signal: controller.signal,
      cache: "no-store",
    });
    const json = await res.json();
    const abci = json?.result?.response;
    if (!abci) return JSON.stringify(json);
    const rb = abci.ResponseBase;
    const rawB64 = rb?.Data || abci.Value || abci.value || abci.data || "";
    const val = rawB64 ? Buffer.from(rawB64, "base64").toString("utf8") : "";
    const hasError =
      Boolean(rb?.Error) || (abci.code !== undefined && Number(abci.code) !== 0);
    if (hasError) {
      const errMsg = rb?.Log || rb?.Error?.["@type"] || abci.log || abci.info || val;
      return `ABCI error: ${errMsg}`;
    }
    return val || "(empty)";
  } catch (err) {
    return `Onyx RPC unreachable: ${err instanceof Error ? err.message : "error"}`;
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const messages = Array.isArray(body.messages) ? body.messages : [];
    const mode: AgentMode = body.mode === "plan" ? "plan" : "build";
    const locale: Locale = body.locale === "ko" ? "ko" : "en";
    const modulePath: string =
      typeof body.modulePath === "string" && body.modulePath.trim()
        ? body.modulePath.trim()
        : "gno.land/r/demo/workbench_app";
    const workspaceFiles: PackageFile[] = Array.isArray(body.files) ? body.files : [];

    const rawProvider =
      typeof body.provider === "string" && body.provider
        ? body.provider
        : process.env.DEFAULT_AI_PROVIDER || "google";
    const provider: AIProvider =
      rawProvider === "anthropic" || rawProvider === "openai" ? rawProvider : "google";

    const requestedModel: string =
      typeof body.model === "string" && body.model
        ? body.model
        : process.env.DEFAULT_AI_MODEL || "auto";

    if (messages.length > 30) {
      return new Response(
        JSON.stringify({ error: "Conversation exceeds 30 messages. Start a New App thread to continue." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const latestMsg = messages[messages.length - 1];
    const latestContent =
      typeof latestMsg?.content === "string" ? latestMsg.content : "";
    if (latestContent.length > 6000) {
      return new Response(
        JSON.stringify({ error: "Prompt exceeds the 6,000-character limit." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    if (workspaceFiles.length > 20) {
      return new Response(
        JSON.stringify({ error: "Workspace exceeds the 20-file limit." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const byokKey = req.headers.get("x-byok-key")?.trim() || undefined;
    const walletHeader = req.headers.get("x-wallet-address")?.trim() || undefined;
    const ip = getClientIp(req);

    const quota = checkTieredAgentQuota({
      ip,
      walletAddress: walletHeader,
      hasByok: Boolean(byokKey),
    });

    if (!quota.allowed) {
      const message =
        quota.reason === "burst_cooldown"
          ? `Please wait ${quota.retryAfterSeconds ?? 3}s before sending the next prompt.`
          : quota.tier === "guest"
          ? `Guest Demo limit reached (${quota.limit}/day). Connect your Adena Wallet for 20/day free, or add your own API key in AI Settings for unlimited use.`
          : `Wallet Demo limit reached (${quota.limit}/day). Add your own Gemini, Claude, or OpenAI key in AI Settings for unlimited use.`;

      return new Response(JSON.stringify({ error: message }), {
        status: 429,
        headers: {
          "Content-Type": "application/json",
          "Retry-After": String(quota.retryAfterSeconds || 4),
          "X-Quota-Tier": quota.tier,
          "X-Quota-Remaining": String(quota.remaining),
          "X-Quota-Limit": String(quota.limit),
        },
      });
    }

    const allUserMessages = messages
      .filter((m: { role?: unknown; content?: unknown }) => m?.role === "user" && typeof m.content === "string")
      .map((m: { content: string }) => m.content);
    const recentUserMessages = allUserMessages.slice(0, -1).slice(-4);
    const userExpertise = inferUserExpertise(allUserMessages);

    const [{ model, resolvedModel }, chainProfile] = await Promise.all([
      selectModel(provider, requestedModel, byokKey),
      getLiveChainProfile(),
    ]);

    const skillPlan = await selectSkillsForRequest({
      prompt: latestContent,
      recentUserMessages,
      mode,
      hasExistingFiles: workspaceFiles.length > 0,
      chainProfile,
      userExpertise,
    });

    const system = buildSystemPrompt({
      mode,
      locale,
      modulePath,
      files: workspaceFiles,
      alwaysSkills: skillPlan.alwaysSkills,
      autoSkills: skillPlan.autoSkills,
      catalogIndex: skillPlan.catalogIndex,
      chainProfile,
      userExpertise,
    });

    const result = streamText({
      model,
      system,
      messages,
      maxRetries: 1,
      maxSteps: 10,
      tools: {
        load_skill_bundle: tool({
          description:
            "Load a coordinated bundle of Gno.land skills by tags (e.g. ['dex'], ['stablecoin'], ['grc721']) or skill IDs, automatically resolving required security and primitive dependencies in one step.",
          parameters: z.object({
            tags: z.array(z.string()).max(5).optional(),
            skillIds: z.array(z.string()).max(5).optional(),
          }),
          execute: async ({ tags, skillIds }) => {
            return await getSkillBundleByTagsOrIds({ tags, skillIds, chainProfile });
          },
        }),
        load_gno_skill: tool({
          description:
            "Load any specialized Gno.land skill guide by ID from the Dynamic Skill Catalog Index.",
          parameters: z.object({
            topic: z
              .string()
              .describe("Skill ID from the Dynamic Skill Catalog Index (e.g. golden-examples, tokens-and-banker)."),
          }),
          execute: async ({ topic }) => {
            return await getSkillById(topic, chainProfile);
          },
        }),
        inspect_onyx_realm: tool({
          description:
            "Inspect a live package or realm on Gno.land Onyx testnet (vm/qfuncs, vm/qrender, vm/qpkgmeta_json).",
          parameters: z.object({
            realmPath: z
              .string()
              .describe("Full Gno path, e.g. gno.land/r/sys/users"),
          }),
          execute: async ({ realmPath }) => {
            const clean = realmPath.trim();
            const renderTarget = clean.includes(":") ? clean : `${clean}:`;
            const [funcs, render, meta] = await Promise.all([
              queryOnyxDirect("vm/qfuncs", clean),
              queryOnyxDirect("vm/qrender", renderTarget),
              queryOnyxDirect("vm/qpkgmeta_json", clean),
            ]);
            return {
              realmPath: clean,
              exportedFunctions: funcs.slice(0, 4000),
              renderSample: render.slice(0, 2000),
              packageMeta: meta.slice(0, 1000),
            };
          },
        }),
        verify_gno_package: tool({
          description:
            "Compile and test a Gno package bundle via the Gno Verify Runner (falls back to Onyx 2026 static guardrails if offline).",
          parameters: z.object({
            modulePath: z.string(),
            files: z.array(
              z.object({
                name: z.string(),
                body: z.string(),
              })
            ),
          }),
          execute: async ({ modulePath: targetPath, files }) => {
            const staticResult = runStaticCheck(targetPath, files);
            try {
              const controller = new AbortController();
              const timer = setTimeout(() => controller.abort(), 22000);
              const res = await fetch(`${RUNNER_URL}/verify`, {
                method: "POST",
                headers: getRunnerHeaders(),
                body: JSON.stringify({ modulePath: targetPath, files }),
                signal: controller.signal,
                cache: "no-store",
              }).finally(() => clearTimeout(timer));

              if (res.ok) {
                const json = await res.json();
                return {
                  mode: "gno-runner",
                  passed: Boolean(json.passed) && staticResult.passed,
                  testsPassed: json.testsPassed ?? 0,
                  testsFailed: json.testsFailed ?? 0,
                  stdout: (json.stdout || "").slice(0, 4000),
                  stderr: (json.stderr || "").slice(0, 4000),
                  error: json.error || "",
                  staticIssues: staticResult.issues,
                };
              }
            } catch {
              // Fall back cleanly when runner is not running.
            }
            return {
              mode: "static-fallback",
              passed: staticResult.passed,
              testsPassed: 0,
              testsFailed: 0,
              staticIssues: staticResult.issues,
              note: "Gno Docker runner is offline; static guardrails evaluated.",
            };
          },
        }),
        preview_gno_render: tool({
          description:
            "Execute Render(renderPath) via the Gno runner to verify gnoweb Markdown/SVG output.",
          parameters: z.object({
            modulePath: z.string(),
            renderPath: z.string().default(""),
            files: z.array(
              z.object({
                name: z.string(),
                body: z.string(),
              })
            ),
          }),
          execute: async ({ modulePath: targetPath, renderPath, files }) => {
            try {
              const controller = new AbortController();
              const timer = setTimeout(() => controller.abort(), 22000);
              const res = await fetch(`${RUNNER_URL}/preview`, {
                method: "POST",
                headers: getRunnerHeaders(),
                body: JSON.stringify({ modulePath: targetPath, renderPath, files }),
                signal: controller.signal,
                cache: "no-store",
              }).finally(() => clearTimeout(timer));
              if (res.ok) {
                return await res.json();
              }
            } catch {
              // Ignore offline runner error.
            }
            return {
              success: false,
              mode: "static-fallback",
              error: "Gno Docker runner is offline; preview unavailable.",
            };
          },
        }),
      },
    });

    return result.toDataStreamResponse({
      headers: {
        "X-Resolved-Model": resolvedModel,
        "X-Chain-Id": chainProfile.chainId,
        "X-User-Level": userExpertise.level,
        "X-Active-Skills": skillPlan.activeSkills.map((s) => s.id).join(","),
        "X-Quota-Tier": quota.tier,
        "X-Quota-Remaining": String(quota.remaining),
        "X-Quota-Limit": String(quota.limit),
      },
      getErrorMessage: (err) => {
        console.error("[agent stream error]", err);
        return err instanceof Error ? err.message : String(err);
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Agent request failed";
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
