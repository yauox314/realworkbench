import { markModelUnhealthy, type AIProvider } from "./modelDiscovery";

const MAX_CACHE_ENTRIES = 500;
const signatureCache = new Map<string, string>();

interface GeminiFunctionCall {
  name?: string;
  args?: unknown;
}

interface GeminiPart {
  functionCall?: GeminiFunctionCall;
  thoughtSignature?: string;
  thought_signature?: string;
}

interface GeminiContent {
  parts?: GeminiPart[];
}

interface GeminiPayload {
  contents?: GeminiContent[];
  candidates?: { content?: GeminiContent }[];
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return "[" + value.map((item) => stableStringify(item)).join(",") + "]";
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return (
    "{" +
    keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(",") +
    "}"
  );
}

function makeCallKey(name: string, args: unknown): string {
  return `${name}:${stableStringify(args ?? {})}`;
}

function rememberSignature(key: string, sig: string): void {
  if (!sig) return;
  if (signatureCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = signatureCache.keys().next().value;
    if (oldest !== undefined) {
      signatureCache.delete(oldest);
    }
  }
  signatureCache.set(key, sig);
}

function extractSignaturesFromResponsePayload(payload: GeminiPayload): void {
  const candidates = payload.candidates;
  if (!Array.isArray(candidates)) return;

  for (const candidate of candidates) {
    const parts = candidate?.content?.parts;
    if (!Array.isArray(parts)) continue;
    for (const part of parts) {
      const sig = part?.thoughtSignature || part?.thought_signature;
      const fnName = part?.functionCall?.name;
      if (sig && fnName) {
        rememberSignature(makeCallKey(fnName, part.functionCall?.args), sig);
      }
    }
  }
}

function injectSignaturesIntoRequestBody(rawBody: string): string {
  try {
    const parsed = JSON.parse(rawBody) as GeminiPayload;
    if (!Array.isArray(parsed.contents)) return rawBody;

    let modified = false;
    for (const content of parsed.contents) {
      if (!Array.isArray(content?.parts)) continue;
      for (const part of content.parts) {
        if (!part?.functionCall?.name) continue;
        if (part.thoughtSignature || part.thought_signature) continue;

        const key = makeCallKey(part.functionCall.name, part.functionCall.args);
        const cached = signatureCache.get(key);
        part.thoughtSignature = cached || "skip_thought_signature_validator";
        modified = true;
      }
    }

    return modified ? JSON.stringify(parsed) : rawBody;
  } catch {
    return rawBody;
  }
}

function processSseLines(buffer: string, flushRemaining: boolean): string {
  const lines = buffer.split(/\r?\n/);
  const remainder = flushRemaining ? "" : lines.pop() ?? "";

  for (const line of lines) {
    if (!line.startsWith("data:")) continue;
    const jsonStr = line.slice(5).trim();
    if (!jsonStr || jsonStr === "[DONE]") continue;
    try {
      const payload = JSON.parse(jsonStr) as GeminiPayload;
      extractSignaturesFromResponsePayload(payload);
    } catch {
      // Ignore partial or non-JSON SSE frames.
    }
  }

  return remainder;
}

function extractGeminiModelFromUrl(urlStr: string): string | null {
  const match = urlStr.match(/\/models\/([^:/?]+):/);
  return match ? decodeURIComponent(match[1]) : null;
}

function replaceGeminiModelInUrl(urlStr: string, nextModel: string): string {
  return urlStr.replace(/\/models\/([^:/?]+):/, `/models/${encodeURIComponent(nextModel)}:`);
}

function buildInputWithUrl(input: RequestInfo | URL, nextUrl: string): RequestInfo | URL {
  if (typeof input === "string" || input instanceof URL) {
    return nextUrl;
  }
  return new Request(nextUrl, input);
}

/**
 * Wraps fetch for Google Generative AI so:
 * 1) Gemini 3.5 thoughtSignature tokens emitted during SSE tool calls are captured
 *    synchronously and re-attached on subsequent tool-result turns.
 * 2) HTTP 404 (deprecated model) or 429 (quota exhausted) automatically fails over
 *    to the next healthy discovered candidate model before streaming begins.
 */
