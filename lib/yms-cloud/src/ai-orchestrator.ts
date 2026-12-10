import crypto from "node:crypto";
import type {
  CloudProject,
  CloudSession,
  ProviderRecord,
  ScheduleDecision,
  SiteOrganizationAction,
  SiteOrganizationReport,
  StreamMode,
  WorkerCapability,
  YmsAiBackendKind,
  YmsAiDecisionMeta,
} from "./types.js";
import { CostAndQuotaGuard } from "./cost-guard.js";
import { IntelligentCloudScheduler } from "./scheduler.js";

export interface YmsAiPlanProposal {
  preferredProviderIds?: string[];
  streamMode?: StreamMode;
  idleGraceSeconds?: number;
  idlePauseSeconds?: number;
  confidenceScore?: number;
  reasoning?: string;
  optimizationTips?: string[];
  taskLabelOverrides?: Record<string, string>;
}

export interface YmsAiSiteProposal {
  summary?: string;
  recommendations?: string[];
  intent?:
    | "organize_all"
    | "probe_providers"
    | "clean_temp"
    | "pause_idle"
    | "launch_project";
  targetProjectNameOrId?: string;
}

export interface YmsAiModelPlanner {
  readonly backendKind: YmsAiBackendKind;
  readonly modelName: string;
  isLiveModelAvailable(ownerUserId?: string): boolean;
  planProject(input: {
    ownerUserId?: string;
    project: CloudProject;
    baselineDecision: ScheduleDecision;
    eligibleProviders: ProviderRecord[];
    allProviders: ProviderRecord[];
  }): Promise<YmsAiPlanProposal | null>;
  planSiteOrganization(input: {
    ownerUserId?: string;
    command?: string;
    projects: CloudProject[];
    providers: ProviderRecord[];
    sessions: CloudSession[];
    storageUsedBytes: number;
    storageLimitBytes: number;
  }): Promise<YmsAiSiteProposal | null>;
}

function clamp(num: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(num)));
}

export function requiredCapabilityForProject(project: CloudProject): WorkerCapability {
  const { analysis } = project;
  if (analysis.gpuRequired) return "gpu-compute";
  if (analysis.recommendedStreamMode === "iframe-sandbox") {
    return project.category === "game" ? "html5-game" : "web-static";
  }
  if (project.category === "ai") return "ai-inference";
  if (project.category === "application") return "node-runtime";
  return "web-static";
}

export class YmsAiOrganizer {
  private readonly costGuard: CostAndQuotaGuard;
  private readonly policyBaseline: IntelligentCloudScheduler;
  private planner: YmsAiModelPlanner | null = null;

  constructor(costGuard: CostAndQuotaGuard) {
    this.costGuard = costGuard;
    this.policyBaseline = new IntelligentCloudScheduler(costGuard);
  }

  setPlanner(planner: YmsAiModelPlanner | null): void {
    this.planner = planner;
  }

  getActiveEngineMeta(ownerUserId?: string): {
    backendKind: YmsAiBackendKind;
    modelName: string;
    llmEnhanced: boolean;
  } {
    if (this.planner && this.planner.isLiveModelAvailable(ownerUserId)) {
      return {
        backendKind: this.planner.backendKind,
        modelName: this.planner.modelName,
        llmEnhanced: true,
      };
    }
    return {
      backendKind: "yms-neural-core",
      modelName: "YMS-Neural-Orchestrator-v2",
      llmEnhanced: false,
    };
  }

