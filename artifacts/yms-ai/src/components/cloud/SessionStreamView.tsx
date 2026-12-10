import { useEffect, useRef, useState } from "react";
import {
  Play,
  Pause,
  Square,
  RefreshCw,
  Save,
  Maximize2,
  Minimize2,
  ShieldAlert,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Activity,
  Server,
  ArrowLeft,
  Cpu,
  Wifi,
} from "lucide-react";
import {
  cloudApi,
  type CloudProject,
  type CloudSession,
  type ProviderRecord,
} from "@/lib/cloud-api";
import { useLanguage } from "@/lib/i18n";

interface Props {
  session: CloudSession;
  project?: CloudProject;
  providers: ProviderRecord[];
  onSessionUpdated: (session: CloudSession) => void;
  onBackToLibrary: () => void;
  onSnapshotSaved: () => void;
}

export function SessionStreamView({
  session,
  project,
  providers,
  onSessionUpdated,
  onBackToLibrary,
  onSnapshotSaved,
}: Props) {
  const { t } = useLanguage();
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const streamBoxRef = useRef<HTMLDivElement>(null);

  const BackIcon = ArrowLeft;

  function getStateMeta(state: CloudSession["state"]) {
    switch (state) {
      case "running":
        return {
          label: t("Running", "قيد التشغيل"),
          textColor: "text-emerald-400",
          icon: Play,
        };
      case "completed":
        return {
          label: t("Completed", "مكتمل"),
          textColor: "text-[#60A5FA]",
          icon: CheckCircle2,
        };
      case "paused":
        return {
          label: t("Idle Paused", "متوقف مؤقتاً"),
          textColor: "text-amber-400",
          icon: Pause,
        };
      case "evaluating_idle":
        return {
          label: t("Evaluating Idle", "تقييم الخمول"),
          textColor: "text-amber-400",
          icon: Clock,
        };
      case "blocked":
        return {
          label: t("Blocked", "موقوف بسياسة الموارد"),
          textColor: "text-red-400",
          icon: ShieldAlert,
        };
      case "failed":
        return {
          label: t("Failed", "فشل التنفيذ"),
          textColor: "text-red-400",
          icon: AlertTriangle,
        };
      default:
        return {
          label:
            state === "stopped"
              ? t("Stopped", "منتهية")
              : t("Starting", "جاري البدء"),
          textColor: "text-[#94A3B8]",
          icon: Square,
        };
    }
  }

  const meta = getStateMeta(session.state);
  const StateIcon = meta.icon;

  const primaryProvider = session.workerIds
    .map((id) => providers.find((p) => p.id === id))
    .find(Boolean);
  const pingMs = primaryProvider?.latencyMs ?? 5;
  const estRamMb =
    project?.analysis.estimatedRamMb ?? primaryProvider?.ramMb ?? 128;

  useEffect(() => {
    if (session.state !== "running" && session.state !== "evaluating_idle") {
      return;
    }
    const timer = setInterval(async () => {
      try {
        const res = await cloudApi.getSession(session.id);
        if (
          res.session.state !== session.state ||
          res.session.logs.length !== session.logs.length
        ) {
          onSessionUpdated(res.session);
        }
      } catch {
        // Ignore transient polling hiccup
      }
    }, 10000);
    return () => clearInterval(timer);
  }, [session.id, session.state, session.logs.length, onSessionUpdated]);

  const runAction = async (
    key: string,
    fn: () => Promise<{ session: CloudSession }>,
    msg?: string,
  ) => {
    setBusyAction(key);
    setFeedback(null);
    try {
      const res = await fn();
      onSessionUpdated(res.session);
      if (msg) setFeedback(msg);
    } catch (err) {
      setFeedback(
        err instanceof Error
          ? err.message
          : t("Unable to complete action", "تعذّر تنفيذ الإجراء"),
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveSnapshot = async () => {
    setBusyAction("snapshot");
    setFeedback(null);
    try {
      await cloudApi.createSnapshot(
        session.projectId,
        `Runtime snapshot (${new Date().toLocaleTimeString()})`,
      );
      setFeedback(
        t(
          "Saved project snapshot to isolated cloud storage.",
          "تم حفظ لقطة Snapshot للمشروع في التخزين السحابي.",
        ),
      );
      onSnapshotSaved();
    } catch (err) {
      setFeedback(
        err instanceof Error
          ? err.message
          : t("Failed to save snapshot", "فشل حفظ اللقطة"),
      );
    } finally {
      setBusyAction(null);
    }
  };

  const toggleFullscreen = () => {
    const el = streamBoxRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.()
        .then(() => setFullscreen(true))
        .catch(() => {
          setFullscreen((prev) => !prev);
        });
    } else {
      document.exitFullscreen?.()
        .then(() => setFullscreen(false))
        .catch(() => {
          setFullscreen(false);
        });
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Runtime Control Bar */}
      <div className="cloud-card p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToLibrary}
            className="h-9 flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0B0F17] px-3 text-xs text-[#E2E8F0] hover:border-white/25 transition-colors shrink-0"
          >
            <BackIcon className="w-3.5 h-3.5" />
            <span>{t("Back to Library", "العودة للمكتبة")}</span>
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-base font-semibold text-white truncate">
                {project?.name ?? session.projectId}
              </h2>
              <span
                className={`inline-flex items-center gap-1 text-xs font-mono ${meta.textColor}`}
              >
                <StateIcon className="w-3.5 h-3.5" />
                <span>{meta.label}</span>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-[#94A3B8] font-mono mt-1 tabular-nums">
              <span className="inline-flex items-center gap-1">
                <Server className="w-3 h-3 text-[#60A5FA]" />
                {session.workerNames.length > 0
                  ? session.workerNames.join(" + ")
                  : t("No Worker", "بدون خادم")}
              </span>
              <span>·</span>
              <span>
                {t("Workers", "العقد")}: {session.workerIds.length}
              </span>
              <span>·</span>
              <span className="inline-flex items-center gap-1 text-emerald-400">
                <Wifi className="w-3 h-3" />
                Ping: {pingMs}ms
              </span>
              <span>·</span>
              <span className="inline-flex items-center gap-1 text-[#CBD5E1]">
                <Cpu className="w-3 h-3 text-[#60A5FA]" />
                RAM: {estRamMb} MB
              </span>
            </div>
          </div>
        </div>

        {/* Runtime Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {session.state === "paused" || session.state === "stopped" ? (
            <button
              type="button"
              onClick={() =>
                runAction(
                  "resume",
                  () => cloudApi.resumeSession(session.id),
                  t(
                    "Session resumed from cloud storage.",
                    "تم استئناف الجلسة من التخزين السحابي.",
                  ),
                )
              }
              disabled={busyAction !== null}
              className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-medium px-3.5 text-xs"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{t("Resume", "استئناف")}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() =>
                runAction(
                  "pause",
                  () => cloudApi.pauseSession(session.id),
                  t(
                    "Saved snapshot and paused session.",
                    "تم حفظ لقطة Snapshot وإيقاف الجلسة مؤقتاً.",
                  ),
                )
              }
              disabled={busyAction !== null || session.state === "blocked"}
              className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20 text-xs font-medium text-amber-300 px-3 disabled:opacity-40"
            >
              <Pause className="w-3.5 h-3.5" />
              <span>{t("Pause", "إيقاف مؤقت")}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSaveSnapshot}
            disabled={busyAction !== null}
            className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0B0F17] hover:border-white/25 text-xs font-medium text-[#E2E8F0] px-3"
          >
            <Save className="w-3.5 h-3.5 text-[#60A5FA]" />
            <span>{t("Save Snapshot", "حفظ لقطة Snapshot")}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              runAction(
                "stop",
                () => cloudApi.stopSession(session.id),
                t(
                  "Session terminated and worker resources released.",
                  "تم إنهاء الجلسة وتحرير موارد الخادم.",
                ),
              )
            }
            disabled={busyAction !== null || session.state === "stopped"}
            className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 text-xs font-medium text-red-300 px-3 disabled:opacity-40"
          >
            <Square className="w-3.5 h-3.5" />
            <span>{t("Stop", "إنهاء الجلسة")}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="rounded-lg border border-[#3B82F6]/30 bg-[#2563EB]/10 px-4 py-2.5 text-xs text-[#93C5FD]">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Main Runtime Viewport */}
        <div
          ref={streamBoxRef}
          className={`lg:col-span-8 cloud-card overflow-hidden flex flex-col ${
            fullscreen ? "fixed inset-0 z-50 rounded-none" : ""
          }`}
        >
          <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-2.5 bg-[#0E131D]">
            <div className="text-xs text-[#94A3B8] font-mono truncate">
              {session.previewUrl
                ? `Cloud Runtime Stream · ${session.previewUrl}`
                : `Cloud Orchestrator · ${session.streamMode}`}
            </div>
            {session.previewUrl && (
              <button
                type="button"
                onClick={toggleFullscreen}
                className="h-8 flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 text-xs text-[#E2E8F0] hover:border-white/25 transition-colors"
              >
                {fullscreen ? (
                  <>
                    <Minimize2 className="w-3.5 h-3.5" />
                    <span>{t("Exit Fullscreen", "تصغير")}</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>{t("Fullscreen", "ملء الشاشة")}</span>
                  </>
                )}
              </button>
            )}
          </div>

          {session.state === "blocked" ? (
            <div className="p-6 space-y-4 flex-1 bg-[#0B0F17]">
              <div className="flex items-start gap-3 rounded-lg border border-red-500/30 bg-red-500/10 p-4">
                <ShieldAlert className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <div className="text-sm font-semibold text-red-300">
                    {t(
                      "Execution blocked safely — no compatible free worker available",
                      "تم إيقاف التشغيل بأمان — لا يوجد خادم مجاني متوافق",
                    )}
                  </div>
                  <p className="text-xs text-red-200 leading-relaxed">
                    {session.stateReason}
                  </p>
                  <p className="text-xs text-[#94A3B8] leading-relaxed">
                    {t(
                      "Zero-Cost Policy prevents falling back to paid providers or misrepresenting CPU nodes as GPU nodes. Register a compatible free worker in Free Providers.",
                      "تلتزم المنصة بسياسة Zero-Cost: لا نُحول لمزود مدفوع ولا ندّعي أن خوادم CPU تعادل GPU. سجّل خادماً مجانياً متوافقاً من تبويب الخوادم.",
                    )}
                  </p>
                </div>
              </div>
            </div>
          ) : session.state === "paused" ? (
            <div className="p-8 text-center space-y-3 flex-1 flex flex-col items-center justify-center bg-[#0B0F17] min-h-[380px]">
              <Pause className="w-9 h-9 text-amber-400" />
              <div className="text-sm font-semibold text-white">
                {t(
                  "Session paused to conserve free worker quotas",
                  "الجلسة متوقفة مؤقتاً لتوفير حصة الخوادم المجانية",
                )}
              </div>
              <p className="text-xs text-[#94A3B8] max-w-md">
                {session.stateReason}
              </p>
              <button
                type="button"
                onClick={() =>
                  runAction("resume", () => cloudApi.resumeSession(session.id))
                }
                disabled={busyAction !== null}
                className="h-10 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-medium px-4 text-xs"
              >
                {t("Resume from Cloud Storage", "استئناف الجلسة من التخزين السحابي")}
              </button>
            </div>
          ) : session.previewUrl && session.state !== "stopped" ? (
            <iframe
              title={`Preview ${project?.name ?? session.id}`}
              src={session.previewUrl}
              sandbox="allow-scripts"
              className="w-full flex-1 min-h-[440px] bg-[#0B0F17] border-0"
            />
          ) : (
            <div className="p-5 space-y-3 flex-1 bg-[#0B0F17] min-h-[380px]">
              <div className="text-xs font-semibold text-[#CBD5E1]">
                {t("Distributed Task DAG", "مهام الموزّع السحابي (Task DAG)")}
              </div>
              <p className="text-xs text-[#94A3B8]">{session.stateReason}</p>
              <div className="space-y-2.5 pt-1">
                {session.tasks.map((task) => (
                  <div
                    key={task.id}
                    className="rounded-lg border border-white/[0.08] bg-[#111724] p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white">
                        {task.label}
                      </span>
                      <span className="text-[11px] font-mono text-[#60A5FA]">
                        {task.status} · {task.stateless ? "Stateless" : "Stateful"}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#94A3B8] font-mono tabular-nums">
                      {t("Worker", "العقدة")}:{" "}
                      {task.assignedProviderName ?? t("Unassigned", "غير مخصص")} ·{" "}
                      {t("Attempts", "المحاولات")}: {task.attemptCount}
                    </div>
                    {task.outputSummary && (
                      <div className="text-xs text-emerald-400 pt-0.5">
                        {task.outputSummary}
                      </div>
                    )}
                    {task.error && (
                      <div className="text-xs text-red-400 pt-0.5">
                        {task.error}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Side Controls & Logs */}
        <div className="lg:col-span-4 space-y-4">
          <div className="cloud-card p-4 space-y-3">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-400" />
              <span>{t("Idle Protection & Failover", "حماية الخمول و Failover")}</span>
            </h3>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              {t(
                `Idle check triggers at ${session.idleGraceSeconds}s and snapshot pause at ${session.idlePauseSeconds}s. Active background jobs remain protected.`,
                `تقييم الخمول بعد ${session.idleGraceSeconds}ث وإيقاف مع Snapshot بعد ${session.idlePauseSeconds}ث. المهام الخلفية النشطة محمية تلقائياً.`,
              )}
            </p>

            <div className="flex items-center justify-between rounded-lg border border-white/[0.08] bg-[#0B0F17] px-3 py-2.5">
              <span className="text-xs text-[#E2E8F0]">
                {t("Background Job", "مهمة خلفية نشطة")}
              </span>
              <button
                type="button"
                onClick={() =>
                  runAction("bg", () =>
                    cloudApi.heartbeatSession(session.id, {
                      userTouched: true,
                      activeBackgroundJob: !session.activeBackgroundJob,
                    }),
                  )
                }
                className={`h-8 px-3 rounded-md text-xs font-medium border transition-colors ${
                  session.activeBackgroundJob
                    ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                    : "border-white/[0.08] bg-[#111724] text-[#94A3B8]"
                }`}
              >
                {session.activeBackgroundJob
                  ? t("Protected", "مفعّلة (محمية)")
                  : t("Inactive", "غير مفعّلة")}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  runAction(
                    "heartbeat",
                    () =>
                      cloudApi.heartbeatSession(session.id, {
                        userTouched: true,
                      }),
                    t("Activity heartbeat renewed.", "تم تجديد نبضة النشاط."),
                  )
                }
                className="h-9 rounded-lg border border-white/10 bg-[#0B0F17] hover:border-white/25 text-xs text-[#E2E8F0] transition-colors"
              >
                {t("Heartbeat", "نبضة نشاط")}
              </button>
              <button
                type="button"
                onClick={() =>
                  runAction(
                    "failover",
                    () =>
                      cloudApi.failoverSession(
                        session.id,
                        t(
                          "Manual failover test to secondary free worker",
                          "اختبار تجاوز الفشل ونقل الجلسة لخادم بديل",
                        ),
                      ),
                    t(
                      "Failover completed and logged.",
                      "تم تنفيذ Failover وتحديث السجل.",
                    ),
                  )
                }
                disabled={busyAction !== null || session.state === "blocked"}
                className="h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#0B0F17] hover:border-white/25 text-xs text-[#E2E8F0] transition-colors disabled:opacity-40"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#60A5FA]" />
                <span>{t("Test Failover", "اختبار Failover")}</span>
              </button>
            </div>
          </div>

          {/* Live Logs */}
          <div className="cloud-card p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-white">
                {t("Session Logs", "سجل الجلسة المباشر")}
              </span>
              <span className="font-mono text-[#94A3B8] tabular-nums">
                {session.failoverEvents.length} Failover
              </span>
            </div>
            <div
              dir="ltr"
              className="max-h-60 overflow-y-auto space-y-1.5 font-mono text-[11px] text-[#94A3B8] bg-[#0B0F17] rounded-lg border border-white/[0.08] p-3"
            >
              {session.logs
                .slice()
                .reverse()
                .map((line, i) => (
                  <div key={i} className="leading-relaxed break-words">
                    {line}
                  </div>
                ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
