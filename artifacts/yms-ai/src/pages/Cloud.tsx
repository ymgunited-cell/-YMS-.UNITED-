import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import {
  Cloud as CloudIcon,
  Gamepad2,
  AppWindow,
  Globe,
  Cpu,
  FolderKanban,
  Server,
  Activity,
  Plus,
  Menu,
  X,
  Play,
  Trash2,
  SlidersHorizontal,
  MessageSquare,
  Home as HomeIcon,
  HardDrive,
  Zap,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import {
  cloudApi,
  formatBytes,
  type CloudOverviewResponse,
  type CloudProject,
  type CloudSession,
  type ProjectCategory,
  type ScheduleDecision,
} from "@/lib/cloud-api";
import { useLanguage } from "@/lib/i18n";
import { LanguageToggle } from "@/components/LanguageToggle";
import { AddProjectModal } from "@/components/cloud/AddProjectModal";
import { SessionStreamView } from "@/components/cloud/SessionStreamView";
import { StorageManagerView } from "@/components/cloud/StorageManagerView";
import { ProvidersPoolView } from "@/components/cloud/ProvidersPoolView";
import { SchedulerDrawer } from "@/components/cloud/SchedulerDrawer";
import { YmsOrchestratorBar } from "@/components/cloud/YmsOrchestratorBar";

type SectionView =
  | "all"
  | "game"
  | "application"
  | "web"
  | "ai"
  | "storage"
  | "providers"
  | "sessions";

export default function Cloud() {
  const { t } = useLanguage();

  const [overview, setOverview] = useState<CloudOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [section, setSection] = useState<SectionView>("all");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [activeSession, setActiveSession] = useState<CloudSession | null>(null);
  const [storageTargetId, setStorageTargetId] = useState<string | undefined>(
    undefined,
  );
  const [schedulerDrawer, setSchedulerDrawer] = useState<{
    open: boolean;
    project: CloudProject | null;
    decision: ScheduleDecision | null;
    loading: boolean;
  }>({
    open: false,
    project: null,
    decision: null,
    loading: false,
  });
  const [launchingId, setLaunchingId] = useState<string | null>(null);

  const sectionTitles: Record<SectionView, string> = {
    all: t("Project Library", "مكتبة المشاريع"),
    game: t("Cloud Games", "الألعاب السحابية"),
    application: t("Applications", "التطبيقات"),
    web: t("Web Projects", "مشاريع الويب"),
    ai: t("AI Pipelines", "مشاريع الذكاء الاصطناعي"),
    storage: t("Cloud Storage", "التخزين السحابي"),
    providers: t("Provider Pool", "الخوادم المجانية"),
    sessions: t("Active Sessions", "الجلسات النشطة"),
  };

  function getCategoryMeta(category: ProjectCategory) {
    switch (category) {
      case "game":
        return {
          label: t("Cloud Game", "لعبة سحابية"),
          icon: Gamepad2,
          colorClass: "text-[#38BDF8]",
        };
      case "ai":
        return {
          label: t("AI Pipeline", "ذكاء اصطناعي"),
          icon: Cpu,
          colorClass: "text-[#60A5FA]",
        };
      case "application":
        return {
          label: t("Cloud App", "تطبيق سحابي"),
          icon: AppWindow,
          colorClass: "text-amber-400",
        };
      default:
        return {
          label: t("Web Project", "مشروع ويب"),
          icon: Globe,
          colorClass: "text-emerald-400",
        };
    }
  }

  const loadOverview = useCallback(async () => {
    try {
      const data = await cloudApi.getOverview();
      setOverview(data);
      setError(null);
      setActiveSession((prev) =>
        prev ? data.sessions.find((s) => s.id === prev.id) ?? prev : null,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("Unable to connect to Cloud workspace", "تعذّر الاتصال بمنصة السحابة"),
      );
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleLaunch = async (projectId: string) => {
    setLaunchingId(projectId);
    setError(null);
    try {
      const res = await cloudApi.launchProject(projectId);
      setActiveSession(res.session);
      await loadOverview();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("Failed to launch cloud session", "فشل تشغيل الجلسة السحابية"),
      );
    } finally {
      setLaunchingId(null);
    }
  };

  const handleOpenScheduler = async (project: CloudProject) => {
    setSchedulerDrawer({
      open: true,
      project,
      decision: null,
      loading: true,
    });
    try {
      const res = await cloudApi.scheduleProject(project.id);
      setSchedulerDrawer({
        open: true,
        project,
        decision: res.decision,
        loading: false,
      });
    } catch (err) {
      setSchedulerDrawer((prev) => ({ ...prev, open: false, loading: false }));
      setError(
        err instanceof Error
          ? err.message
          : t("Unable to analyze project schedule", "تعذّر تحليل الجدولة"),
      );
    }
  };

  const handleDeleteProject = async (projectId: string) => {
    try {
      await cloudApi.deleteProject(projectId);
      if (schedulerDrawer.project?.id === projectId) {
        setSchedulerDrawer({
          open: false,
          project: null,
          decision: null,
          loading: false,
        });
      }
      await loadOverview();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("Failed to delete project", "فشل حذف المشروع"),
      );
    }
  };

  const projects = overview?.projects ?? [];
  const providers = overview?.providers ?? [];
  const sessions = overview?.sessions ?? [];
  const quotaSummary = overview?.quotaSummary ?? {
    storageLimitBytes: 100 * 1024 * 1024,
    storageUsedBytes: 0,
    maxSnapshotsPerProject: 10,
    maxProjectsPerUser: 30,
    zeroCostEnforced: true,
    blockedPaidAttempts: 0,
  };

  const filteredProjects =
    section === "game" ||
    section === "application" ||
    section === "web" ||
    section === "ai"
      ? projects.filter((p) => p.category === section)
      : projects;

  const healthyProviders = providers.filter((p) => p.status === "available");
  const healthyWorkersCount = healthyProviders.length;
  const avgLatencyMs =
    healthyProviders.length > 0
      ? Math.round(
          healthyProviders.reduce((sum, p) => sum + (p.latencyMs || 0), 0) /
            healthyProviders.length,
        )
      : 0;

  const runningSessions = sessions.filter(
    (s) => s.state === "running" || s.state === "evaluating_idle",
  );
  const activeSessionsCount = runningSessions.length;

  const rawStoragePct =
    quotaSummary.storageLimitBytes > 0
      ? (quotaSummary.storageUsedBytes / quotaSummary.storageLimitBytes) * 100
      : 0;
  const storagePctDisplay =
    rawStoragePct > 0 && rawStoragePct < 0.1
      ? "< 0.1%"
      : `${rawStoragePct.toFixed(1)}%`;
  const storageBarWidth =
    quotaSummary.storageUsedBytes > 0
      ? Math.max(2, Math.min(100, rawStoragePct))
      : 0;

  const navItems: {
    id: SectionView;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count: number;
  }[] = [
    { id: "all", label: t("All Projects", "الكل"), icon: CloudIcon, count: projects.length },
    {
      id: "game",
      label: t("Games", "الألعاب"),
      icon: Gamepad2,
      count: projects.filter((p) => p.category === "game").length,
    },
    {
      id: "application",
      label: t("Apps", "التطبيقات"),
      icon: AppWindow,
      count: projects.filter((p) => p.category === "application").length,
    },
    {
      id: "web",
      label: t("Web", "مشاريع الويب"),
      icon: Globe,
      count: projects.filter((p) => p.category === "web").length,
    },
    {
      id: "ai",
      label: t("AI", "الذكاء الاصطناعي"),
      icon: Cpu,
      count: projects.filter((p) => p.category === "ai").length,
    },
  ];

  const infraItems: {
    id: SectionView;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }[] = [
    {
      id: "storage",
      label: t("Storage & Snapshots", "التخزين السحابي"),
      icon: FolderKanban,
    },
    {
      id: "providers",
      label: t("Free Providers", "الخوادم المجانية"),
      icon: Server,
      count: healthyWorkersCount,
    },
    {
      id: "sessions",
      label: t("Sessions", "الجلسات النشطة"),
      icon: Activity,
      count: activeSessionsCount > 0 ? activeSessionsCount : sessions.length,
    },
  ];

  return (
    <div
      className="cloud-workspace min-h-screen flex text-[#F8FAFC] overflow-x-hidden"
      dir="ltr"
    >
      {/* Mobile Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar (Always anchored on LEFT) */}
      <aside
        aria-label={t("Cloud navigation sidebar", "قائمة التنقل السحابي")}
        className={`fixed md:sticky top-0 left-0 border-r z-40 h-screen w-[260px] shrink-0 flex flex-col border-white/[0.08] bg-[#080D1B]/95 backdrop-blur-md transition-transform duration-200 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        }`}
      >
        {/* Brand Header */}
        <div className="h-14 flex items-center justify-between border-b border-white/[0.08] px-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#111724] border border-white/10 flex items-center justify-center">
              <CloudIcon className="w-4 h-4 text-[#60A5FA]" />
            </div>
            <div>
              <div className="text-sm font-semibold text-white leading-tight">
                YMS Cloud
              </div>
              <div className="text-[11px] font-mono text-[#64748B]">
                {t("Workspace Console", "لوحة السحابة")}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="md:hidden h-8 w-8 flex items-center justify-center rounded-lg text-[#94A3B8] hover:text-white hover:bg-white/[0.05]"
            aria-label={t("Close menu", "إغلاق القائمة")}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav
          aria-label={t("Cloud sections", "أقسام السحابة")}
          className="flex-1 overflow-y-auto px-3 py-4 space-y-6"
        >
          <div className="space-y-1">
            <div className="px-2.5 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-[#64748B]">
              {t("Projects", "مساحة العمل")}
            </div>
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = !activeSession && section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveSession(null);
                    setSection(item.id);
                    setSidebarOpen(false);
                  }}
                  className={`w-full h-10 flex items-center justify-between px-3 rounded-lg text-xs font-medium transition-colors ${
                    active
                      ? "bg-[#161F30] text-white border border-white/10"
                      : "text-[#94A3B8] hover:bg-white/[0.04] hover:text-white border border-transparent"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? "text-[#60A5FA]" : "text-[#64748B]"
                      }`}
                    />
                    <span>{item.label}</span>
                  </span>
                  <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                    {item.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="space-y-1">
            <div className="px-2.5 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-[#64748B]">
              {t("Infrastructure", "البنية التحتية")}
            </div>
            {infraItems.map((item) => {
              const Icon = item.icon;
              const active = !activeSession && section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveSession(null);
                    setSection(item.id);
                    setSidebarOpen(false);
                  }}
                  className={`w-full h-10 flex items-center justify-between px-3 rounded-lg text-xs font-medium transition-colors ${
                    active
                      ? "bg-[#161F30] text-white border border-white/10"
                      : "text-[#94A3B8] hover:bg-white/[0.04] hover:text-white border border-transparent"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? "text-[#60A5FA]" : "text-[#64748B]"
                      }`}
                    />
                    <span>{item.label}</span>
                  </span>
                  {item.count !== undefined && (
                    <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>

        {/* Bottom Switch Links */}
        <nav
          aria-label={t("Workspace switch links", "روابط التنقل السريعة")}
          className="border-t border-white/[0.08] p-3 space-y-1"
        >
          <Link
            href="/chat"
            className="h-9 flex items-center gap-2.5 px-3 rounded-lg text-xs font-medium text-[#93C5FD] hover:bg-[#2563EB]/10 transition-colors"
          >
            <MessageSquare className="w-4 h-4 shrink-0" />
            <span>{t("Open AI Chat", "الانتقال إلى المحادثة")}</span>
          </Link>
          <Link
            href="/"
            className="h-9 flex items-center gap-2.5 px-3 rounded-lg text-xs text-[#94A3B8] hover:bg-white/[0.04] hover:text-white transition-colors"
          >
            <HomeIcon className="w-4 h-4 shrink-0" />
            <span>{t("Home", "الصفحة الرئيسية")}</span>
          </Link>
        </nav>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-20 h-14 flex items-center justify-between gap-2 sm:gap-4 border-b border-white/[0.08] bg-[#0B0F17]/95 backdrop-blur-sm px-3 sm:px-4 md:px-6">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="md:hidden h-9 w-9 shrink-0 flex items-center justify-center rounded-lg border border-white/[0.08] bg-[#111724] text-[#E2E8F0]"
              aria-label={t("Open menu", "فتح القائمة")}
              aria-expanded={sidebarOpen}
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="min-w-0 flex items-center gap-3">
              <h1 className="text-xs sm:text-sm font-semibold text-white truncate flex items-center gap-1.5">
                <span className="hidden sm:inline font-normal text-[#94A3B8]">
                  YMS Cloud /
                </span>
                <span className="truncate">
                  {activeSession
                    ? `${t("Session", "جلسة")} ${activeSession.id}`
                    : sectionTitles[section]}
                </span>
              </h1>

              <span className="hidden lg:inline-flex items-center gap-1.5 text-xs font-mono text-[#94A3B8]">
                {error ? (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5 text-red-400" />
                    <span className="text-red-400">
                      {t("Degraded", "حالة متأثرة")}
                    </span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-400">
                      {t("Online", "متصل")}
                    </span>
                  </>
                )}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <LanguageToggle />
            <button
              type="button"
              onClick={() => setAddModalOpen(true)}
              data-testid="button-cloud-add-project"
              className="h-9 inline-flex items-center gap-1.5 sm:gap-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-medium px-2.5 sm:px-3.5 text-xs whitespace-nowrap transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{t("New Project", "مشروع جديد")}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6 max-w-7xl w-full mx-auto space-y-6">
          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
              {error}
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="cloud-card p-4 h-28 bg-[#111724]"
                />
              ))}
            </div>
          ) : activeSession ? (
            <SessionStreamView
              session={activeSession}
              project={projects.find((p) => p.id === activeSession.projectId)}
              providers={providers}
              onSessionUpdated={(updated) => {
                setActiveSession(updated);
                loadOverview();
              }}
              onBackToLibrary={() => setActiveSession(null)}
              onSnapshotSaved={loadOverview}
            />
          ) : section === "storage" ? (
            <StorageManagerView
              projects={projects}
              quotaSummary={quotaSummary}
              initialProjectId={storageTargetId}
              onRefresh={loadOverview}
            />
          ) : section === "providers" ? (
            <ProvidersPoolView
              providers={providers}
              blockedPaidAttempts={quotaSummary.blockedPaidAttempts}
              onRefresh={loadOverview}
            />
          ) : section === "sessions" ? (
            <section
              aria-label={t("Runtime Sessions", "الجلسات النشطة وسجل التشغيل")}
              className="cloud-card overflow-hidden"
            >
              <div className="border-b border-white/[0.08] px-5 py-3.5 flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Activity className="w-4 h-4 text-[#60A5FA]" />
                  <span>
                    {t("Runtime Sessions", "الجلسات النشطة وسجل التشغيل")} (
                    {sessions.length})
                  </span>
                </h2>
                <span className="text-xs font-mono text-[#64748B]">
                  {t("On-Demand Runtime", "تشغيل عند الطلب")}
                </span>
              </div>
              {sessions.length === 0 ? (
                <div className="p-10 text-center text-xs text-[#94A3B8]">
                  {t(
                    "No active runtime sessions yet. Launch a project from the library to start.",
                    "لا توجد جلسات تشغيل حالياً. اختر مشروعاً من المكتبة واضغط «تشغيل سحابي».",
                  )}
                </div>
              ) : (
                <div className="divide-y divide-white/[0.06]">
                  {sessions.map((s) => {
                    const proj = projects.find((p) => p.id === s.projectId);
                    const isRunning = s.state === "running";
                    return (
                      <article
                        key={s.id}
                        className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-white/[0.02] transition-colors"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2.5">
                            <h3 className="text-sm font-semibold text-white">
                              {proj?.name ?? s.projectId}
                            </h3>
                            <span
                              className={`text-xs font-mono ${
                                isRunning ? "text-emerald-400" : "text-[#94A3B8]"
                              }`}
                            >
                              · {s.state}
                            </span>
                          </div>
                          <div className="text-xs text-[#94A3B8]">
                            {s.stateReason}
                          </div>
                          <div className="text-[11px] font-mono text-[#64748B]">
                            {t("Workers", "العقد")}:{" "}
                            {s.workerNames.join(" + ") || t("None", "لا يوجد")} ·{" "}
                            {t("Mode", "الوضع")}: {s.streamMode}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveSession(s)}
                          className="h-9 rounded-lg border border-white/10 bg-[#0B0F17] hover:border-white/25 px-3.5 text-xs font-medium text-[#E2E8F0] transition-colors"
                        >
                          {t("Open Runtime", "فتح واجهة التشغيل")}
                        </button>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          ) : (
            /* Workspace Library View */
            <div className="space-y-6">
              {/* 4-Card KPI Summary */}
              <section
                aria-label={t("Infrastructure summary", "ملخص البنية التحتية")}
                className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch"
              >
                {/* KPI 1: Storage */}
                <article className="cloud-card p-4 flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs font-medium text-[#94A3B8]">
                      {t("Persistent Storage", "التخزين السحابي")}
                    </h2>
                    <HardDrive className="w-4 h-4 text-[#60A5FA]" />
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        dir="ltr"
                        className="text-base font-semibold font-mono text-white tabular-nums"
                      >
                        {formatBytes(quotaSummary.storageUsedBytes)}{" "}
                        <span className="text-xs font-normal text-[#64748B]">
                          / {formatBytes(quotaSummary.storageLimitBytes)}
                        </span>
                      </span>
                      <span
                        dir="ltr"
                        className="text-xs font-mono text-[#60A5FA] tabular-nums"
                      >
                        {storagePctDisplay}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#0B0F17] overflow-hidden border border-white/[0.06]">
                      <div
                        className="h-full rounded-full bg-[#2563EB] transition-all duration-300"
                        style={{ width: `${storageBarWidth}%` }}
                      />
                    </div>
                  </div>
                </article>

                {/* KPI 2: Provider Pool */}
                <article className="cloud-card p-4 flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs font-medium text-[#94A3B8]">
                      {t("Free Providers", "تجميعة الخوادم")}
                    </h2>
                    <Server className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="space-y-1">
                    <div className="text-base font-semibold font-mono text-white tabular-nums">
                      {healthyWorkersCount}{" "}
                      {t("Available", "خوادم متاحة")}
                    </div>
                    <div className="text-xs text-[#94A3B8] font-mono tabular-nums">
                      <span className="text-emerald-400">
                        {t("Healthy", "مستقر")}
                      </span>{" "}
                      · {t("Latency", "الاستجابة")}: {avgLatencyMs}ms
                    </div>
                  </div>
                </article>

                {/* KPI 3: Active Sessions */}
                <article className="cloud-card p-4 flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs font-medium text-[#94A3B8]">
                      {t("Active Sessions", "الجلسات النشطة")}
                    </h2>
                    <Activity className="w-4 h-4 text-amber-400" />
                  </div>
                  <div className="space-y-1">
                    <div className="text-base font-semibold font-mono text-white tabular-nums">
                      {activeSessionsCount} {t("Running", "قيد التشغيل")}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-[#94A3B8] font-mono">
                      <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>{t("On-Demand Active", "تشغيل عند الطلب")}</span>
                    </div>
                  </div>
                </article>

                {/* KPI 4: YMS AI Orchestrator */}
                <article className="cloud-card p-4 flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs font-medium text-[#94A3B8]">
                      {t("AI Orchestrator", "منظم الموقع الذكي")}
                    </h2>
                    <Sparkles className="w-4 h-4 text-[#60A5FA]" />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold font-mono text-white truncate">
                        {t("YMS AI: Active", "YMS AI: مفعّل")}
                      </div>
                      <div className="text-[11px] text-[#64748B] mt-0.5 truncate">
                        {overview?.aiOrchestrator?.activeModel ??
                          "YMS-Neural-Orchestrator"}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const target = filteredProjects[0] ?? projects[0];
                        if (target) {
                          handleOpenScheduler(target);
                        } else {
                          setSection("providers");
                        }
                      }}
                      className="h-8 rounded-lg border border-white/10 bg-[#0B0F17] hover:border-white/25 px-3 text-xs font-medium text-[#E2E8F0] whitespace-nowrap shrink-0 transition-colors"
                    >
                      {t("Inspect", "فحص")}
                    </button>
                  </div>
                </article>
              </section>

              {/* YMS AI Orchestrator Bar */}
              <YmsOrchestratorBar
                aiStatus={overview?.aiOrchestrator}
                onOrganized={async () => {
                  await loadOverview();
                }}
                onOpenSessionId={(sessionId) => {
                  const found = overview?.sessions.find((s) => s.id === sessionId);
                  if (found) setActiveSession(found);
                }}
              />

              {/* Project Cards Grid */}
              {filteredProjects.length === 0 ? (
                <div className="cloud-card p-12 text-center space-y-4">
                  <div className="w-11 h-11 rounded-xl border border-white/10 bg-[#0B0F17] flex items-center justify-center mx-auto">
                    <CloudIcon className="w-5 h-5 text-[#60A5FA]" />
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="text-base font-semibold text-white">
                      {t(
                        "No projects in this category yet",
                        "لا توجد مشاريع في هذا التصنيف حالياً",
                      )}
                    </h2>
                    <p className="text-xs text-[#94A3B8] max-w-md mx-auto leading-relaxed">
                      {t(
                        "Add a new project from a template, upload files, or link a public web endpoint to store and schedule it.",
                        "أضف مشروعاً جديداً من القوالب أو ارفع ملفاتك لبدء التخزين السحابي والجدولة على الخوادم المجانية.",
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAddModalOpen(true)}
                    className="h-10 inline-flex items-center gap-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-medium px-4 text-xs transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{t("Add New Project", "إضافة مشروع جديد")}</span>
                  </button>
                </div>
              ) : (
                <section
                  aria-label={t("Cloud Projects", "بطاقات المشاريع السحابية")}
                  className="grid grid-cols-1 lg:grid-cols-2 gap-4"
                >
                  {filteredProjects.map((proj) => {
                    const cat = getCategoryMeta(proj.category);
                    const CatIcon = cat.icon;
                    const projSession = sessions.find(
                      (s) =>
                        s.projectId === proj.id &&
                        (s.state === "running" ||
                          s.state === "evaluating_idle" ||
                          s.state === "blocked"),
                    );
                    const isRunning = projSession?.state === "running";
                    const isBlocked = projSession?.state === "blocked";

                    return (
                      <article
                        key={proj.id}
                        data-testid={`cloud-project-${proj.id}`}
                        className="cloud-card cloud-card-hover p-5 flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-3">
                          {/* Card Header */}
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-lg border border-white/[0.08] bg-[#0B0F17] flex items-center justify-center shrink-0">
                                <CatIcon className={`w-5 h-5 ${cat.colorClass}`} />
                              </div>
                              <div className="min-w-0">
                                <h3 className="text-base font-semibold text-white truncate">
                                  {proj.name}
                                </h3>
                                <div className="text-xs text-[#94A3B8] font-mono truncate mt-0.5 tabular-nums">
                                  {proj.analysis.runtimeLabel} ·{" "}
                                  {formatBytes(proj.storageBytes)} ·{" "}
                                  {proj.analysis.fileCount}{" "}
                                  {t("files", "ملفات")}
                                </div>
                              </div>
                            </div>

                            {/* Clean Semantic Status Text */}
                            <span
                              className={`text-xs font-mono shrink-0 ${
                                isRunning
                                  ? "text-[#60A5FA]"
                                  : isBlocked
                                    ? "text-red-400"
                                    : "text-emerald-400"
                              }`}
                            >
                              {isRunning
                                ? t("Running", "قيد التشغيل")
                                : isBlocked
                                  ? t("Blocked", "متوقف")
                                  : t("Ready", "جاهز")}
                            </span>
                          </div>

                          {/* Description */}
                          <p className="text-xs text-[#CBD5E1] leading-relaxed line-clamp-2 min-h-[2.4em]">
                            {proj.description ||
                              t(
                                `${cat.label} stored in isolated cloud workspace and ready for on-demand launch.`,
                                `${cat.label} محفوظ في التخزين السحابي المعزول وجاهز للتشغيل عند الطلب.`,
                              )}
                          </p>

                          {/* Unboxed Inline Resource Metadata */}
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-[11px] font-mono text-[#94A3B8] tabular-nums">
                            <span>
                              CPU: {proj.analysis.estimatedCpuCores} vCore
                            </span>
                            <span className="text-white/20">·</span>
                            <span>
                              RAM: {proj.analysis.estimatedRamMb} MB
                            </span>
                            <span className="text-white/20">·</span>
                            <span>
                              GPU:{" "}
                              {proj.analysis.gpuRequired
                                ? `${proj.analysis.estimatedGpuVramMb}MB`
                                : t("None", "بدون")}
                            </span>
                            <span className="text-white/20">·</span>
                            <span className="text-[#CBD5E1]">
                              {proj.analysis.splitable
                                ? t("Multi Worker", "متعدد العقد")
                                : t("Single Worker", "عقدة واحدة")}
                            </span>
                          </div>
                        </div>

                        {/* Bottom Action Bar */}
                        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-white/[0.06]">
                          <button
                            type="button"
                            onClick={() => handleLaunch(proj.id)}
                            disabled={launchingId === proj.id}
                            className="h-9 flex-1 min-w-[130px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-medium px-3.5 text-xs transition-colors disabled:opacity-50"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>
                              {launchingId === proj.id
                                ? t("Preparing...", "جارٍ التجهيز...")
                                : t("Launch", "تشغيل سحابي")}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleOpenScheduler(proj)}
                            className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#0B0F17] hover:border-white/20 px-3 text-xs font-medium text-[#E2E8F0] transition-colors whitespace-nowrap"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5 text-[#94A3B8]" />
                            <span>{t("Schedule", "الجدولة")}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setStorageTargetId(proj.id);
                              setSection("storage");
                            }}
                            className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#0B0F17] hover:border-white/20 px-3 text-xs font-medium text-[#E2E8F0] transition-colors whitespace-nowrap"
                          >
                            <FolderKanban className="w-3.5 h-3.5 text-[#94A3B8]" />
                            <span>{t("Files", "الملفات")}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteProject(proj.id)}
                            className="h-9 w-9 flex items-center justify-center rounded-lg border border-white/[0.08] bg-[#0B0F17] text-[#94A3B8] hover:text-red-400 hover:border-red-500/40 transition-colors"
                            title={t("Delete project", "حذف المشروع")}
                            aria-label={t("Delete project", "حذف المشروع")}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </section>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Intelligent Scheduler Drawer */}
      <SchedulerDrawer
        open={schedulerDrawer.open}
        project={schedulerDrawer.project}
        projects={projects}
        decision={schedulerDrawer.decision}
        providers={providers}
        loading={schedulerDrawer.loading}
        onClose={() =>
          setSchedulerDrawer((prev) => ({ ...prev, open: false }))
        }
        onSelectProject={(proj) => handleOpenScheduler(proj)}
        onLaunch={(projectId) => handleLaunch(projectId)}
        onGoToProviders={() => {
          setActiveSession(null);
          setSection("providers");
        }}
      />

      {/* New Project Modal */}
      <AddProjectModal
        open={addModalOpen}
        existingProjects={projects}
        onClose={() => setAddModalOpen(false)}
        onOpenStorage={(projectId) => {
          setStorageTargetId(projectId);
          setActiveSession(null);
          setSection("storage");
        }}
        onCreated={async (proj, autoLaunch) => {
          await loadOverview();
          if (autoLaunch) {
            await handleLaunch(proj.id);
          }
        }}
      />
    </div>
  );
}