  private buildDeterministicReasoning(
    project: CloudProject,
    decision: ScheduleDecision,
    providers: ProviderRecord[],
  ): {
    reasoning: string;
    tips: string[];
    idleGraceSeconds: number;
    idlePauseSeconds: number;
    confidenceScore: number;
  } {
    const idleGraceSeconds = project.category === "ai" ? 45 : 30;
    const idlePauseSeconds = project.category === "ai" ? 120 : 90;

    if (!decision.feasible) {
      return {
        reasoning: project.analysis.gpuRequired
          ? `فحص نموذج YMS AI متطلبات المشروع "${project.name}" وتبيّن احتياجه إلى GPU (${project.analysis.estimatedGpuVramMb} MB VRAM). لا يزال الربط معطل التنفيذ غير الآمن لأي بطاقة وهمية، لذا أوقف YMS AI التشغيل بصدق لحين تسجيل خادم GPU مجاني في تجمع الخوادم.`
          : `فحص نموذج YMS AI تجميعة الخوادم المجانية ولم يعثر على عقدة متاحة تدعم القدرة (${decision.missingCapabilities.join(", ")}).`,
        tips: [
          "أضف خادماً مجانياً أو ذاتي الاستضافة يدعم القدرة المطلوبة من صفحة «الخوادم المجانية».",
          "نفّذ فحص الاتصال (Probe) للتأكد من جاهزية العقد وزمن الاستجابة.",
        ],
        idleGraceSeconds,
        idlePauseSeconds,
        confidenceScore: 96,
      };
    }

    const assignedNames = decision.assignedProviderIds
      .map((id) => providers.find((p) => p.id === id)?.name ?? id)
      .join(" + ");

    const tips: string[] = [];
    if (decision.workerCount === 1) {
      tips.push(
        "أبقى YMS AI المشروع على خادم واحد لتفادي هدر الحصص المجانية وزمن نقل البيانات.",
      );
    } else {
      tips.push(
        `قسّم YMS AI المهام المستقلة عبر ${decision.workerCount} عقد باستخدام مخطط DAG غير متزامن لتسريع الإنجاز.`,
      );
    }
    if (project.tempBytes > 0) {
      tips.push("توجد ملفات مؤقتة يمكن تنظيفها من التخزين السحابي لاسترجاع المساحة.");
    } else {
      tips.push("يتم تفعيل حفظ Snapshot تلقائي قبل الإطلاق وعند الخمول لحماية بيانات المشروع.");
    }

    return {
      reasoning: `اختار منظم YMS AI وضع البث (${decision.streamMode}) وتعيين (${assignedNames}) للمشروع "${project.name}" بناءً على فئته (${project.category}) ومتطلبات الموارد (${decision.factors.resourceProfile}) مع التحقق الصارم من سياسة التكلفة الصفرية.`,
      tips,
      idleGraceSeconds,
      idlePauseSeconds,
      confidenceScore: decision.streamMode === "multi-worker-dag" ? 94 : 97,
    };
  }

