/**
 * Zero-cost AI gate for YMS AI.
 *
 * Unblocked for verified zero-cost & free-tier AI engines (chat & planning):
 * - Gemini (`gemini-4-hydrogen`) when `GEMINI_API_KEY` is configured on server
 * - Free-local OpenAI-compatible runtime (`YMS_AI_PROVIDER=free-local` + `YMS_LOCAL_AI_BASE_URL` on approved dev loopback or HTTPS)
 * - Healthy `ai-inference` zero-cost worker registered by the authenticated owner in YMS Cloud Provider Pool
 *
 * Paid OpenAI routes (`gpt-image-1`, `gpt-4o`, or `provider=openai|paid`) remain strictly blocked
 * unless `YMS_ALLOW_PAID_AI=true` AND OpenAI integration credentials are present AND paid mode is permitted.
 * Having `GEMINI_API_KEY` or `YMS_LOCAL_AI_BASE_URL` NEVER authorizes paid OpenAI endpoints.
 */
import net from "node:net";
import { isLoopbackIp, isPrivateOrReservedIp } from "@workspace/yms-cloud";

export type ZeroCostDecision =
  | {
      allowed: true;
      provider: "gemini" | "free-local" | "cloud-worker" | "openai";
      model: string;
      baseUrl?: string;
    }
  | {
      allowed: false;
      status: 503;
      error: string;
      code: "AI_UNAVAILABLE_ZERO_COST" | "AI_KEY_OR_WORKER_REQUIRED";
    };

export interface ZeroCostAiCheckOptions {
  cloudWorkerUrl?: string | null;
  targetKind?: "chat" | "paid-openai";
  model?: string;
}

const LOOPBACK_HOSTS = new Set(["localhost", "localhost.localdomain"]);
const BLOCKED_AI_HOSTS = new Set([
  "metadata.google.internal",
  "metadata",
  "metadata.goog",
  "instance-data",
  "169.254.169.254",
  "100.100.100.200",
]);

export function validateAiEndpointUrlSync(
  rawUrl: string,
  env: Record<string, string | undefined> = process.env,
  opts: { allowDevLoopbackHttp?: boolean } = {},
): { ok: true; normalizedUrl: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed || /[\s\r\n\0]/.test(trimmed)) {
    return { ok: false, error: "Invalid AI endpoint URL syntax" };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "Invalid AI endpoint URL syntax" };
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, error: "Only HTTPS (or approved dev loopback HTTP) URLs are allowed" };
  }

  if (parsed.username || parsed.password || parsed.hash) {
    return { ok: false, error: "Credentials and fragments are not permitted in AI endpoint URLs" };
  }

  const isProd = env.NODE_ENV === "production";
  const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const isIp = net.isIP(host) !== 0;
  const isLoopback = LOOPBACK_HOSTS.has(host) || (isIp && isLoopbackIp(host));
  const allowDevLoopback = !isProd && (opts.allowDevLoopbackHttp ?? true);

  if (parsed.protocol === "http:") {
    if (isProd) {
      return {
        ok: false,
        error: "Plaintext HTTP AI endpoints are rejected in production; HTTPS is required",
      };
    }
    if (!allowDevLoopback || !isLoopback) {
      return {
        ok: false,
        error: "Plaintext HTTP AI endpoints are restricted strictly to local development loopback addresses",
      };
    }
  }

  if (
    BLOCKED_AI_HOSTS.has(host) ||
    host.endsWith(".internal") ||
    host.endsWith(".local")
  ) {
    return { ok: false, error: "AI destination host is blocked by SSRF policy" };
  }

  if (isIp) {
    if (!(allowDevLoopback && isLoopback) && isPrivateOrReservedIp(host)) {
      return {
        ok: false,
        error: "Private or reserved IP AI endpoints are blocked by SSRF policy",
      };
    }
  } else if (isLoopback && !allowDevLoopback) {
    return { ok: false, error: "Loopback AI endpoint is not enabled in this environment" };
  }

  return { ok: true, normalizedUrl: parsed.toString().replace(/\/+$/, "") };
}

