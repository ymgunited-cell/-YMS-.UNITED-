import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import {
  getCloudPlatform,
  openSecureOutboundStream,
  OutboundSecurityError,
  secureOutboundRequest,
  type CloudProject,
  type CloudSession,
  type EndpointValidationOptions,
  type ProviderRecord,
  type ScheduleDecision,
  type YmsAiModelPlanner,
  type YmsAiPlanProposal,
  type YmsAiSiteProposal,
} from "@workspace/yms-cloud";
import { evaluateZeroCostAi, type ZeroCostDecision } from "./zero-cost-ai";

export interface YmsAiEngineStatus {
  orchestratedBy: "YMS AI";
  enabled: boolean;
  blockedDisabledRemoved: true;
  activeProvider: "gemini" | "free-local" | "cloud-worker" | "yms-neural-core";
  activeModel: string;
  llmConnected: boolean;
  zeroCostEnforced: boolean;
  lastError?: string | null;
  message: string;
}

function findHealthyCloudAiWorkerUrl(ownerUserId?: string): string | null {
  if (!ownerUserId) return null;
  try {
    const cloud = getCloudPlatform();
    return cloud.providers.findHealthyWorkerUrlForUser(
      ownerUserId,
      "ai-inference",
    );
  } catch {
    return null;
  }
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || "")
    .trim()
    .replace(/^["']|["']$/g, "");
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function buildOpenAiCompatUrl(baseUrl: string, suffix: string): string {
  const trimmed = baseUrl.replace(/\/+$/, "");
  if (trimmed.endsWith("/v1")) {
    return `${trimmed}${suffix}`;
  }
  return `${trimmed}/v1${suffix}`;
}

function validationOptsForProvider(
  provider: "gemini" | "free-local" | "cloud-worker" | "openai",
): EndpointValidationOptions {
  const isProd = process.env.NODE_ENV === "production";
  if (provider === "free-local") {
    return {
      isProduction: isProd,
      allowLocalDev: !isProd,
    };
  }
  return {
    isProduction: isProd,
    allowLocalDev: !isProd && process.env.YMS_CLOUD_ALLOW_LOCAL_WORKERS === "true",
  };
}

function sanitizeErrorMessage(raw: string): string {
  // Redact potential key/token substrings so errors or status endpoints never leak credentials.
  return raw
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, "[REDACTED_KEY]")
    .replace(/sk-[0-9A-Za-z_-]{10,}/g, "[REDACTED_TOKEN]")
    .replace(/Bearer\s+[0-9A-Za-z._-]+/gi, "Bearer [REDACTED]");
}

async function generateJsonWithGemini<T>(
  prompt: string,
  systemInstruction: string,
  responseSchema: Record<string, unknown>,
): Promise<T | null> {
  const ai = getGeminiClient();
  if (!ai) return null;

  const response = await ai.models.generateContent({
    model: "gemini-4-hydrogen",
    contents: prompt,
    config: {
      systemInstruction,
      responseMimeType: "application/json",
      responseSchema,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const raw = (response.text ?? "").trim();
  if (!raw) return null;
  return JSON.parse(raw) as T;
}

async function generateJsonWithOpenAiCompat<T>(
  baseUrl: string,
  model: string,
  prompt: string,
  systemInstruction: string,
  validation: EndpointValidationOptions,
): Promise<T | null> {
  try {
    const res = await secureOutboundRequest(
      buildOpenAiCompatUrl(baseUrl, "/chat/completions"),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: `${systemInstruction}\nReturn ONLY valid JSON.` },
            { role: "user", content: prompt },
          ],
          response_format: { type: "json_object" },
        }),
        timeoutMs: 12_000,
        maxBytes: 1_048_576,
        validation,
      },
    );
    if (!res.ok) return null;
    const data = JSON.parse(res.bodyText) as {
      choices?: { message?: { content?: string } }[];
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) return null;
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export class YmsAiUpstreamError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "YmsAiUpstreamError";
    this.status = status;
    this.code = code;
  }
}

function isKeyAuthFailure(msg: string): boolean {
  return (
    msg.includes("API_KEY_INVALID") ||
    msg.includes("PERMISSION_DENIED") ||
    msg.includes("API key not valid")
  );
}