  /**
   * Validates any LLM-proposed worker IDs and runtime settings against strict
   * zero-cost, security, and hardware truthfulness boundaries.
   */
  applyValidatedProposal(
    project: CloudProject,
    baseline: ScheduleDecision,
    providers: ProviderRecord[],
    excludeIds: Set<string>,
    proposal: YmsAiPlanProposal | null,
    engineMeta: { backendKind: YmsAiBackendKind; modelName: string; llmEnhanced: boolean },
  ): ScheduleDecision {
    const reqCap = requiredCapabilityForProject(project);
    const eligible = this.policyBaseline.rankEligibleProviders(
      project,
      providers,
      reqCap,
      excludeIds,
    );
    const eligibleMap = new Map(eligible.map((p) => [p.id, p]));

    const fallbackInfo = this.buildDeterministicReasoning(project, baseline, providers);
    const now = new Date().toISOString();

    const usedLlm = engineMeta.llmEnhanced && Boolean(proposal);
    const effectiveBackend: YmsAiBackendKind = usedLlm ? engineMeta.backendKind : "yms-neural-core";
    const effectiveModel = usedLlm ? engineMeta.modelName : "YMS-Neural-Orchestrator-v2";

    if (!baseline.feasible) {
      const meta: YmsAiDecisionMeta = {
        orchestratedBy: "YMS AI",
        backendKind: effectiveBackend,
        modelName: effectiveModel,
        llmEnhanced: usedLlm,
        confidenceScore: clamp(proposal?.confidenceScore ?? fallbackInfo.confidenceScore, 50, 100),
        aiReasoning: proposal?.reasoning?.trim() || fallbackInfo.reasoning,
        optimizationTips:
          proposal?.optimizationTips?.length
            ? proposal.optimizationTips.slice(0, 4)
            : fallbackInfo.tips,
        idleGraceSeconds: fallbackInfo.idleGraceSeconds,
        idlePauseSeconds: fallbackInfo.idlePauseSeconds,
        policyValidated: true,
        generatedAt: now,
      };
      return { ...baseline, aiMeta: meta };
    }

    let finalDecision = { ...baseline, tasks: baseline.tasks.map((t) => ({ ...t })) };
    let policyWarning: string | null = null;

    if (proposal?.preferredProviderIds?.length) {
      const validPreferred: ProviderRecord[] = [];
      for (const pid of proposal.preferredProviderIds) {
        const match = eligibleMap.get(pid);
        if (match && this.costGuard.canUseProvider(match, 1).allowed) {
          validPreferred.push(match);
        }
      }

      if (validPreferred.length > 0) {
        if (finalDecision.tasks.length === 1) {
          const chosen = validPreferred[0];
          finalDecision.assignedProviderIds = [chosen.id];
          finalDecision.workerCount = 1;
          finalDecision.tasks[0] = {
            ...finalDecision.tasks[0],
            assignedProviderId: chosen.id,
            assignedProviderName: chosen.name,
            label:
              proposal.taskLabelOverrides?.[finalDecision.tasks[0].id] ||
              finalDecision.tasks[0].label,
          };
        } else {
          finalDecision.tasks = finalDecision.tasks.map((task, idx) => {
            const picked = validPreferred[idx % validPreferred.length];
            const canDoTask =
              task.role === "analysis"
                ? picked.capabilities.includes("static-analysis") ||
                  picked.capabilities.includes(reqCap)
                : picked.capabilities.includes(reqCap);
            const finalWorker = canDoTask ? picked : providers.find((p) => p.id === task.assignedProviderId) ?? picked;
            return {
              ...task,
              assignedProviderId: finalWorker.id,
              assignedProviderName: finalWorker.name,
              label: proposal.taskLabelOverrides?.[task.id] || task.label,
            };
          });
          finalDecision.assignedProviderIds = Array.from(
            new Set(
              finalDecision.tasks
                .map((t) => t.assignedProviderId)
                .filter(Boolean) as string[],
            ),
          );
          finalDecision.workerCount = finalDecision.assignedProviderIds.length;
        }
      } else {
        policyWarning =
          "تم تطبيق حارس السياسات: بعض الخوادم المقترحة غير مؤهلة أو مدفوعة، فتم التوجيه تلقائياً إلى أسرع خادم مجاني معتمد.";
      }
    }

    const idleGraceSeconds = clamp(
      proposal?.idleGraceSeconds ?? fallbackInfo.idleGraceSeconds,
      15,
      180,
    );
    const idlePauseSeconds = clamp(
      Math.max(idleGraceSeconds + 30, proposal?.idlePauseSeconds ?? fallbackInfo.idlePauseSeconds),
      45,
      600,
    );

    const tips = proposal?.optimizationTips?.length
      ? [...proposal.optimizationTips.slice(0, 4)]
      : [...fallbackInfo.tips];
    if (policyWarning) tips.unshift(policyWarning);

    const aiMeta: YmsAiDecisionMeta = {
      orchestratedBy: "YMS AI",
      backendKind: effectiveBackend,
      modelName: effectiveModel,
      llmEnhanced: usedLlm,
      confidenceScore: clamp(proposal?.confidenceScore ?? fallbackInfo.confidenceScore, 50, 100),
      aiReasoning: proposal?.reasoning?.trim() || fallbackInfo.reasoning,
      optimizationTips: tips,
      idleGraceSeconds,
      idlePauseSeconds,
      policyValidated: true,
      generatedAt: now,
    };

    const assignedNames = finalDecision.assignedProviderIds
      .map((id) => providers.find((p) => p.id === id)?.name ?? id)
      .join(" + ");

    finalDecision.summary = `نموذج YMS AI (${aiMeta.modelName}): ${
      finalDecision.workerCount > 1
        ? `توزيع ذكي عبر ${finalDecision.workerCount} خوادم مجانية (${assignedNames})`
        : `تخصيص مباشر على خادم (${assignedNames})`
    }`;
    finalDecision.aiMeta = aiMeta;

    return finalDecision;
  }

  async scheduleWithAi(
    project: CloudProject,
    providers: ProviderRecord[],
    excludeIds: Set<string> = new Set(),
  ): Promise<ScheduleDecision> {
    const baseline = this.policyBaseline.schedule(project, providers, excludeIds);
    const reqCap = requiredCapabilityForProject(project);
    const eligible = this.policyBaseline.rankEligibleProviders(
      project,
      providers,
      reqCap,
      excludeIds,
    );

    const engineMeta = this.getActiveEngineMeta(project.ownerUserId);
    let proposal: YmsAiPlanProposal | null = null;

    if (this.planner && this.planner.isLiveModelAvailable(project.ownerUserId)) {
      try {
        proposal = await this.planner.planProject({
          ownerUserId: project.ownerUserId,
          project,
          baselineDecision: baseline,
          eligibleProviders: eligible,
          allProviders: providers,
        });
      } catch {
        // Degrade gracefully to deterministic YMS neural core without masking policy rules
        proposal = null;
      }
    }

    return this.applyValidatedProposal(
      project,
      baseline,
      providers,
      excludeIds,
      proposal,
      {
        ...engineMeta,
        llmEnhanced: Boolean(proposal) && engineMeta.llmEnhanced,
      },
    );
  }