export function evaluateZeroCostAi(
  env: Record<string, string | undefined> = process.env,
  opts: ZeroCostAiCheckOptions = {},
): ZeroCostDecision {
  const provider = (env.YMS_AI_PROVIDER || "auto").trim().toLowerCase();
  const geminiKey = (env.GEMINI_API_KEY || "").trim();
  const localBase = (env.YMS_LOCAL_AI_BASE_URL || "").trim();
  const localModel = (env.YMS_LOCAL_AI_MODEL || "llama3.1").trim();
  const allowPaid = (env.YMS_ALLOW_PAID_AI || "").trim().toLowerCase() === "true";
  const targetKind = opts.targetKind ?? "chat";

  // Paid OpenAI routes (e.g. gpt-image-1, gpt-4o) must NEVER be authorized by Gemini or free-local settings.
  if (targetKind === "paid-openai" || provider === "openai" || provider === "paid") {
    if (
      allowPaid &&
      provider !== "gemini" &&
      provider !== "free-local" &&
      env.AI_INTEGRATIONS_OPENAI_API_KEY?.trim() &&
      env.AI_INTEGRATIONS_OPENAI_BASE_URL?.trim()
    ) {
      const baseCheck = validateAiEndpointUrlSync(
        env.AI_INTEGRATIONS_OPENAI_BASE_URL,
        env,
        { allowDevLoopbackHttp: env.NODE_ENV !== "production" },
      );
      if (!baseCheck.ok) {
        return {
          allowed: false,
          status: 503,
          error: baseCheck.error,
          code: "AI_UNAVAILABLE_ZERO_COST",
        };
      }
      return {
        allowed: true,
        provider: "openai",
        model: opts.model ?? "gpt-5.1",
        baseUrl: baseCheck.normalizedUrl,
      };
    }
    return {
      allowed: false,
      status: 503,
      error:
        "Paid AI operations are unavailable under the zero-cost policy. Explicitly set YMS_ALLOW_PAID_AI=true with authorized credentials to enable paid routes.",
      code: "AI_UNAVAILABLE_ZERO_COST",
    };
  }

  if (provider === "free-local") {
    if (!localBase) {
      return {
        allowed: false,
        status: 503,
        error:
          "YMS AI: تم اختيار free-local ولكن متغير YMS_LOCAL_AI_BASE_URL غير مضبوط.",
        code: "AI_UNAVAILABLE_ZERO_COST",
      };
    }
    const check = validateAiEndpointUrlSync(localBase, env, {
      allowDevLoopbackHttp: env.NODE_ENV !== "production",
    });
    if (!check.ok) {
      return {
        allowed: false,
        status: 503,
        error: check.error,
        code: "AI_UNAVAILABLE_ZERO_COST",
      };
    }
    return {
      allowed: true,
      provider: "free-local",
      model: localModel,
      baseUrl: check.normalizedUrl,
    };
  }

  if (provider === "gemini") {
    if (!geminiKey) {
      return {
        allowed: false,
        status: 503,
        error:
          "YMS AI: خدمة النموذج التوليدي Gemini غير مفعّلة حالياً على الخادم.",
        code: "AI_KEY_OR_WORKER_REQUIRED",
      };
    }
    return {
      allowed: true,
      provider: "gemini",
      model: "gemini-4-hydrogen",
    };
  }

  // Auto mode (default for chat/orchestration — unblocked whenever Gemini, free-local, or owner's Cloud AI worker is ready)
  if (geminiKey) {
    return {
      allowed: true,
      provider: "gemini",
      model: "gemini-4-hydrogen",
    };
  }

  if (localBase) {
    const check = validateAiEndpointUrlSync(localBase, env, {
      allowDevLoopbackHttp: env.NODE_ENV !== "production",
    });
    if (!check.ok) {
      return {
        allowed: false,
        status: 503,
        error: check.error,
        code: "AI_UNAVAILABLE_ZERO_COST",
      };
    }
    return {
      allowed: true,
      provider: "free-local",
      model: localModel,
      baseUrl: check.normalizedUrl,
    };
  }

  if (opts.cloudWorkerUrl) {
    const workerCheck = validateAiEndpointUrlSync(opts.cloudWorkerUrl, env, {
      allowDevLoopbackHttp:
        env.NODE_ENV !== "production" &&
        env.YMS_CLOUD_ALLOW_LOCAL_WORKERS === "true",
    });
    if (!workerCheck.ok) {
      return {
        allowed: false,
        status: 503,
        error: workerCheck.error,
        code: "AI_UNAVAILABLE_ZERO_COST",
      };
    }
    return {
      allowed: true,
      provider: "cloud-worker",
      model: "yms-cloud-ai-worker",
      baseUrl: workerCheck.normalizedUrl,
    };
  }

  return {
    allowed: false,
    status: 503,
    error:
      "منظم YMS AI يعمل بالنواة المدمجة، بينما تتطلب المحادثة التوليدية تفعيل مزوّد استدلال نشط أو خادم ذكاء اصطناعي مجاني.",
    code: "AI_KEY_OR_WORKER_REQUIRED",
  };
}

/**
 * Express-friendly helper: if zero-cost policy denies the operation, writes JSON 503 and returns false.
 */
export function ensureZeroCostAiAllowed(
  res: {
    status: (code: number) => { json: (body: unknown) => void };
  },
  opts: ZeroCostAiCheckOptions = {},
): boolean {
  const decision = evaluateZeroCostAi(process.env, opts);
  if (decision.allowed) return true;
  res.status(decision.status).json({
    error: decision.error,
    code: decision.code,
  });
  return false;
}
