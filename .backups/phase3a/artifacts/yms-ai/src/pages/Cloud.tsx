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
  MemoryStick,
  Monitor,
  GitBranch,
  Zap,
  Sparkles,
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

const SECTION_TITLES: Record<SectionView, string> = {
  all: "مكتبة المشاريع",
  game: "الألعاب السحابية",
  application: "التطبيقات",
  web: "مشاريع الويب",
  ai: "مشاريع الذكاء الاصطناعي",
  storage: "التخزين السحابي",
  providers: "الخوادم المجانية",
  sessions: "الجلسات النشطة",
};

function getCategoryStyle(category: ProjectCategory) {
  switch (category) {
    case "game":
      return {
        label: "لعبة سحابية",
        icon: Gamepad2,
        boxClass: "text-[#38BDF8] bg-[#0EA5E9]/15 border-[#0EA5E9]/30",
      };
    case "ai":
      return {
        label: "ذكاء اصطناعي",
        icon: Cpu,
        boxClass: "text-[#A78BFA] bg-[#8B5CF6]/15 border-[#8B5CF6]/30",
      };
    case "application":
      return {
        label: "تطبيق سحابي",
        icon: AppWindow,
        boxClass: "text-[#FBBF24] bg-[#F59E0B]/15 border-[#F59E0B]/30",
      };
    default:
      return {
        label: "مشروع ويب",
        icon: Globe,
        boxClass: "text-[#34D399] bg-[#10B981]/15 border-[#10B981]/30",
      };
  }
}