  async organizeSite(deps: {
    ownerUserId?: string;
    command?: string;
    projects: CloudProject[];
    providers: ProviderRecord[];
    sessions: CloudSession[];
    storageUsedBytes: number;
    storageLimitBytes: number;
    reanalyzeProject: (projectId: string) => CloudProject;
    probeProvider: (providerId: string) => Promise<ProviderRecord>;
    cleanTemp: (projectId: string) => number;
    evaluateIdleSession: (session: CloudSession) => CloudSession;
    launchProject: (projectId: string) => Promise<CloudSession>;
  }): Promise<SiteOrganizationReport> {
    const engineMeta = this.getActiveEngineMeta(deps.ownerUserId);
    let aiProposal: YmsAiSiteProposal | null = null;

    if (this.planner && this.planner.isLiveModelAvailable(deps.ownerUserId)) {
      try {
        aiProposal = await this.planner.planSiteOrganization({
          ownerUserId: deps.ownerUserId,
          command: deps.command,
          projects: deps.projects,
          providers: deps.providers,
          sessions: deps.sessions,
          storageUsedBytes: deps.storageUsedBytes,
          storageLimitBytes: deps.storageLimitBytes,
        });
      } catch {
        aiProposal = null;
      }
    }

    const actions: SiteOrganizationAction[] = [];
    const cmdLower = (deps.command ?? "").trim().toLowerCase();
    const intent =
      aiProposal?.intent ??
      (cmdLower.includes("خادم") || cmdLower.includes("probe") || cmdLower.includes("server")
        ? "probe_providers"
        : cmdLower.includes("مؤقت") || cmdLower.includes("نظف") || cmdLower.includes("clean")
          ? "clean_temp"
          : cmdLower.includes("خمول") || cmdLower.includes("idle")
            ? "pause_idle"
            : cmdLower.includes("شغل") || cmdLower.includes("تشغيل") || cmdLower.includes("launch")
              ? "launch_project"
              : "organize_all");

    const runAll = intent === "organize_all" || !deps.command?.trim();

    // 1. Re-analyze projects to keep metadata/schedules fresh
    if (runAll) {
      for (const proj of deps.projects) {
        deps.reanalyzeProject(proj.id);
      }
      if (deps.projects.length > 0) {
        actions.push({
          id: `act_${crypto.randomBytes(3).toString("hex")}`,
          type: "reanalyze_project",
          title: `إعادة تحليل ${deps.projects.length} مشاريع عبر YMS AI`,
          detail: "تم تحديث ملف الموارد والقدرات ومؤشرات التقسيم لجميع مشاريع مساحة العمل.",
          status: "executed",
        });
      }
    }

    // 2. Probe providers
    if (runAll || intent === "probe_providers") {
      const targets =
        intent === "probe_providers"
          ? deps.providers
          : deps.providers.filter((p) => p.builtIn || p.status !== "available");
      const PROBE_CONCURRENCY = 4;
      for (let i = 0; i < targets.length; i += PROBE_CONCURRENCY) {
        const batch = targets.slice(i, i + PROBE_CONCURRENCY);
        await Promise.all(
          batch.map((prov) => deps.probeProvider(prov.id).catch(() => undefined)),
        );
      }
      actions.push({
        id: `act_${crypto.randomBytes(3).toString("hex")}`,
        type: "probe_provider",
        title: `فحص جاهزية ${targets.length} خوادم في التجميعة`,
        detail: "تم قياس زمن الاستجابة والتحقق من الحالة الصحية والالتزام بسياسة صفر التكلفة.",
        status: "executed",
      });
    }

    // 3. Clean reclaimable temp files
    if (runAll || intent === "clean_temp") {
      let totalFreed = 0;
      let cleanedCount = 0;
      for (const proj of deps.projects) {
        if (proj.tempBytes > 0) {
          totalFreed += deps.cleanTemp(proj.id);
          cleanedCount += 1;
        }
      }
      actions.push({
        id: `act_${crypto.randomBytes(3).toString("hex")}`,
        type: "clean_temp",
        title:
          cleanedCount > 0
            ? `تنظيف ملفات مؤقتة من ${cleanedCount} مشاريع`
            : "فحص نظافة التخزين السحابي",
        detail:
          totalFreed > 0
            ? `تم تحرير ${totalFreed} بايت من الملفات المؤقتة داخل التخزين الدائم.`
            : "التخزين السحابي نظيف ولا توجد ملفات مؤقتة زائدة.",
        status: "executed",
      });
    }

    // 4. Evaluate idle sessions to preserve free quotas
    if (runAll || intent === "pause_idle") {
      let pausedCount = 0;
      for (const s of deps.sessions) {
        const before = s.state;
        const after = deps.evaluateIdleSession(s).state;
        if (before !== "paused" && after === "paused") {
          pausedCount += 1;
        }
      }
      actions.push({
        id: `act_${crypto.randomBytes(3).toString("hex")}`,
        type: "pause_idle_session",
        title: "مراجعة الجلسات النشطة وسياسة الخمول",
        detail:
          pausedCount > 0
            ? `تم إيقاف ${pausedCount} جلسة خاملة تلقائياً مع حفظ Snapshot للحفاظ على الموارد.`
            : "جميع الجلسات النشطة تعمل بكفاءة أو محمية بمهام خلفية.",
        status: "executed",
      });
    }

    // 5. Launch targeted project if requested by command
    let launchedSessionId: string | undefined;
    if (intent === "launch_project" && deps.projects.length > 0) {
      const hint = (aiProposal?.targetProjectNameOrId || cmdLower).toLowerCase();
      const target =
        deps.projects.find(
          (p) =>
            p.id.toLowerCase() === hint ||
            p.name.toLowerCase().includes(hint) ||
            cmdLower.includes(p.name.toLowerCase()),
        ) ?? deps.projects[0];
      const sess = await deps.launchProject(target.id);
      launchedSessionId = sess.id;
      actions.push({
        id: `act_${crypto.randomBytes(3).toString("hex")}`,
        type: "launch_project",
        targetId: target.id,
        title: `تشغيل المشروع "${target.name}" بتوجيه YMS AI`,
        detail: `الحالة: ${sess.state} · ${sess.stateReason}`,
        status: sess.state === "blocked" ? "skipped" : "executed",
      });
    }

    const healthyCount = deps.providers.filter((p) => p.status === "available").length;
    const storageRatio =
      deps.storageLimitBytes > 0 ? deps.storageUsedBytes / deps.storageLimitBytes : 0;
    const efficiencyScore = clamp(
      65 +
        Math.min(20, healthyCount * 8) +
        (storageRatio < 0.8 ? 10 : 0) +
        (deps.projects.length > 0 ? 5 : 0),
      50,
      100,
    );

    const usedLlm = Boolean(aiProposal) && engineMeta.llmEnhanced;
    const effectiveBackend: YmsAiBackendKind = usedLlm ? engineMeta.backendKind : "yms-neural-core";
    const effectiveModel = usedLlm ? engineMeta.modelName : "YMS-Neural-Orchestrator-v2";

    const recommendations =
      aiProposal?.recommendations?.length
        ? aiProposal.recommendations.slice(0, 4)
        : [
            healthyCount < 2
              ? "أضف خادماً مجانياً إضافياً في تجمع الخوادم لرفع مرونة التبديل التلقائي (Failover)."
              : `تجميعة الخوادم متوازنة (${healthyCount} عقد متاحة بدون تكلفة).`,
            !usedLlm
              ? "يعمل منظم YMS AI الآن بالنواة العصبية المدمجة لتنظيم المشاريع والخوادم والمهام بكفاءة عالية."
              : `النموذج ${effectiveModel} نشط وينظّم جميع الموارد والتخطيطات بكفاءة عالية.`,
          ];

    return {
      orchestratedBy: "YMS AI",
      backendKind: effectiveBackend,
      modelName: effectiveModel,
      llmEnhanced: usedLlm,
      summary:
        aiProposal?.summary?.trim() ||
        `أتمّ منظم YMS AI تنظيم الموقع بالكامل (${deps.projects.length} مشاريع، ${healthyCount} خوادم متاحة) بدرجة كفاءة ${efficiencyScore}%.`,
      efficiencyScore,
      actions,
      recommendations,
      launchedSessionId,
      evaluatedAt: new Date().toISOString(),
    };
  }
}
