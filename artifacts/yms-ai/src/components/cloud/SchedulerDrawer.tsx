import {
  X,
  FileSearch,
  Cpu,
  GitBranch,
  Server,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Play,
  ArrowDown,
  ShieldCheck,
  Sparkles,
  RefreshCw,
} from "lucide-react";
import {
  formatBytes,
  type CloudProject,
  type ProviderRecord,
  type ScheduleDecision,
} from "@/lib/cloud-api";
import { useLanguage } from "@/lib/i18n";

interface Props {
  open: boolean;
  project: CloudProject | null;
  projects: CloudProject[];
  decision: ScheduleDecision | null;
  providers: ProviderRecord[];
  loading: boolean;
  onClose: () => void;
  onSelectProject: (project: CloudProject) => void;
  onLaunch: (projectId: string) => void;
  onGoToProviders: () => void;
}

export function SchedulerDrawer({
  open,
  project,
  projects,
  decision,
  providers,
  loading,
  onClose,
  onSelectProject,
  onLaunch,
  onGoToProviders,
}: Props) {
  const { t } = useLanguage();

  if (!open || !project) return null;

  const assignedNames = (decision?.assignedProviderIds ?? []).map(
    (id) => providers.find((p) => p.id === id)?.name ?? id,
  );

  const steps = decision
    ? [
        {
          step: 1,
          title: t("Analyze project type and size", "تحليل نوع وحجم المشروع"),
          icon: FileSearch,
          status: "done" as const,
          detail: t(
            `Category: ${decision.factors.projectCategory} · Runtime: ${project.analysis.runtimeLabel} · Size: ${formatBytes(decision.factors.totalBytes)} (${project.analysis.fileCount} files)`,
            `الفئة: ${decision.factors.projectCategory} · بيئة التشغيل: ${project.analysis.runtimeLabel} · الحجم: ${formatBytes(decision.factors.totalBytes)} (${project.analysis.fileCount} ملف)`,
          ),
        },
        {
          step: 2,
          title: t("Evaluate CPU / RAM / GPU specs", "فحص متطلبات CPU / RAM / GPU"),
          icon: Cpu,
          status: "done" as const,
          detail: t(
            `${project.analysis.estimatedCpuCores} vCore · ${project.analysis.estimatedRamMb} MB RAM · ${
              project.analysis.gpuRequired
                ? `Requires GPU (${project.analysis.estimatedGpuVramMb} MB VRAM)`
                : "No GPU required"
            }`,
            `${project.analysis.estimatedCpuCores} vCore · ${project.analysis.estimatedRamMb} MB RAM · ${
              project.analysis.gpuRequired
                ? `يتطلب GPU (${project.analysis.estimatedGpuVramMb} MB VRAM)`
                : "لا يتطلب بطاقة GPU"
            }`,
          ),
        },
        {
          step: 3,
          title: t("Assess task partitioning", "تقييم إمكانية التقسيم"),
          icon: GitBranch,
          status: "done" as const,
          detail: decision.factors.splitable
            ? t(
                `Splitable (${decision.tasks.length} distributed DAG tasks): ${project.analysis.splitReason}`,
                `قابل للتقسيم (${decision.tasks.length} مهام DAG موزعة): ${project.analysis.splitReason}`,
              )
            : t(
                `Single Worker preferred: ${project.analysis.splitReason}`,
                `غير مبرر تقسيمه (Single Worker): ${project.analysis.splitReason}`,
              ),
        },
        {
          step: 4,
          title: t(
            "Select compatible free provider",
            "اختيار أفضل خادم مجاني من Provider Pool",
          ),
          icon: Server,
          status: decision.feasible ? ("done" as const) : ("blocked" as const),
          detail: decision.feasible
            ? t(
                `Evaluated ${decision.factors.candidateProvidersEvaluated} nodes and assigned: ${assignedNames.join(" + ")} (${decision.streamMode})`,
                `تم فحص ${decision.factors.candidateProvidersEvaluated} خوادم وتخصيص: ${assignedNames.join(" + ")} (${decision.streamMode})`,
              )
            : t(
                `No compatible free provider found (${decision.missingCapabilities.join(" · ")})`,
                `لم يُعثر على خادم مجاني متوافق (${decision.missingCapabilities.join(" · ")})`,
              ),
        },
        {
          step: 5,
          title: t(
            "Enforce On-Demand idle & Zero-Cost guard",
            "تطبيق سياسة الخمول On-Demand والتكلفة الصفرية",
          ),
          icon: Clock,
          status: "done" as const,
          detail: t(
            "Background jobs protected · Idle check at 30s, auto-snapshot pause at 90s · Paid providers strictly blocked.",
            "حماية المهام الخلفية النشطة · تقييم الخمول بعد 30ث وإيقاف مع Snapshot تلقائي بعد 90ث · حظر تام للمزودين المدفوعين.",
          ),
        },
      ]
    : [];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs"
      dir="ltr"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl h-full bg-[#080D1B] border-l border-white/10 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#111724] px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Sparkles className="w-4 h-4 text-[#60A5FA]" />
              <span className="text-sm font-semibold text-white">
                {t("YMS AI Scheduler", "تنظيم وجدولة YMS AI")}
              </span>
              <span className="text-xs font-mono text-[#64748B]">
                · {decision?.aiMeta?.modelName ?? "YMS AI Orchestrator"}
              </span>
            </div>
            <div className="flex items-center gap-2 mt-1.5">
              {projects.length > 1 ? (
                <select
                  value={project.id}
                  onChange={(e) => {
                    const next = projects.find((p) => p.id === e.target.value);
                    if (next) onSelectProject(next);
                  }}
                  className="h-8 rounded-lg border border-white/10 bg-[#0B0F17] px-2.5 text-xs text-[#E2E8F0] focus:outline-none focus:border-[#3B82F6]"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.category})
                    </option>
                  ))}
                </select>
              ) : (
                <p className="text-xs text-[#94A3B8] truncate">{project.name}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-9 w-9 flex items-center justify-center rounded-lg border border-white/[0.08] text-[#94A3B8] hover:text-white hover:bg-white/[0.05] transition-colors"
            aria-label={t("Close scheduler", "إغلاق لوحة الجدولة")}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {loading || !decision ? (
            <div className="cloud-card p-6 text-center text-xs text-[#94A3B8]">
              {t(
                "Analyzing project requirements and probing free provider pool...",
                "جارٍ تحليل متطلبات المشروع وفحص تجميعة الخوادم المجانية...",
              )}
            </div>
          ) : (
            <>
              {/* Verdict Banner */}
              <div
                className={`rounded-lg border p-4 flex items-start gap-3 ${
                  decision.feasible
                    ? "border-emerald-500/30 bg-emerald-500/10"
                    : "border-red-500/30 bg-red-500/10"
                }`}
              >
                {decision.feasible ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1 flex-1">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="text-xs font-semibold text-white">
                      {decision.feasible
                        ? t(
                            `Execution plan ready (${decision.reasonCode})`,
                            `خطة YMS AI جاهزة (${decision.reasonCode})`,
                          )
                        : t(
                            `Blocked safely (${decision.reasonCode})`,
                            `التشغيل متوقف بأمان (${decision.reasonCode})`,
                          )}
                    </div>
                    {decision.aiMeta && (
                      <span className="text-xs font-mono text-[#CBD5E1] tabular-nums">
                        {t("Confidence", "الثقة")}: {decision.aiMeta.confidenceScore}%
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#E2E8F0] leading-relaxed">
                    {decision.summary}
                  </p>
                  {decision.aiMeta?.aiReasoning && (
                    <p className="text-[11px] text-[#94A3B8] leading-relaxed pt-1 border-t border-white/[0.06]">
                      {decision.aiMeta.aiReasoning}
                    </p>
                  )}
                </div>
              </div>

              {decision.aiMeta && decision.aiMeta.optimizationTips.length > 0 && (
                <div className="cloud-card p-3.5 space-y-1.5">
                  <div className="text-xs font-medium text-[#93C5FD] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{t("Optimization Notes", "توصيات التحسين")}</span>
                  </div>
                  <ul className="space-y-1">
                    {decision.aiMeta.optimizationTips.map((tip, idx) => (
                      <li
                        key={idx}
                        className="text-xs text-[#CBD5E1] flex items-start gap-1.5"
                      >
                        <span className="text-[#60A5FA]">•</span>
                        <span>{tip}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* 5 Pipeline Steps */}
              <div className="space-y-2">
                {steps.map((s, idx) => {
                  const Icon = s.icon;
                  return (
                    <div key={s.step}>
                      <div className="cloud-card p-3.5 flex items-start gap-3">
                        <div className="w-8 h-8 rounded-lg border border-white/[0.08] bg-[#0B0F17] flex items-center justify-center shrink-0">
                          <Icon
                            className={`w-4 h-4 ${
                              s.status === "blocked"
                                ? "text-red-400"
                                : "text-[#60A5FA]"
                            }`}
                          />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-white">
                              {s.step}. {s.title}
                            </span>
                            <span
                              className={`text-xs font-mono ${
                                s.status === "blocked"
                                  ? "text-red-400"
                                  : "text-emerald-400"
                              }`}
                            >
                              {s.status === "blocked"
                                ? t("Unavailable", "غير متاح")
                                : t("Passed", "مكتمل")}
                            </span>
                          </div>
                          <p className="text-xs text-[#94A3B8] leading-relaxed">
                            {s.detail}
                          </p>
                        </div>
                      </div>
                      {idx < steps.length - 1 && (
                        <div className="flex justify-center py-1">
                          <ArrowDown className="w-3.5 h-3.5 text-[#475569]" />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* DAG Task Breakdown */}
              {decision.tasks.length > 0 && (
                <div className="cloud-card p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-white">
                      {t("Worker Allocation", "توزيع المهام على الخوادم")} (
                      {decision.tasks.length})
                    </span>
                    <span className="text-[11px] font-mono text-emerald-400">
                      {t("Zero-Cost Verified", "تكلفة صفرية محققة")}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {decision.tasks.map((task) => (
                      <div
                        key={task.id}
                        className="rounded-lg border border-white/[0.06] bg-[#0B0F17] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="text-white font-medium truncate">
                            {task.label}
                          </div>
                          <div className="text-[11px] text-[#64748B] font-mono">
                            {task.assignedProviderName ??
                              t("Pending Worker", "قيد التخصيص")}{" "}
                            · {task.stateless ? "Stateless" : "Stateful"}
                          </div>
                        </div>
                        <span className="text-[11px] font-mono text-[#93C5FD] shrink-0">
                          {task.role}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="border-t border-white/[0.08] bg-[#111724] px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 text-xs text-emerald-400">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>{t("Zero-Cost Protected", "التكلفة الصفرية محمية")}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSelectProject(project)}
              className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0B0F17] hover:border-white/25 px-3 text-xs text-[#CBD5E1] transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#60A5FA]" />
              <span>{t("Re-plan", "إعادة التخطيط")}</span>
            </button>
            {decision && !decision.feasible ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onGoToProviders();
                }}
                className="h-9 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-medium px-4 text-xs transition-colors"
              >
                {t("Configure Providers", "إضافة خادم متوافق")}
              </button>
            ) : (
              <button
                type="button"
                disabled={!decision?.feasible}
                onClick={() => {
                  onClose();
                  onLaunch(project.id);
                }}
                className="h-9 inline-flex items-center gap-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-medium px-4 text-xs transition-colors disabled:opacity-40"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{t("Launch with Plan", "تشغيل بهذه الخطة")}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