export default function Cloud() {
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
        err instanceof Error ? err.message : "تعذّر الاتصال بمنصة السحابة",
      );
    } finally {
      setLoading(false);
    }
  }, []);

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
        err instanceof Error ? err.message : "فشل تشغيل الجلسة السحابية",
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
      setError(err instanceof Error ? err.message : "تعذّر تحليل الجدولة");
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
      setError(err instanceof Error ? err.message : "فشل حذف المشروع");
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
    quotaSummary.storageUsedBytes > 0 ? Math.max(2, Math.min(100, rawStoragePct)) : 0;

  const navItems: {
    id: SectionView;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count: number;
  }[] = [
    { id: "all", label: "الكل", icon: CloudIcon, count: projects.length },
    {
      id: "game",
      label: "الألعاب",
      icon: Gamepad2,
      count: projects.filter((p) => p.category === "game").length,
    },
    {
      id: "application",
      label: "التطبيقات",
      icon: AppWindow,
      count: projects.filter((p) => p.category === "application").length,
    },
    {
      id: "web",
      label: "مشاريع الويب",
      icon: Globe,
      count: projects.filter((p) => p.category === "web").length,
    },
    {
      id: "ai",
      label: "الذكاء الاصطناعي",
      icon: Cpu,
      count: projects.filter((p) => p.category === "ai").length,
    },
  ];

  const infraItems: {
    id: SectionView;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
    kind: "storage" | "providers" | "sessions";
  }[] = [
    {
      id: "storage",
      label: "التخزين السحابي",
      icon: FolderKanban,
      kind: "storage",
    },
    {
      id: "providers",
      label: "الخوادم المجانية",
      icon: Server,
      count: healthyWorkersCount,
      kind: "providers",
    },
    {
      id: "sessions",
      label: "الجلسات النشطة",
      icon: Activity,
      count: activeSessionsCount > 0 ? activeSessionsCount : sessions.length,
      kind: "sessions",
    },
  ];

  return (
    <div
      className="cloud-workspace min-h-screen flex bg-[#090D16] text-[#F8FAFC] relative overflow-x-hidden"
      dir="rtl"
    >
      {/* Subtle Ambient Background Lighting */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          backgroundImage:
            "radial-gradient(ellipse 60% 45% at 85% 0%, rgba(14,165,233,0.09), transparent 70%), radial-gradient(ellipse 50% 45% at 10% 100%, rgba(139,92,246,0.07), transparent 70%)",
        }}
      />

      {/* Mobile/Tablet Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/70 backdrop-blur-xs md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Balanced 260px Collapsible Sidebar */}
      <aside
        className={`fixed md:sticky top-0 right-0 z-40 h-screen w-[260px] shrink-0 flex flex-col border-l border-white/[0.08] bg-[#0B101B]/95 backdrop-blur-md transition-transform duration-200 ${
          sidebarOpen ? "translate-x-0" : "translate-x-full md:translate-x-0"
        }`}
      >
        {/* Brand Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#0EA5E9]/25 to-[#8B5CF6]/20 border border-[#38BDF8]/30 flex items-center justify-center shadow-[0_0_18px_rgba(14,165,233,0.18)]">
              <CloudIcon className="w-4.5 h-4.5 text-[#38BDF8]" />
            </div>
            <div>
              <div className="text-sm font-bold text-[#F8FAFC] leading-tight">
                YMS Cloud
              </div>
              <div className="text-[11px] font-cloud-mono text-[#94A3B8]">
                Distributed Compute
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="md:hidden min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[#94A3B8] hover:text-white hover:bg-white/5"
            aria-label="إغلاق القائمة"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          {/* Workspace Section */}
          <div className="space-y-1">
            <div className="px-2.5 pb-1.5 text-[11px] font-semibold text-[#64748B]">
              مساحة العمل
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
                  className={`relative w-full min-h-[42px] flex items-center justify-between px-3 rounded-xl text-xs font-medium transition-all duration-150 ${
                    active
                      ? "bg-[#111827] text-[#38BDF8] border border-white/[0.1] shadow-[0_0_16px_rgba(14,165,233,0.1)]"
                      : "text-[#CBD5E1] hover:bg-white/[0.04] border border-transparent"
                  }`}
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute right-0 top-2 bottom-2 w-1 rounded-l-full bg-[#38BDF8] shadow-[0_0_10px_#38BDF8]"
                    />
                  )}
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? "text-[#38BDF8]" : "text-[#94A3B8]"
                      }`}
                    />
                    <span>{item.label}</span>
                  </span>
                  <span
                    className={`font-cloud-mono text-[11px] rounded-full px-2 py-0.5 ${
                      active
                        ? "bg-[#0EA5E9]/20 text-[#38BDF8]"
                        : "bg-white/[0.05] text-[#94A3B8]"
                    }`}
                  >
                    {item.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Infrastructure Section */}
          <div className="space-y-1">
            <div className="px-2.5 pb-1.5 text-[11px] font-semibold text-[#64748B]">
              البنية التحتية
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
                  className={`relative w-full min-h-[42px] flex items-center justify-between px-3 rounded-xl text-xs font-medium transition-all duration-150 ${
                    active
                      ? "bg-[#111827] text-[#38BDF8] border border-white/[0.1] shadow-[0_0_16px_rgba(14,165,233,0.1)]"
                      : "text-[#CBD5E1] hover:bg-white/[0.04] border border-transparent"
                  }`}
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute right-0 top-2 bottom-2 w-1 rounded-l-full bg-[#38BDF8] shadow-[0_0_10px_#38BDF8]"
                    />
                  )}
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        item.kind === "sessions" && activeSessionsCount > 0
                          ? "text-[#10B981] animate-pulse"
                          : active
                            ? "text-[#38BDF8]"
                            : "text-[#94A3B8]"
                      }`}
                    />
                    <span>{item.label}</span>
                  </span>
                  {item.count !== undefined && (
                    <span className="inline-flex items-center gap-1.5 font-cloud-mono text-[11px] rounded-full px-2 py-0.5 bg-white/[0.05] text-[#CBD5E1]">
                      {item.kind === "providers" && healthyWorkersCount > 0 && (
                        <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                      )}
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>

        {/* Bottom Switch Links */}
        <div className="border-t border-white/[0.08] p-3 space-y-1.5 bg-[#090D16]/60">
          <Link
            href="/chat"
            className="min-h-[42px] flex items-center gap-2.5 px-3 rounded-xl border border-white/[0.06] bg-[#111827]/70 hover:border-[#0EA5E9]/40 text-xs font-medium text-[#E2E8F0] transition-colors"
          >
            <MessageSquare className="w-4 h-4 text-[#38BDF8] shrink-0" />
            <span>الانتقال إلى YMS AI Chat</span>
          </Link>
          <Link
            href="/"
            className="min-h-[40px] flex items-center gap-2.5 px-3 rounded-xl text-xs text-[#94A3B8] hover:bg-white/[0.04] hover:text-white transition-colors"
          >
            <HomeIcon className="w-4 h-4 shrink-0" />
            <span>الصفحة الرئيسية</span>
          </Link>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col">
        {/* Glassmorphic Top Header */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-4 border-b border-white/[0.08] bg-[#090D16]/80 backdrop-blur-md px-4 md:px-6 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="md:hidden min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border border-white/[0.08] bg-[#111827] text-[#E2E8F0]"
              aria-label="فتح القائمة"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="min-w-0 flex items-center gap-3">
              <div className="text-xs md:text-sm font-medium text-[#94A3B8] truncate">
                <span>YMS Cloud / Workspace / </span>
                <span className="text-[#F8FAFC] font-bold">
                  {activeSession
                    ? `جلسة ${activeSession.id}`
                    : SECTION_TITLES[section]}
                </span>
              </div>

              <div
                className={`hidden sm:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-cloud-mono whitespace-nowrap shrink-0 ${
                  error
                    ? "border-[#EF4444]/35 bg-[#EF4444]/10 text-[#FCA5A5]"
                    : "border-[#10B981]/30 bg-[#10B981]/10 text-[#6EE7B7]"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    error ? "bg-[#EF4444]" : "bg-[#10B981] animate-pulse"
                  }`}
                />
                {error ? "System Degraded" : "System Online"}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            data-testid="button-cloud-add-project"
            className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-gradient-to-l from-[#0EA5E9] to-[#38BDF8] text-[#041421] font-bold px-4 text-xs whitespace-nowrap shrink-0 shadow-[0_0_20px_rgba(14,165,233,0.28)] hover:brightness-110 transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>+ مشروع جديد</span>
          </button>
        </header>

        <main className="flex-1 p-4 md:p-6 max-w-7xl w-full mx-auto space-y-6">
          {error && (
            <div className="rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 px-4 py-3 text-xs text-[#FCA5A5]">
              {error}
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="cloud-card p-4 h-28 animate-pulse bg-[#111827]/70"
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
            <div className="cloud-card overflow-hidden">
              <div className="border-b border-white/[0.08] px-5 py-3.5 flex items-center justify-between bg-[#090D16]/40">
                <h2 className="text-sm font-bold text-[#F8FAFC] flex items-center gap-2">
                  <Activity className="w-4 h-4 text-[#10B981]" />
                  الجلسات النشطة وسجل التشغيل ({sessions.length})
                </h2>
                <span className="text-xs font-cloud-mono text-[#94A3B8]">
                  On-Demand Runtime
                </span>
              </div>
              {sessions.length === 0 ? (
                <div className="p-10 text-center text-xs text-[#94A3B8]">
                  لا توجد جلسات تشغيل حالياً. اختر مشروعاً من المكتبة واضغط «تشغيل سحابي».
                </div>
              ) : (
                <div className="divide-y divide-white/[0.06]">
                  {sessions.map((s) => {
                    const proj = projects.find((p) => p.id === s.projectId);
                    const isRunning = s.state === "running";
                    return (
                      <div
                        key={s.id}
                        className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-white/[0.02] transition-colors"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2.5">
                            <span className="text-sm font-bold text-[#F8FAFC]">
                              {proj?.name ?? s.projectId}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-cloud-mono ${
                                isRunning
                                  ? "border-[#10B981]/30 bg-[#10B981]/10 text-[#6EE7B7]"
                                  : "border-white/[0.1] bg-[#090D16] text-[#94A3B8]"
                              }`}
                            >
                              {isRunning && (
                                <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] animate-pulse" />
                              )}
                              {s.state}
                            </span>
                          </div>
                          <div className="text-xs text-[#94A3B8]">
                            {s.stateReason}
                          </div>
                          <div className="text-[11px] font-cloud-mono text-[#64748B]">
                            Workers: {s.workerNames.join(" + ") || "None"} · Mode:{" "}
                            {s.streamMode}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveSession(s)}
                          className="min-h-[42px] rounded-xl border border-white/[0.08] bg-[#090D16] hover:border-[#0EA5E9] px-4 text-xs font-medium text-[#E2E8F0] transition-colors"
                        >
                          فتح واجهة التشغيل
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            /* Workspace Library View */
            <div className="space-y-6">
              {/* 4-Card Telemetry KPI Bar */}
              <section
                aria-label="مؤشرات البنية التحتية السحابية"
                className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch"
              >
                {/* KPI 1: Persistent Storage */}
                <div className="cloud-card cloud-card-hover p-4 flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#94A3B8]">
                      التخزين السحابي الدائم
                    </span>
                    <div className="w-7 h-7 rounded-lg bg-[#0EA5E9]/10 border border-[#0EA5E9]/25 flex items-center justify-center">
                      <HardDrive className="w-3.5 h-3.5 text-[#38BDF8]" />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <span dir="ltr" className="text-base font-bold font-cloud-mono text-[#F8FAFC]">
                        {formatBytes(quotaSummary.storageUsedBytes)}{" "}
                        <span className="text-xs font-normal text-[#64748B]">
                          / {formatBytes(quotaSummary.storageLimitBytes)}
                        </span>
                      </span>
                      <span dir="ltr" className="text-[11px] font-cloud-mono text-[#38BDF8]">
                        {storagePctDisplay}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#090D16] overflow-hidden border border-white/[0.06]">
                      <div
                        className="h-full rounded-full bg-gradient-to-l from-[#0EA5E9] to-[#38BDF8] transition-all duration-300"
                        style={{ width: `${storageBarWidth}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* KPI 2: Provider Pool */}
                <div className="cloud-card cloud-card-hover p-4 flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#94A3B8]">
                      تجمع الخوادم المجانية
                    </span>
                    <div className="w-7 h-7 rounded-lg bg-[#10B981]/10 border border-[#10B981]/25 flex items-center justify-center">
                      <Server className="w-3.5 h-3.5 text-[#10B981]" />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="text-base font-bold font-cloud-mono text-[#F8FAFC]">
                      {healthyWorkersCount} خوادم متاحة
                    </div>
                    <div className="flex items-center gap-2 text-xs text-[#94A3B8] font-cloud-mono">
                      <span className="inline-flex items-center gap-1 text-[#10B981]">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                        مستقر
                      </span>
                      <span>·</span>
                      <span>Latency: {avgLatencyMs}ms</span>
                    </div>
                  </div>
                </div>

                {/* KPI 3: Active Workers */}
                <div className="cloud-card cloud-card-hover p-4 flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#94A3B8]">
                      الجلسات النشطة
                    </span>
                    <div className="w-7 h-7 rounded-lg bg-[#F59E0B]/10 border border-[#F59E0B]/25 flex items-center justify-center">
                      <Activity className="w-3.5 h-3.5 text-[#F59E0B]" />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="text-base font-bold font-cloud-mono text-[#F8FAFC]">
                      {activeSessionsCount} جلسات نشطة
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-[#F59E0B]">
                      <Zap className="w-3.5 h-3.5 shrink-0" />
                      <span className="font-cloud-mono">On-Demand Active</span>
                    </div>
                  </div>
                </div>

                {/* KPI 4: YMS AI Orchestrator Status */}
                <div className="cloud-card cloud-card-hover p-4 flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#94A3B8]">
                      منظم الموقع الذكي
                    </span>
                    <div className="w-7 h-7 rounded-lg bg-[#8B5CF6]/10 border border-[#8B5CF6]/25 flex items-center justify-center">
                      <Sparkles className="w-3.5 h-3.5 text-[#A78BFA]" />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold font-cloud-mono text-[#F8FAFC] truncate">
                        YMS AI: Active
                      </div>
                      <div className="text-[11px] text-[#94A3B8] mt-0.5 truncate">
                        {overview?.aiOrchestrator?.activeModel ?? "YMS-Neural-Orchestrator"} · مفعّل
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
                      className="min-h-[34px] rounded-lg border border-[#8B5CF6]/35 bg-[#8B5CF6]/15 hover:bg-[#8B5CF6]/25 px-3 text-[11px] font-semibold text-[#DDD6FE] whitespace-nowrap shrink-0 transition-colors"
                    >
                      فحص YMS AI
                    </button>
                  </div>
                </div>
              </section>

              {/* YMS AI Site-Wide Orchestrator Command Hub */}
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
                  <div className="w-12 h-12 rounded-2xl border border-[#38BDF8]/30 bg-[#0EA5E9]/10 flex items-center justify-center mx-auto">
                    <CloudIcon className="w-6 h-6 text-[#38BDF8]" />
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="text-base font-bold text-[#F8FAFC]">
                      لا توجد مشاريع في هذا التصنيف حالياً
                    </h2>
                    <p className="text-xs text-[#94A3B8] max-w-md mx-auto leading-relaxed">
                      أضف مشروعاً جديداً (لعبة HTML5، تطبيق ويب، أو خط معالجة AI) لبدء التخزين السحابي والجدولة الذكية على خوادم مجانية.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAddModalOpen(true)}
                    className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-gradient-to-l from-[#0EA5E9] to-[#38BDF8] text-[#041421] font-bold px-5 text-xs shadow-[0_0_20px_rgba(14,165,233,0.25)]"
                  >
                    <Plus className="w-4 h-4" />
                    إضافة مشروع جديد
                  </button>
                </div>
              ) : (
                <section
                  aria-label="بطاقات المشاريع السحابية"
                  className="grid grid-cols-1 lg:grid-cols-2 gap-4"
                >
                  {filteredProjects.map((proj) => {
                    const cat = getCategoryStyle(proj.category);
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
                              <div
                                className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${cat.boxClass}`}
                              >
                                <CatIcon className="w-5 h-5" />
                              </div>
                              <div className="min-w-0">
                                <h3 className="text-base font-bold text-[#F8FAFC] truncate">
                                  {proj.name}
                                </h3>
                                <div className="text-xs text-[#94A3B8] font-cloud-mono truncate mt-0.5">
                                  {proj.analysis.runtimeLabel} ·{" "}
                                  {formatBytes(proj.storageBytes)} ·{" "}
                                  {proj.analysis.fileCount} ملف
                                </div>
                              </div>
                            </div>

                            {/* Status Badge */}
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-cloud-mono shrink-0 ${
                                isRunning
                                  ? "border-[#0EA5E9]/35 bg-[#0EA5E9]/10 text-[#38BDF8]"
                                  : isBlocked
                                    ? "border-[#EF4444]/35 bg-[#EF4444]/10 text-[#FCA5A5]"
                                    : "border-[#10B981]/30 bg-[#10B981]/10 text-[#6EE7B7]"
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  isRunning
                                    ? "bg-[#38BDF8] animate-pulse"
                                    : isBlocked
                                      ? "bg-[#EF4444]"
                                      : "bg-[#10B981]"
                                }`}
                              />
                              {isRunning
                                ? "Running"
                                : isBlocked
                                  ? "Blocked"
                                  : "Ready"}
                            </span>
                          </div>

                          {/* Project Description (max 2 lines) */}
                          <p className="text-xs text-[#CBD5E1] leading-relaxed line-clamp-2 min-h-[2.4em]">
                            {proj.description ||
                              `${cat.label} محفوظ في التخزين السحابي المعزول وجاهز للتشغيل عند الطلب.`}
                          </p>

                          {/* Tech Spec Capsules */}
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px] font-cloud-mono">
                            <span className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#090D16] px-2.5 py-1 text-[#CBD5E1]">
                              <Cpu className="w-3 h-3 text-[#38BDF8]" />
                              CPU: {proj.analysis.estimatedCpuCores} vCore
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#090D16] px-2.5 py-1 text-[#CBD5E1]">
                              <MemoryStick className="w-3 h-3 text-[#10B981]" />
                              RAM: {proj.analysis.estimatedRamMb} MB
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#090D16] px-2.5 py-1 text-[#CBD5E1]">
                              <Monitor className="w-3 h-3 text-[#F59E0B]" />
                              GPU:{" "}
                              {proj.analysis.gpuRequired
                                ? `${proj.analysis.estimatedGpuVramMb}MB`
                                : "None"}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-md border border-[#8B5CF6]/25 bg-[#8B5CF6]/10 px-2.5 py-1 text-[#DDD6FE]">
                              <GitBranch className="w-3 h-3 text-[#A78BFA]" />
                              Mode:{" "}
                              {proj.analysis.splitable
                                ? "Multi Worker"
                                : "Single Worker"}
                            </span>
                          </div>
                        </div>

                        {/* Bottom Action Bar */}
                        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-white/[0.06]">
                          <button
                            type="button"
                            onClick={() => handleLaunch(proj.id)}
                            disabled={launchingId === proj.id}
                            className="min-h-[42px] flex-1 min-w-[140px] inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-l from-[#0EA5E9] to-[#38BDF8] text-[#041421] font-bold px-4 text-xs shadow-[0_0_16px_rgba(14,165,233,0.22)] hover:brightness-110 transition-all disabled:opacity-50"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>
                              {launchingId === proj.id
                                ? "جارٍ التجهيز..."
                                : "تشغيل سحابي"}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleOpenScheduler(proj)}
                            className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#090D16] hover:border-[#8B5CF6]/50 px-3.5 text-xs font-medium text-[#E2E8F0] transition-colors whitespace-nowrap"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5 text-[#A78BFA]" />
                            <span>تنظيم YMS AI</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setStorageTargetId(proj.id);
                              setSection("storage");
                            }}
                            className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#090D16] hover:border-[#38BDF8]/50 px-3.5 text-xs font-medium text-[#E2E8F0] transition-colors whitespace-nowrap"
                          >
                            <FolderKanban className="w-3.5 h-3.5 text-[#38BDF8]" />
                            <span>إدارة الملفات</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteProject(proj.id)}
                            className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border border-white/[0.08] bg-[#090D16] text-[#94A3B8] hover:text-[#FCA5A5] hover:border-[#EF4444]/40 transition-colors"
                            title="حذف المشروع"
                            aria-label="حذف المشروع"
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

      {/* Intelligent Scheduler 5-Step Drawer */}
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
