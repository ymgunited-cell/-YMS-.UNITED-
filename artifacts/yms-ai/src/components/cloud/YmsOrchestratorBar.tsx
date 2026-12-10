import { useState } from "react";
import {
  Sparkles,
  CheckCircle2,
  Loader2,
  Send,
  ShieldCheck,
  Zap,
  Server,
  Trash2,
  PauseCircle,
  ExternalLink,
} from "lucide-react";
import {
  cloudApi,
  type SiteOrganizationReport,
  type YmsAiEngineStatus,
} from "@/lib/cloud-api";
import { useLanguage } from "@/lib/i18n";

interface Props {
  aiStatus?: YmsAiEngineStatus;
  onOrganized: (report: SiteOrganizationReport) => Promise<void> | void;
  onOpenSessionId?: (sessionId: string) => void;
}

export function YmsOrchestratorBar({
  aiStatus,
  onOrganized,
  onOpenSessionId,
}: Props) {
  const { t, isArabic } = useLanguage();
  const [command, setCommand] = useState("");
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState<SiteOrganizationReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const quickCommands = [
    {
      label: t("Organize All", "تنظيم شامل للموقع"),
      command: t(
        "Organize all projects and resources efficiently",
        "نظّم جميع المشاريع والموارد بأعلى كفاءة",
      ),
      icon: Sparkles,
    },
    {
      label: t("Probe Providers", "فحص جميع الخوادم"),
      command: t(
        "Probe all free providers and refresh readiness",
        "افحص جميع الخوادم المجانية وحدّث الجاهزية",
      ),
      icon: Server,
    },
    {
      label: t("Clean Temp Files", "تنظيف الملفات المؤقتة"),
      command: t(
        "Clean temporary files in cloud storage",
        "نظّف الملفات المؤقتة في التخزين السحابي",
      ),
      icon: Trash2,
    },
    {
      label: t("Balance Idle Sessions", "موازنة الجلسات الخاملة"),
      command: t(
        "Review idle sessions and preserve worker quotas",
        "راجع الجلسات الخاملة وحافظ على الموارد",
      ),
      icon: PauseCircle,
    },
  ];

  const runOrganize = async (cmd?: string) => {
    const activeCmd = (cmd ?? command).trim() || undefined;
    setRunning(true);
    setError(null);
    try {
      const res = await cloudApi.organizeSite(activeCmd);
      setReport(res.report);
      if (!cmd) setCommand("");
      await onOrganized(res.report);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("Failed to run YMS AI organization command", "تعذّر تنفيذ أمر التنظيم عبر YMS AI"),
      );
    } finally {
      setRunning(false);
    }
  };

  return (
    <section
      aria-label={t("YMS AI Orchestrator Control", "لوحة منظم YMS AI الذكي")}
      data-testid="yms-ai-orchestrator-panel"
      className="cloud-card p-5 space-y-4"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#0B0F17] border border-white/10 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-[#60A5FA]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-sm font-semibold text-white">
                {t("YMS AI Orchestrator", "منظم الموقع الذكي — YMS AI")}
              </h2>
              <span className="text-xs font-mono text-emerald-400">
                · {t("Active", "مفعّل")}
              </span>
              <span className="text-xs font-mono text-[#64748B]">
                · {aiStatus?.activeModel ?? "YMS-Neural-Orchestrator-v2"}
              </span>
            </div>
            <p className="text-xs text-[#94A3B8] mt-1">
              {isArabic && aiStatus?.message
                ? aiStatus.message
                : t(
                    "Analyzes project specs, assigns compatible free workers, monitors idle thresholds, and manages isolated snapshots.",
                    "يتولى تحليل المشاريع وتوزيع الخوادم المجانية ومراقبة الخمول وإدارة التخزين السحابي.",
                  )}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            runOrganize(
              t(
                "Organize all projects and resources efficiently",
                "نظّم جميع المشاريع والموارد بأعلى كفاءة",
              ),
            )
          }
          disabled={running}
          data-testid="button-yms-organize-all"
          className="h-9 inline-flex items-center gap-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-medium px-4 text-xs transition-colors disabled:opacity-50 shrink-0"
        >
          {running ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Zap className="w-4 h-4" />
          )}
          <span>
            {running
              ? t("Organizing...", "جارٍ التنظيم...")
              : t("Optimize Workspace", "تنظيم شامل عبر YMS AI")}
          </span>
        </button>
      </div>

      {/* Natural Language Command Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          runOrganize();
        }}
        className="flex flex-col sm:flex-row gap-2.5"
      >
        <input
          type="text"
          value={command}
          onChange={(e) => setCommand(e.target.value)}
          placeholder={t(
            "Direct YMS AI to inspect servers, organize projects, or clean temporary storage...",
            "وجّه YMS AI لتنظيم الموقع... مثلاً: نظّم جميع المشاريع أو افحص الخوادم...",
          )}
          aria-label={t("Orchestrator command", "أمر تنظيم الموقع لنموذج YMS AI")}
          data-testid="input-yms-orchestrator-command"
          className="flex-1 h-10 rounded-lg border border-white/10 bg-[#0B0F17] px-3.5 text-xs text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#3B82F6]"
        />
        <button
          type="submit"
          disabled={running}
          data-testid="button-yms-command-submit"
          className="h-10 inline-flex items-center justify-center gap-2 rounded-lg border border-white/10 bg-[#161F30] hover:bg-[#1E293B] px-4 text-xs font-medium text-white transition-colors disabled:opacity-50 shrink-0"
        >
          <Send className="w-3.5 h-3.5" />
          <span>{t("Run Command", "تنفيذ الأمر")}</span>
        </button>
      </form>

      {/* Quick Actions */}
      <div className="flex flex-wrap items-center gap-2">
        {quickCommands.map((q) => {
          const Icon = q.icon;
          return (
            <button
              key={q.label}
              type="button"
              disabled={running}
              onClick={() => runOrganize(q.command)}
              className="h-8 inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#0B0F17] hover:border-white/20 px-3 text-xs font-medium text-[#CBD5E1] hover:text-white transition-colors disabled:opacity-50"
            >
              <Icon className="w-3.5 h-3.5 text-[#60A5FA]" />
              <span>{q.label}</span>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
          {error}
        </div>
      )}

      {/* Organization Report Output */}
      {report && (
        <div
          data-testid="yms-ai-organization-report"
          className="rounded-lg border border-emerald-500/25 bg-[#0B0F17] p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-xs font-semibold text-white">
                {t("Orchestration Report", "تقرير تنظيم YMS AI")} ({report.modelName})
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1 text-xs font-mono text-emerald-400 tabular-nums">
                <ShieldCheck className="w-3.5 h-3.5" />
                {t("Efficiency", "الكفاءة")}: {report.efficiencyScore}%
              </span>
              {report.launchedSessionId && onOpenSessionId && (
                <button
                  type="button"
                  onClick={() => onOpenSessionId(report.launchedSessionId!)}
                  className="inline-flex items-center gap-1 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-medium px-2.5 py-1 text-xs"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>{t("Open Session", "فتح الجلسة")}</span>
                </button>
              )}
            </div>
          </div>

          <p className="text-xs text-[#CBD5E1] leading-relaxed">{report.summary}</p>

          {report.actions.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {report.actions.map((act) => (
                <div
                  key={act.id}
                  className="rounded-lg border border-white/[0.06] bg-[#111724] px-3 py-2 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-white">
                      {act.title}
                    </div>
                    <div className="text-[11px] text-[#94A3B8] mt-0.5">
                      {act.detail}
                    </div>
                  </div>
                  <span className="text-[11px] font-mono text-emerald-400 shrink-0">
                    {act.status === "executed"
                      ? t("Executed", "نُفّذ")
                      : t("Recommended", "مُوصى به")}
                  </span>
                </div>
              ))}
            </div>
          )}

          {report.recommendations.length > 0 && (
            <ul className="space-y-1 border-t border-white/[0.06] pt-2.5">
              {report.recommendations.map((rec, i) => (
                <li
                  key={i}
                  className="text-xs text-[#94A3B8] flex items-start gap-1.5"
                >
                  <span className="text-[#60A5FA]">•</span>
                  <span>{rec}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