function classifyUpstreamError(err: unknown): YmsAiUpstreamError {
  if (err instanceof YmsAiUpstreamError) return err;
  if (err instanceof OutboundSecurityError) {
    const status = err.code === "SSRF_BLOCKED" || err.code === "REDIRECT_BLOCKED" ? 403 : 502;
    return new YmsAiUpstreamError(status, err.code, err.message);
  }
  const rawMsg = sanitizeErrorMessage(
    err instanceof Error ? err.message : String(err),
  );
  if (isKeyAuthFailure(rawMsg)) {
    return new YmsAiUpstreamError(
      503,
      "AI_AUTH_ERROR",
      "تعذّر الاتصال بخدمة الذكاء الاصطناعي التوليدي حالياً بسبب رفض المصادقة من المزوّد الخارجي.",
    );
  }
  if (rawMsg.includes("RESOURCE_EXHAUSTED") || rawMsg.includes("429")) {
    return new YmsAiUpstreamError(
      429,
      "AI_QUOTA_EXCEEDED",
      "تم بلوغ الحد الأقصى لحصة الطلبات الحالية لدى مزوّد الذكاء الاصطناعي. يرجى المحاولة بعد قليل.",
    );
  }
  if (rawMsg.includes("NOT_FOUND")) {
    return new YmsAiUpstreamError(
      502,
      "AI_MODEL_NOT_FOUND",
      "النموذج التوليدي المطلوب غير متاح حالياً لدى المزوّد.",
    );
  }
  return new YmsAiUpstreamError(502, "AI_UPSTREAM_ERROR", "تعذّر الاتصال بمزوّد الذكاء الاصطناعي.");
}

export class YmsAiEngine {
  private lastError: string | null = null;

  resolveDecision(ownerUserId?: string): ZeroCostDecision {
    const cloudWorkerUrl = findHealthyCloudAiWorkerUrl(ownerUserId);
    return evaluateZeroCostAi(process.env, { cloudWorkerUrl, targetKind: "chat" });
  }

  private hasGeminiKeyError(decision: ZeroCostDecision): boolean {
    return (
      decision.allowed &&
      decision.provider === "gemini" &&
      Boolean(this.lastError) &&
      isKeyAuthFailure(this.lastError!)
    );
  }

  getStatus(ownerUserId?: string): YmsAiEngineStatus {
    const decision = this.resolveDecision(ownerUserId);
    const hasKeyError = this.hasGeminiKeyError(decision);

    if (decision.allowed && !hasKeyError) {
      return {
        orchestratedBy: "YMS AI",
        enabled: true,
        blockedDisabledRemoved: true,
        activeProvider: decision.provider === "openai" ? "cloud-worker" : decision.provider,
        activeModel: decision.model,
        llmConnected: true,
        zeroCostEnforced: true,
        lastError: this.lastError ? sanitizeErrorMessage(this.lastError) : null,
        message: `نموذج YMS AI نشط ويعمل عبر ${decision.model} (${decision.provider}) كمنظم شامل للموقع.`,
      };
    }

    return {
      orchestratedBy: "YMS AI",
      enabled: true,
      blockedDisabledRemoved: true,
      activeProvider: "yms-neural-core",
      activeModel: "YMS-Neural-Orchestrator-v2",
      llmConnected: false,
      zeroCostEnforced: true,
      lastError: hasKeyError
        ? "تعذّر التحقق من مصادقة مزوّد Gemini الخارجي؛ يعمل المنظم حالياً بالنواة العصبية المدمجة."
        : this.lastError
          ? sanitizeErrorMessage(this.lastError)
          : null,
      message: hasKeyError
        ? "منظم YMS AI يعمل بالنواة العصبية المدمجة لتنظيم الموقع بكفاءة؛ بينما خدمة التوليد الخارجي متوقفة مؤقتاً بسبب مصادقة المزوّد."
        : "تم إلغاء التعطيل: النواة العصبية المدمجة لـ YMS AI تنظّم الموارد والجدولة تلقائياً عبر قواعد الأمان وصفر التكلفة.",
    };
  }

  /**
   * Opens the upstream chat stream and pulls the first chunk before returning,
   * ensuring auth/quota/config failures happen cleanly before HTTP SSE headers flush.
   */
  async openChatStream(params: {
    ownerUserId?: string;
    systemPrompt: string;
    messages: { role: "user" | "assistant"; content: string }[];
  }): Promise<AsyncGenerator<string, void, unknown>> {
    const decision = this.resolveDecision(params.ownerUserId);
    if (!decision.allowed) {
      throw new YmsAiUpstreamError(decision.status, decision.code, decision.error);
    }

    if (decision.provider === "gemini") {
      const ai = getGeminiClient();
      if (!ai) {
        throw new YmsAiUpstreamError(
          503,
          "AI_KEY_OR_WORKER_REQUIRED",
          "خدمة النموذج التوليدي غير مهيأة حالياً على الخادم.",
        );
      }
      const contents = params.messages.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));