export function createGeminiThoughtSignatureFetch(candidates: string[] = []): typeof fetch {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const baseUrl =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const isGeminiEndpoint = baseUrl.includes("generativelanguage.googleapis.com");

    let baseInit = init;
    if (isGeminiEndpoint && init && typeof init.body === "string") {
      baseInit = {
        ...init,
        body: injectSignaturesIntoRequestBody(init.body),
      };
    }

    const attemptedModel = isGeminiEndpoint ? extractGeminiModelFromUrl(baseUrl) : null;
    const queue =
      isGeminiEndpoint && attemptedModel
        ? Array.from(new Set([attemptedModel, ...candidates])).slice(0, 4)
        : [attemptedModel || ""];

    let res = await fetch(input, baseInit);

    if (isGeminiEndpoint && (res.status === 404 || res.status === 429) && queue.length > 1) {
      for (let i = 0; i < queue.length - 1; i++) {
        const failedModel = queue[i];
        const nextModel = queue[i + 1];
        if (failedModel) {
          markModelUnhealthy("google", failedModel, res.status);
        }
        // Drain failed body before retrying.
        await res.body?.cancel().catch(() => {});
        const nextUrl = replaceGeminiModelInUrl(baseUrl, nextModel);
        res = await fetch(buildInputWithUrl(input, nextUrl), baseInit);
        if (res.status !== 404 && res.status !== 429) {
          break;
        }
      }
    }

    if (!isGeminiEndpoint || !res.ok || !res.body) {
      return res;
    }

    const contentType = res.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const text = await res.text();
      try {
        extractSignaturesFromResponsePayload(JSON.parse(text) as GeminiPayload);
      } catch {
        // Ignore non-JSON body.
      }
      return new Response(text, {
        status: res.status,
        statusText: res.statusText,
        headers: res.headers,
      });
    }

    const decoder = new TextDecoder();
    let sseBuffer = "";

    const tapStream = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        sseBuffer += decoder.decode(chunk, { stream: true });
        sseBuffer = processSseLines(sseBuffer, false);
        controller.enqueue(chunk);
      },
      flush() {
        sseBuffer += decoder.decode();
        if (sseBuffer) {
          processSseLines(sseBuffer, true);
          sseBuffer = "";
        }
      },
    });

    return new Response(res.body.pipeThrough(tapStream), {
      status: res.status,
      statusText: res.statusText,
      headers: res.headers,
    });
  };
}

/**
 * Wraps fetch for JSON-body LLM providers (Anthropic / OpenAI) so HTTP 404 or 429
 * automatically marks the failing model unhealthy and fails over across candidates.
 */
export function createJsonModelFailoverFetch(
  provider: Exclude<AIProvider, "google">,
  candidates: string[]
): typeof fetch {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    let res = await fetch(input, init);
    if ((res.status !== 404 && res.status !== 429) || !init || typeof init.body !== "string") {
      return res;
    }

    let parsedBody: Record<string, unknown>;
    try {
      parsedBody = JSON.parse(init.body) as Record<string, unknown>;
    } catch {
      return res;
    }

    const initialModel = typeof parsedBody.model === "string" ? parsedBody.model : "";
    const queue = Array.from(new Set([initialModel, ...candidates].filter(Boolean))).slice(0, 4);

    for (let i = 0; i < queue.length - 1; i++) {
      const failedModel = queue[i];
      const nextModel = queue[i + 1];
      if (failedModel) {
        markModelUnhealthy(provider, failedModel, res.status);
      }
      await res.body?.cancel().catch(() => {});
      const nextInit: RequestInit = {
        ...init,
        body: JSON.stringify({ ...parsedBody, model: nextModel }),
      };
      res = await fetch(input, nextInit);
      if (res.status !== 404 && res.status !== 429) {
        break;
      }
    }

    return res;
  };
}
