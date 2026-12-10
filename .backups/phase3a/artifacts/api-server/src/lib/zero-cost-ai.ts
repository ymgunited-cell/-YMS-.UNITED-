/**
 * Zero-cost AI gate for YMS AI.
 *
 * Unblocked for verified zero-cost & free-tier AI engines:
 * - Gemini (`gemini-4-hydrogen`) when `GEMINI_API_KEY` is configured on server
 * - Free-local OpenAI-compatible runtime (`YMS_AI_PROVIDER=free-local` + `YMS_LOCAL_AI_BASE_URL`)
 * - Healthy `ai-inference` zero-cost worker registered in YMS Cloud Provider Pool
 *
 * Paid OpenAI remains blocked by default unless explicitly opted in (`YMS_ALLOW_PAID_AI=true`).
 * Never fabricates model responses when no live key/worker is attached.
 */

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

  // Paid OpenAI is blocked unless explicitly allowed by operator override.
  if (provider === "openai" || provider === "paid") {
    if (allowPaid && env.AI_INTEGRATIONS_OPENAI_API_KEY && env.AI_INTEGRATIONS_OPENAI_BASE_URL) {
      return {
        allowed: true,
        provider: "openai",
        model: "gpt-5.1",
        baseUrl: env.AI_INTEGRATIONS_OPENAI_BASE_URL,
      };
    }
    return {
      allowed: false,
      status: 503,
      error:
        "AI features are unavailable under the zero-cost policy. Paid providers are not enabled.",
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
    return {
      allowed: true,
      provider: "free-local",
      model: localModel,
      baseUrl: localBase.replace(/\/+$/, ""),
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

  // Auto mode (default — unblocked whenever Gemini, free-local, or free Cloud AI worker is ready)
  if (geminiKey) {
    return {
      allowed: true,
      provider: "gemini",
      model: "gemini-4-hydrogen",
    };
  }

  if (localBase) {
    return {
      allowed: true,
      provider: "free-local",
      model: localModel,
      baseUrl: localBase.replace(/\/+$/, ""),
    };
  }

  if (opts.cloudWorkerUrl) {
    return {
      allowed: true,
      provider: "cloud-worker",
      model: "yms-cloud-ai-worker",
      baseUrl: opts.cloudWorkerUrl.replace(/\/+$/, ""),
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
 * Express-friendly helper: if no free/configured AI engine is ready, writes JSON 503 and returns false.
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