      try {
        const stream = await ai.models.generateContentStream({
          model: "gemini-4-hydrogen",
          contents,
          config: {
            systemInstruction: params.systemPrompt,
          },
        });

        const iterator = stream[Symbol.asyncIterator]();
        const first = await iterator.next();
        this.lastError = null;

        async function* iterateGemini(): AsyncGenerator<string, void, unknown> {
          if (!first.done && first.value?.text) {
            yield first.value.text;
          }
          if (first.done) return;
          while (true) {
            const next = await iterator.next();
            if (next.done) break;
            if (next.value?.text) {
              yield next.value.text;
            }
          }
        }

        return iterateGemini();
      } catch (err) {
        const rawMsg = sanitizeErrorMessage(
          err instanceof Error ? err.message : String(err),
        );
        this.lastError = rawMsg;
        throw classifyUpstreamError(err);
      }
    }

    if (!decision.baseUrl) {
      throw new YmsAiUpstreamError(
        503,
        "AI_KEY_OR_WORKER_REQUIRED",
        "عنوان خادم الذكاء الاصطناعي المحلي أو السحابي غير متوفر.",
      );
    }

    let upstream: { status: number; stream: AsyncGenerator<string, void, unknown> };
    try {
      upstream = await openSecureOutboundStream(
        buildOpenAiCompatUrl(decision.baseUrl, "/chat/completions"),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: decision.model,
            stream: true,
            messages: [
              { role: "system", content: params.systemPrompt },
              ...params.messages,
            ],
          }),
          timeoutMs: 20_000,
          maxBytes: 4 * 1024 * 1024,
          validation: validationOptsForProvider(decision.provider),
        },
      );
    } catch (err) {
      throw classifyUpstreamError(err);
    }

    if (upstream.status < 200 || upstream.status >= 300) {
      throw new YmsAiUpstreamError(
        502,
        "AI_UPSTREAM_ERROR",
        `تعذّر الاتصال بخادم الاستدلال المجاني (HTTP ${upstream.status}).`,
      );
    }

    const rawChunkStream = upstream.stream;
    async function* iterateOpenAiCompat(): AsyncGenerator<string, void, unknown> {
      let buffer = "";
      for await (const chunk of rawChunkStream) {
        buffer += chunk;
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (payload === "[DONE]") return;
          try {
            const parsed = JSON.parse(payload) as {
              choices?: { delta?: { content?: string } }[];
            };
            const text = parsed.choices?.[0]?.delta?.content;
            if (text) yield text;
          } catch {
            // Ignore partial keepalive frame
          }
        }
      }
    }

    return iterateOpenAiCompat();
  }

  async streamChat(params: {
    ownerUserId?: string;
    systemPrompt: string;
    messages: { role: "user" | "assistant"; content: string }[];
    onChunk: (text: string) => void;
  }): Promise<string> {
    const stream = await this.openChatStream({
      ownerUserId: params.ownerUserId,
      systemPrompt: params.systemPrompt,
      messages: params.messages,
    });
    let full = "";
    for await (const chunk of stream) {
      full += chunk;
      params.onChunk(chunk);
    }
    return full;
  }

  createCloudAiPlanner(): YmsAiModelPlanner {
    const engine = this;

    return {
      get backendKind() {
        const d = engine.resolveDecision();
        if (!d.allowed || engine.hasGeminiKeyError(d)) return "yms-neural-core";
        return d.provider === "openai" ? "cloud-worker" : d.provider;
      },
      get modelName() {
        const d = engine.resolveDecision();
        if (!d.allowed || engine.hasGeminiKeyError(d)) {
          return "YMS-Neural-Orchestrator-v2";
        }
        return d.model;
      },
      isLiveModelAvailable(ownerUserId?: string) {
        const d = engine.resolveDecision(ownerUserId);
        return d.allowed && !engine.hasGeminiKeyError(d);
      },

      async planProject({
        ownerUserId,
        project,
        baselineDecision,
        eligibleProviders,
      }: {
        ownerUserId?: string;
        project: CloudProject;
        baselineDecision: ScheduleDecision;
        eligibleProviders: ProviderRecord[];
      }): Promise<YmsAiPlanProposal | null> {
        const decision = engine.resolveDecision(ownerUserId ?? project.ownerUserId);
        if (!decision.allowed) return null;

        const systemInstruction =
          "You are YMS AI Orchestrator, the central cloud compute & site organizer. " +
          "Select optimal zero-cost worker IDs ONLY from the eligibleProviders list provided, " +
          "tune idleGraceSeconds (15-180) and idlePauseSeconds (45-600), and provide concise Arabic reasoning & optimizationTips.";

        const prompt = JSON.stringify({
          project: {
            id: project.id,
            name: project.name,
            category: project.category,
            storageBytes: project.storageBytes,
            tempBytes: project.tempBytes,
            analysis: project.analysis,
          },
          baselineFeasible: baselineDecision.feasible,
          baselineStreamMode: baselineDecision.streamMode,
          eligibleProviders: eligibleProviders.map((p) => ({
            id: p.id,
            name: p.name,
            tier: p.tier,
            latencyMs: p.latencyMs,
            cpuCores: p.cpuCores,
            ramMb: p.ramMb,
            gpu: p.gpu,
            capabilities: p.capabilities,
            quotaRemaining:
              p.quotaTotalUnits === 0 ? "unlimited" : p.quotaTotalUnits - p.quotaUsedUnits,
          })),
        });

        try {
          if (decision.provider === "gemini") {
            const res = await generateJsonWithGemini<YmsAiPlanProposal>(prompt, systemInstruction, {
              type: Type.OBJECT,
              properties: {
                preferredProviderIds: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: "Ordered list of eligible provider IDs to assign.",
                },
                idleGraceSeconds: { type: Type.INTEGER },
                idlePauseSeconds: { type: Type.INTEGER },
                confidenceScore: { type: Type.INTEGER },
                reasoning: {
                  type: Type.STRING,
                  description: "Concise Arabic explanation of why YMS AI chose this plan.",
                },
                optimizationTips: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: "2-3 concise Arabic tips.",
                },
              },
            });
            engine.lastError = null;
            return res;
          }

          if (decision.baseUrl) {
            const res = await generateJsonWithOpenAiCompat<YmsAiPlanProposal>(
              decision.baseUrl,
              decision.model,
              prompt,
              systemInstruction,
              validationOptsForProvider(decision.provider),
            );
            engine.lastError = null;
            return res;
          }
        } catch (err) {
          engine.lastError = sanitizeErrorMessage(
            err instanceof Error ? err.message : String(err),
          );
          throw err;
        }

        return null;
      },

      async planSiteOrganization({
        ownerUserId,
        command,
        projects,
        providers,
        sessions,
        storageUsedBytes,
        storageLimitBytes,
      }: {
        ownerUserId?: string;
        command?: string;
        projects: CloudProject[];
        providers: ProviderRecord[];
        sessions: CloudSession[];
        storageUsedBytes: number;
        storageLimitBytes: number;
      }): Promise<YmsAiSiteProposal | null> {
        const decision = engine.resolveDecision(ownerUserId);
        if (!decision.allowed) return null;

        const systemInstruction =
          "You are YMS AI, the central organizer of the entire YMS Cloud & AI website. " +
          "Interpret the user command (if provided), choose the best intent " +
          "(organize_all | probe_providers | clean_temp | pause_idle | launch_project), " +
          "and provide a clear Arabic summary and recommendations.";

        const prompt = JSON.stringify({
          userCommand: command || "نظّم جميع مشاريع وموارد الموقع بأعلى كفاءة",
          storage: { storageUsedBytes, storageLimitBytes },
          projects: projects.map((p) => ({
            id: p.id,
            name: p.name,
            category: p.category,
            tempBytes: p.tempBytes,
          })),
          providers: providers.map((p) => ({
            id: p.id,
            name: p.name,
            status: p.status,
            latencyMs: p.latencyMs,
          })),
          sessions: sessions.map((s) => ({
            id: s.id,
            projectId: s.projectId,
            state: s.state,
          })),
        });

        try {
          if (decision.provider === "gemini") {
            const res = await generateJsonWithGemini<YmsAiSiteProposal>(prompt, systemInstruction, {
              type: Type.OBJECT,
              properties: {
                intent: {
                  type: Type.STRING,
                  description:
                    "One of: organize_all, probe_providers, clean_temp, pause_idle, launch_project",
                },
                targetProjectNameOrId: { type: Type.STRING },
                summary: {
                  type: Type.STRING,
                  description: "Concise Arabic executive summary of site organization.",
                },
                recommendations: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: "2-3 concise Arabic actionable recommendations.",
                },
              },
            });
            engine.lastError = null;
            return res;
          }

          if (decision.baseUrl) {
            const res = await generateJsonWithOpenAiCompat<YmsAiSiteProposal>(
              decision.baseUrl,
              decision.model,
              prompt,
              systemInstruction,
              validationOptsForProvider(decision.provider),
            );
            engine.lastError = null;
            return res;
          }
        } catch (err) {
          engine.lastError = sanitizeErrorMessage(
            err instanceof Error ? err.message : String(err),
          );
          throw err;
        }

        return null;
      },
    };
  }
}

export const ymsAiEngine = new YmsAiEngine();
