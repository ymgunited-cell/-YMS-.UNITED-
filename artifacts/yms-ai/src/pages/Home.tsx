import { useState, useRef } from "react";
import { Link } from "wouter";
import {
  motion,
  useScroll,
  useTransform,
  useSpring,
  AnimatePresence,
} from "framer-motion";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Cloud,
  Cpu,
  FileCode2,
  FolderGit2,
  History,
  Languages,
  Layers,
  Menu,
  MessageSquare,
  MonitorPlay,
  ShieldCheck,
  Sparkles,
  Workflow,
  X,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { LanguageToggle } from "@/components/LanguageToggle";

type FeatureCategory = "all" | "ai" | "cloud";

interface PlatformFeature {
  id: string;
  num: string;
  category: "ai" | "cloud";
  icon: React.ComponentType<{ className?: string }>;
  accentClass: string;
  titleEn: string;
  titleAr: string;
  descEn: string;
  descAr: string;
  highlightsEn: [string, string];
  highlightsAr: [string, string];
  href: "/chat" | "/cloud";
  ctaEn: string;
  ctaAr: string;
}

const PLATFORM_FEATURES: PlatformFeature[] = [
  {
    id: "streaming-chat",
    num: "01",
    category: "ai",
    icon: MessageSquare,
    accentClass: "text-sky-400",
    titleEn: "Real-Time AI Engineering Chat",
    titleAr: "محادثة هندسية فورية مع الذكاء الاصطناعي",
    descEn:
      "Stream structured technical answers, clean Markdown, and syntax-formatted code blocks while keeping every conversation organized and searchable.",
    descAr:
      "احصل على إجابات برمجية ومعمارية فورية مع تنسيق منظم للأكواد وحفظ كامل لسجل المحادثات والرجوع إليه في أي وقت.",
    highlightsEn: ["Live SSE response streaming", "Persistent conversation history"],
    highlightsAr: ["تدفق فوري ومباشر للردود", "حفظ وإدارة سجل المحادثات"],
    href: "/chat",
    ctaEn: "Open Chat",
    ctaAr: "فتح المحادثة",
  },
  {
    id: "multimodal-context",
    num: "02",
    category: "ai",
    icon: FileCode2,
    accentClass: "text-indigo-400",
    titleEn: "File Context, Voice & Image Tools",
    titleAr: "تحليل الملفات والأوامر الصوتية والصور",
    descEn:
      "Attach source files directly into your prompt context, dictate queries via speech recognition, generate visuals, or stylize attached images.",
    descAr:
      "أرفق ملفات الكود والنصوص مباشرة في المحادثة، أو استخدم الإدخال الصوتي، أو أنشئ الصور وحوّلها بسهولة.",
    highlightsEn: ["Code & document file upload", "Prompt image generation & styling"],
    highlightsAr: ["إرفاق ملفات الكود والمستندات", "إنشاء الصور وتعديلها من المحادثة"],
    href: "/chat",
    ctaEn: "Try in Chat",
    ctaAr: "جرّب في المحادثة",
  },
  {
    id: "cloud-workspaces",
    num: "03",
    category: "cloud",
    icon: FolderGit2,
    accentClass: "text-emerald-400",
    titleEn: "Isolated Cloud Project Workspaces",
    titleAr: "مساحات عمل معزولة للمشاريع السحابية",
    descEn:
      "Launch from curated templates, upload project bundles, or connect public web endpoints inside isolated storage with strict secret-file filtering.",
    descAr:
      "أنشئ مشاريعك من القوالب الجاهزة أو ارفع ملفاتك أو اربط روابط الويب داخل بيئة معزولة تحجب الملفات الحساسة تلقائياً.",
    highlightsEn: ["Templates, file upload & URL import", "Isolated per-project storage quotas"],
    highlightsAr: ["قوالب جاهزة ورفع ملفات وروابط", "عزل التخزين وحماية الأسرار"],
    href: "/cloud",
    ctaEn: "Open Cloud",
    ctaAr: "فتح السحابة",
  },
  {
    id: "ai-orchestrator",
    num: "04",
    category: "cloud",
    icon: Workflow,
    accentClass: "text-blue-400",
    titleEn: "AI Orchestrator & 5-Step Scheduler",
    titleAr: "المنظم الذكي وخطة الجدولة الخماسية",
    descEn:
      "Automatically evaluate CPU, RAM, GPU, and task-splitting suitability before dispatching work—with full transparency into every scheduling step.",
    descAr:
      "تحليل تلقائي لمتطلبات المعالج والذاكرة وإمكانية توزيع المهام عبر خطة واضحة من 5 خطوات قبل بدء التشغيل.",
    highlightsEn: ["Natural-language site orchestration", "5-step execution plan inspector"],
    highlightsAr: ["توجيه المهام بأوامر طبيعية", "لوحة تفصيلية لخطة الجدولة"],
    href: "/cloud",
    ctaEn: "Inspect Scheduler",
    ctaAr: "استعراض المجدول",
  },
  {
    id: "zero-cost-pool",
    num: "05",
    category: "cloud",
    icon: ShieldCheck,
    accentClass: "text-emerald-400",
    titleEn: "Zero-Cost Guard & Free Provider Pool",
    titleAr: "حماية التكلفة الصفرية وتجميعة الخوادم",
    descEn:
      "Route workloads exclusively across verified free-tier, self-hosted, and local nodes with live latency probing and SSRF endpoint validation.",
    descAr:
      "توجيه المهام حصرياً إلى الخوادم المجانية والمحلية مع فحص سرعة الاستجابة ومنع التحويل لأي خدمة مدفوعة أو روابط داخلية.",
    highlightsEn: ["Paid provider fallback blocked", "Real-time node health & latency check"],
    highlightsAr: ["منع تام للمزودين المدفوعين", "فحص مباشر لحالة واستجابة الخوادم"],
    href: "/cloud",
    ctaEn: "View Providers",
    ctaAr: "عرض الخوادم",
  },
  {
    id: "snapshots-stream",
    num: "06",
    category: "cloud",
    icon: History,
    accentClass: "text-amber-300",
    titleEn: "Snapshots, Failover & Live Stream",
    titleAr: "النسخ الاحتياطية وتجاوز الفشل والمعاينة",
    descEn:
      "Preview running apps inside a sandboxed viewport, protect active background jobs from idle sleep, test failover, and restore snapshots anytime.",
    descAr:
      "عاين تشغيل المشاريع في نافذة معزولة، واحمِ المهام النشطة من الإيقاف التلقائي، مع حفظ واستعادة اللقطات الاحتياطية في لحظات.",
    highlightsEn: ["One-click snapshot & restore", "Sandboxed runtime preview & logs"],
    highlightsAr: ["حفظ واستعادة اللقطات بضغطة واحدة", "معاينة حية وسجل تشغيل مباشر"],
    href: "/cloud",
    ctaEn: "Manage Sessions",
    ctaAr: "إدارة الجلسات",
  },
];

export default function Home() {
  const { isArabic, t } = useLanguage();
  const [featureFilter, setFeatureFilter] = useState<FeatureCategory>("all");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const heroRef = useRef<HTMLElement>(null);
  const showcaseRef = useRef<HTMLElement>(null);

  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 26,
    restDelta: 0.001,
  });

  const { scrollYProgress: heroScroll } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });
  const heroBgY = useTransform(heroScroll, [0, 1], ["0%", "20%"]);
  const heroBgOpacity = useTransform(heroScroll, [0, 0.9], [0.3, 0.06]);
  const heroCardY = useTransform(heroScroll, [0, 1], [0, -40]);

  const { scrollYProgress: showcaseScroll } = useScroll({
    target: showcaseRef,
    offset: ["start end", "end start"],
  });
  const leftShowcaseY = useTransform(showcaseScroll, [0, 1], [44, -28]);
  const rightShowcaseY = useTransform(showcaseScroll, [0, 1], [72, -44]);

  const visibleFeatures =
    featureFilter === "all"
      ? PLATFORM_FEATURES
      : PLATFORM_FEATURES.filter((f) => f.category === featureFilter);

  const navLinks = [
    { href: "#features", label: t("Features", "المميزات"), isRoute: false },
    { href: "#showcase", label: t("Workflow", "آلية العمل"), isRoute: false },
    { href: "#architecture", label: t("Security", "الأمان والبنية"), isRoute: false },
    { href: "/cloud", label: t("Cloud Workspace", "مساحة السحابة"), isRoute: true },
  ];

  return (
    <div
      dir="ltr"
      className="min-h-screen yms-aurora-bg text-[#F8FAFC] flex flex-col relative selection:bg-[#2563EB]/40 selection:text-white overflow-x-clip"
    >
      {/* Top Scroll Progress Indicator */}
      <motion.div
        aria-hidden="true"
        style={{ scaleX: smoothProgress }}
        className="fixed top-0 left-0 right-0 h-[2.5px] origin-left bg-gradient-to-r from-[#2563EB] via-[#38BDF8] to-[#34D399] z-50"
      />

      {/* Semantic Sticky Site Header */}
      <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#070B14]/85 backdrop-blur-md">
        <div className="max-w-7xl mx-auto h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          {/* Brand */}
          <Link
            href="/"
            className="flex items-center gap-2.5 shrink-0 hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] rounded-lg"
          >
            <img
              src="/images/logo.png"
              alt="YMS AI"
              data-testid="img-logo"
              className="w-7 h-7 object-contain"
            />
            <span className="font-semibold text-base tracking-tight text-white whitespace-nowrap">
              YMS AI
            </span>
          </Link>

          {/* Desktop Navigation */}
          <nav
            aria-label={t("Primary navigation", "التنقل الرئيسي")}
            className="hidden md:flex items-center gap-7 lg:gap-8 text-sm text-[#94A3B8]"
          >
            {navLinks.map((item) =>
              item.isRoute ? (
                <Link
                  key={item.href}
                  href={item.href}
                  className="hover:text-white transition-colors whitespace-nowrap shrink-0 py-1"
                >
                  {item.label}
                </Link>
              ) : (
                <a
                  key={item.href}
                  href={item.href}
                  className="hover:text-white transition-colors whitespace-nowrap shrink-0 py-1"
                >
                  {item.label}
                </a>
              ),
            )}
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <LanguageToggle />
            <Link
              href="/chat"
              className="hidden sm:inline-flex items-center gap-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <MessageSquare className="w-4 h-4" />
              <span>{t("Open Chat", "ابدأ المحادثة")}</span>
            </Link>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-label={t("Toggle navigation menu", "فتح قائمة التنقل")}
              className="md:hidden h-9 w-9 inline-flex items-center justify-center rounded-lg border border-white/10 bg-[#0F172A]/80 text-[#E2E8F0] hover:text-white transition-colors"
            >
              {mobileMenuOpen ? (
                <X className="w-4 h-4" />
              ) : (
                <Menu className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {/* Responsive Mobile Navigation Drawer */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.nav
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              aria-label={t("Mobile navigation", "تنقل الجوال")}
              className="md:hidden overflow-hidden border-t border-white/[0.08] bg-[#090F1E]"
            >
              <div className="px-4 py-4 flex flex-col gap-2 text-sm text-[#CBD5E1]">
                {navLinks.map((item) =>
                  item.isRoute ? (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className="px-3 py-2.5 rounded-lg hover:bg-white/[0.05] hover:text-white transition-colors"
                    >
                      {item.label}
                    </Link>
                  ) : (
                    <a
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className="px-3 py-2.5 rounded-lg hover:bg-white/[0.05] hover:text-white transition-colors"
                    >
                      {item.label}
                    </a>
                  ),
                )}
                <Link
                  href="/chat"
                  onClick={() => setMobileMenuOpen(false)}
                  className="mt-1 inline-flex items-center justify-center gap-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-medium px-4 py-2.5 rounded-lg transition-colors"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>{t("Open Chat", "ابدأ المحادثة")}</span>
                </Link>
              </div>
            </motion.nav>
          )}
        </AnimatePresence>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {/* Hero Section */}
        <section
          ref={heroRef}
          aria-labelledby="hero-heading"
          className="relative border-b border-white/[0.08] overflow-hidden"
        >
          <motion.div
            aria-hidden="true"
            style={{ y: heroBgY, opacity: heroBgOpacity }}
            className="absolute inset-0 pointer-events-none"
          >
            <img
              src="/images/hero-bg.png"
              alt=""
              className="w-full h-full object-cover scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-[#070B14]/55 via-[#070B14]/75 to-[#070B14]" />
          </motion.div>
          <div
            aria-hidden="true"
            className="absolute inset-0 yms-subtle-grid pointer-events-none"
          />

          <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 pb-16 sm:pt-20 sm:pb-20 lg:pt-24 lg:pb-24 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 space-y-6 text-left"
            >
              <div className="inline-flex items-center gap-2 text-xs font-medium text-[#38BDF8] bg-sky-500/10 border border-sky-400/20 rounded-lg px-3 py-1.5">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {t(
                    "Unified AI Engineering & Cloud Platform",
                    "منصة الذكاء الاصطناعي والهندسة السحابية المتكاملة",
                  )}
                </span>
              </div>

              <h1
                id="hero-heading"
                className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-white leading-[1.16]"
              >
                {t(
                  "Intelligent software engineering, built for clarity and control.",
                  "هندسة برمجية ذكية، مصممة للوضوح والدقة والتحكم الكامل.",
                )}
              </h1>

              <p className="text-base sm:text-lg text-[#CBD5E1] leading-relaxed max-w-xl">
                {t(
                  "Collaborate with streaming AI models, inspect files, orchestrate cloud projects, and preserve instant snapshots—inside one disciplined, distraction-free workspace.",
                  "تواصل مع نماذج الذكاء الاصطناعي، وحلّل ملفاتك، وأدر مشاريعك السحابية واحفظ نسخك الاحتياطية في بيئة عمل هادئة ومترابطة.",
                )}
              </p>

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-1">
                <Link
                  href="/chat"
                  data-testid="button-initialize"
                  className="inline-flex items-center justify-center gap-2.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-medium text-sm px-5 py-3 rounded-lg transition-all hover:-translate-y-0.5 whitespace-nowrap"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>{t("Start Engineering Chat", "ابدأ المحادثة الذكية")}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>

                <Link
                  href="/cloud"
                  data-testid="link-cloud-workspace"
                  className="inline-flex items-center justify-center gap-2.5 border border-white/15 bg-[#0F172A]/85 backdrop-blur-md hover:bg-[#16223B] hover:border-sky-400/35 text-[#F8FAFC] font-medium text-sm px-5 py-3 rounded-lg transition-all hover:-translate-y-0.5 whitespace-nowrap"
                >
                  <Cloud className="w-4 h-4 text-[#38BDF8]" />
                  <span>{t("Explore Cloud Console", "استكشف لوحة السحابة")}</span>
                </Link>
              </div>

              <div className="pt-4 border-t border-white/[0.08] flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#94A3B8]">
                <span>{t("Zero-Cost Enforced", "التزام التكلفة الصفرية")}</span>
                <span aria-hidden="true" className="text-white/25">·</span>
                <span>{t("Isolated Cloud Previews", "معاينة سحابية معزولة")}</span>
                <span aria-hidden="true" className="text-white/25">·</span>
                <span>{t("EN / AR Ready", "ترجمة فورية للعربية والإنجليزية")}</span>
              </div>
            </motion.div>

            {/* Right Column: Clean Platform Overview Card */}
            <motion.aside
              aria-label={t("Platform architecture summary", "ملخص بيئة المنصة")}
              initial={{ opacity: 0, y: 32, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.75, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
              style={{ y: heroCardY }}
              className="lg:col-span-6"
            >
              <div className="glass-panel rounded-2xl overflow-hidden">
                <div className="px-4 sm:px-5 py-3.5 border-b border-white/[0.08] bg-[#0B1222]/85 flex items-center justify-between text-xs text-[#94A3B8]">
                  <div className="flex items-center gap-2 font-medium text-white">
                    <Layers className="w-4 h-4 text-[#38BDF8]" />
                    <span>{t("Unified Workspace Architecture", "هيكل مساحة العمل الموحّدة")}</span>
                  </div>
                  <span className="font-mono text-emerald-400">
                    {t("Active & Verified", "جاهز ومفحوص")}
                  </span>
                </div>

                <div className="p-5 sm:p-6 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-left">
                    <div className="rounded-xl border border-white/[0.08] bg-[#080E1B]/90 p-3.5">
                      <p className="text-[11px] text-[#94A3B8]">
                        {t("Cost Governance", "سياسة التكلفة")}
                      </p>
                      <p className="text-sm font-semibold text-white mt-1">
                        {t("Zero-Cost Only", "مجاني بالكامل")}
                      </p>
                    </div>
                    <div className="rounded-xl border border-white/[0.08] bg-[#080E1B]/90 p-3.5">
                      <p className="text-[11px] text-[#94A3B8]">
                        {t("Execution Model", "بيئة التشغيل")}
                      </p>
                      <p className="text-sm font-semibold text-emerald-400 mt-1">
                        {t("Sandboxed", "معزول وآمن")}
                      </p>
                    </div>
                    <div className="rounded-xl border border-white/[0.08] bg-[#080E1B]/90 p-3.5">
                      <p className="text-[11px] text-[#94A3B8]">
                        {t("Provider Routing", "توجيه الخوادم")}
                      </p>
                      <p className="text-sm font-semibold text-sky-400 mt-1">
                        {t("Multi-Node Pool", "عقد متعددة")}
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/[0.08] bg-[#080E1B]/90 p-4 space-y-3 text-left">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-white">
                        {t("Connected Modules", "الوحدات المتصلة داخل المنصة")}
                      </span>
                      <span className="font-mono text-[11px] text-[#64748B]">
                        {t("Live Sync", "مزامنة مباشرة")}
                      </span>
                    </div>
                    <ul className="space-y-2.5 text-xs text-[#CBD5E1]">
                      <li className="flex items-center justify-between gap-2 border-b border-white/[0.06] pb-2">
                        <span className="flex items-center gap-2">
                          <MessageSquare className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                          <span>{t("AI Chat & File Intelligence", "المحادثة الذكية وتحليل الملفات")}</span>
                        </span>
                        <span className="font-mono text-[11px] text-emerald-400">/chat</span>
                      </li>
                      <li className="flex items-center justify-between gap-2 border-b border-white/[0.06] pb-2">
                        <span className="flex items-center gap-2">
                          <Workflow className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                          <span>{t("Cloud Orchestrator & Scheduler", "المنظم السحابي وجدولة المهام")}</span>
                        </span>
                        <span className="font-mono text-[11px] text-emerald-400">/cloud</span>
                      </li>
                      <li className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2">
                          <MonitorPlay className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                          <span>{t("Isolated Previews & Snapshots", "المعاينة المعزولة والنسخ الاحتياطية")}</span>
                        </span>
                        <span className="font-mono text-[11px] text-[#94A3B8]">
                          {t("Ready", "جاهز")}
                        </span>
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            </motion.aside>
          </div>

          {/* Gentle Scroll Prompt */}
          <div className="relative z-10 pb-6 flex justify-center">
            <motion.a
              href="#features"
              animate={{ y: [0, 5, 0] }}
              transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
              className="inline-flex items-center gap-1.5 text-xs text-[#94A3B8] hover:text-white transition-colors"
            >
              <span>{t("Explore Platform Features", "استكشف مميزات المنصة")}</span>
              <ChevronDown className="w-4 h-4 text-sky-400" />
            </motion.a>
          </div>
        </section>

        {/* Dedicated Platform Features Showcase (Replaces Code Templates Section) */}
        <section
          id="features"
          aria-labelledby="features-heading"
          className="border-b border-white/[0.08] py-16 sm:py-20 lg:py-24"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10 sm:space-y-12">
            {/* Section Header + Clean Category Filter */}
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
              <motion.div
                initial={{ opacity: 0, y: 22 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.25 }}
                transition={{ duration: 0.55 }}
                className="max-w-2xl space-y-2.5 text-left"
              >
                <p className="text-xs font-mono uppercase tracking-[0.14em] text-[#38BDF8]">
                  {t("Platform Capabilities", "مميزات المنصة المتكاملة")}
                </p>
                <h2
                  id="features-heading"
                  className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-white"
                >
                  {t(
                    "Everything you need to ideate, build, and run reliably.",
                    "كل الأدوات التي تحتاجها للتفكير والتطوير والتشغيل في مكان واحد.",
                  )}
                </h2>
                <p className="text-sm sm:text-base text-[#CBD5E1] leading-relaxed">
                  {t(
                    "Every capability is designed for practical daily engineering—combining clear AI workflows with safe cloud resource management.",
                    "كل ميزة مصممة لتقدّم قيمة حقيقية ومباشرة: بدءاً من المحادثة الذكية وحتى جدولة المشاريع وحفظ النسخ الاحتياطية بأمان.",
                  )}
                </p>
              </motion.div>

              {/* Clean Segmented Filter */}
              <div
                role="group"
                aria-label={t("Filter platform features", "تصفية مميزات المنصة")}
                className="inline-flex flex-wrap items-center gap-1.5 p-1 rounded-xl border border-white/10 bg-[#0A101E]/90 self-start lg:self-auto"
              >
                {(
                  [
                    { id: "all", label: t("All Features", "جميع المميزات") },
                    { id: "ai", label: t("AI Studio", "أدوات الذكاء") },
                    { id: "cloud", label: t("Cloud & Security", "السحابة والأمان") },
                  ] as const
                ).map((tab) => {
                  const active = featureFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setFeatureFilter(tab.id)}
                      className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        active
                          ? "bg-[#2563EB] text-white"
                          : "text-[#94A3B8] hover:text-white hover:bg-white/[0.04]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Clean Responsive Feature Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              <AnimatePresence mode="popLayout">
                {visibleFeatures.map((feature, idx) => {
                  const Icon = feature.icon;
                  const highlights = isArabic
                    ? feature.highlightsAr
                    : feature.highlightsEn;

                  return (
                    <motion.article
                      layout
                      key={feature.id}
                      initial={{ opacity: 0, y: 24 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.97 }}
                      viewport={{ once: true, amount: 0.15 }}
                      transition={{
                        duration: 0.45,
                        delay: Math.min(idx * 0.06, 0.25),
                        ease: [0.16, 1, 0.3, 1],
                      }}
                      className="glass-panel rounded-2xl p-6 sm:p-7 flex flex-col justify-between gap-6 hover:border-sky-400/35 hover:-translate-y-1 transition-all duration-200 text-left"
                    >
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <div className="w-11 h-11 rounded-xl border border-white/10 bg-[#080E1B] flex items-center justify-center">
                            <Icon className={`w-5 h-5 ${feature.accentClass}`} />
                          </div>
                          <span className="font-mono text-xs text-[#64748B] tabular-nums">
                            {feature.num}
                          </span>
                        </div>

                        <div className="space-y-2">
                          <h3 className="text-lg font-semibold text-white leading-snug">
                            {isArabic ? feature.titleAr : feature.titleEn}
                          </h3>
                          <p className="text-sm text-[#CBD5E1] leading-relaxed">
                            {isArabic ? feature.descAr : feature.descEn}
                          </p>
                        </div>

                        <ul className="space-y-2 pt-1 border-t border-white/[0.06]">
                          {highlights.map((item) => (
                            <li
                              key={item}
                              className="flex items-center gap-2 text-xs text-[#94A3B8]"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="pt-1">
                        <Link
                          href={feature.href}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#38BDF8] hover:text-white transition-colors group"
                        >
                          <span>{isArabic ? feature.ctaAr : feature.ctaEn}</span>
                          <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                        </Link>
                      </div>
                    </motion.article>
                  );
                })}
              </AnimatePresence>
            </div>
          </div>
        </section>

        {/* Visual Architecture & Workflow Showcase */}
        <section
          id="showcase"
          ref={showcaseRef}
          aria-labelledby="showcase-heading"
          className="border-b border-white/[0.08] py-16 sm:py-20 lg:py-24 relative overflow-hidden bg-[#080D18]/70"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10 sm:space-y-12">
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.55 }}
              className="max-w-2xl space-y-2.5 text-left"
            >
              <p className="text-xs font-mono uppercase tracking-[0.14em] text-[#38BDF8]">
                {t("Workflow Precision", "انسيابية العمل والهندسة")}
              </p>
              <h2
                id="showcase-heading"
                className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-white"
              >
                {t(
                  "From system blueprint to verified runtime execution.",
                  "من التخطيط المعماري الدقيق إلى التشغيل السحابي الموثوق.",
                )}
              </h2>
              <p className="text-sm sm:text-base text-[#CBD5E1] leading-relaxed">
                {t(
                  "Every stage connects intelligent planning, clean code generation, and safe cloud deployment without switching tools.",
                  "كل مرحلة متصلة بسلاسة بين التخطيط الذكي وكتابة الشيفرة النظيفة والنشر المعزول دون تشتيت.",
                )}
              </p>
            </motion.div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
              <motion.article
                style={{ y: leftShowcaseY }}
                initial={{ opacity: 0, y: 36 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
                className="glass-panel rounded-2xl overflow-hidden group text-left"
              >
                <div className="relative h-56 sm:h-68 overflow-hidden bg-[#080E1B]">
                  <img
                    src="/images/architecture.png"
                    alt={t("System Architecture Blueprint", "التخطيط المعماري للنظام")}
                    className="w-full h-full object-cover opacity-85 group-hover:scale-105 transition-transform duration-700"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0B1222] via-[#0B1222]/30 to-transparent" />
                </div>
                <div className="p-6 sm:p-7 space-y-2">
                  <div className="text-xs font-mono text-[#38BDF8]">
                    {t("Stage 01 · Architecture & Planning", "المرحلة 01 · التصميم والتخطيط")}
                  </div>
                  <h3 className="text-xl font-semibold text-white">
                    {t(
                      "Intelligent System Mapping",
                      "رسم وتخطيط البنية البرمجية بوضوح",
                    )}
                  </h3>
                  <p className="text-sm text-[#94A3B8] leading-relaxed">
                    {t(
                      "Inspect resource budgets, task dependencies, and provider compatibility before launching a single cloud session.",
                      "راجع الميزانية الموردية وتبعيات المهام وتوافق الخوادم قبل تشغيل أي جلسة سحابية.",
                    )}
                  </p>
                </div>
              </motion.article>

              <motion.article
                style={{ y: rightShowcaseY }}
                initial={{ opacity: 0, y: 44 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{
                  duration: 0.6,
                  delay: 0.08,
                  ease: [0.16, 1, 0.3, 1],
                }}
                className="glass-panel rounded-2xl overflow-hidden group lg:mt-6 text-left"
              >
                <div className="relative h-56 sm:h-68 overflow-hidden bg-[#080E1B]">
                  <img
                    src="/images/refactor.png"
                    alt={t("Clean Code Refactoring", "تحسين وإعادة هيكلة الشيفرة")}
                    className="w-full h-full object-cover opacity-85 group-hover:scale-105 transition-transform duration-700"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0B1222] via-[#0B1222]/30 to-transparent" />
                </div>
                <div className="p-6 sm:p-7 space-y-2">
                  <div className="text-xs font-mono text-emerald-400">
                    {t("Stage 02 · Execution & Recovery", "المرحلة 02 · التنفيذ والاستعادة")}
                  </div>
                  <h3 className="text-xl font-semibold text-white">
                    {t(
                      "Refined Output & Snapshot Safety",
                      "جودة التنفيذ وحماية النسخ الاحتياطية",
                    )}
                  </h3>
                  <p className="text-sm text-[#94A3B8] leading-relaxed">
                    {t(
                      "Iterate rapidly in AI Chat, store versions safely in Cloud Storage, and restore snapshots cleanly whenever needed.",
                      "طوّر أكوادك بسرعة في المحادثة، واحفظ نسخ مشاريعك بأمان واسترجعها عند الحاجة بضغطة واحدة.",
                    )}
                  </p>
                </div>
              </motion.article>
            </div>
          </div>
        </section>

        {/* Architecture & Trust Guarantees */}
        <section
          id="architecture"
          aria-labelledby="architecture-heading"
          className="border-b border-white/[0.08]"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
            <h2 id="architecture-heading" className="sr-only">
              {t("Architecture Guarantees", "ضمانات البنية والأمان")}
            </h2>
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.55 }}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 glass-panel rounded-2xl divide-y sm:divide-y-0 sm:divide-x divide-white/[0.08] text-left"
            >
              <article className="p-6 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-mono text-[#38BDF8]">
                  <Cpu className="w-3.5 h-3.5" />
                  <span>{t("Cost Governance", "حماية التكلفة")}</span>
                </div>
                <h3 className="text-base font-semibold text-white">
                  {t("Zero-Cost Enforced", "تكلفة صفرية افتراضياً")}
                </h3>
                <p className="text-xs text-[#94A3B8] leading-relaxed">
                  {t(
                    "Paid model fallback stays strictly blocked unless explicitly configured.",
                    "يظل التحويل لأي خدمة مدفوعة محظوراً تلقائياً لحماية ميزانيتك.",
                  )}
                </p>
              </article>

              <article className="p-6 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-mono text-emerald-400">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{t("Security Model", "نظام الأمان")}</span>
                </div>
                <h3 className="text-base font-semibold text-white">
                  {t("Isolated Boundaries", "حدود عزل موثوقة")}
                </h3>
                <p className="text-xs text-[#94A3B8] leading-relaxed">
                  {t(
                    "Host code execution disabled; outbound preview links SSRF-checked.",
                    "عزل كامل للعمليات وفحص أمني تلقائي لجميع روابط المعاينة.",
                  )}
                </p>
              </article>

              <article className="p-6 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-mono text-indigo-400">
                  <History className="w-3.5 h-3.5" />
                  <span>{t("State Persistence", "حفظ مستمر")}</span>
                </div>
                <h3 className="text-base font-semibold text-white">
                  {t("Instant Snapshots", "لقطات احتياطية فورية")}
                </h3>
                <p className="text-xs text-[#94A3B8] leading-relaxed">
                  {t(
                    "Conversations, project files, and snapshots persist across sessions.",
                    "تُحفظ محادثاتك وملفاتك ولقطات مشاريعك لاسترجاعها بأي وقت.",
                  )}
                </p>
              </article>

              <article className="p-6 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-mono text-amber-300">
                  <Languages className="w-3.5 h-3.5" />
                  <span>{t("Bilingual Interface", "ثنائية اللغة")}</span>
                </div>
                <h3 className="text-base font-semibold text-white">
                  {t("Stable Text Switching", "ترجمة فورية ثابتة")}
                </h3>
                <p className="text-xs text-[#94A3B8] leading-relaxed">
                  {t(
                    "Switch smoothly between English and Arabic text while keeping layout steady.",
                    "بدّل بسلاسة بين العربية والإنجليزية مع بقاء تخطيط الواجهة ثابتاً.",
                  )}
                </p>
              </article>
            </motion.div>
          </div>
        </section>

        {/* Closing Call to Action */}
        <section aria-labelledby="cta-heading" className="py-16 sm:py-20 lg:py-24">
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.55 }}
            className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-6"
          >
            <h2
              id="cta-heading"
              className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-white"
            >
              {t(
                "Ready to experience a calmer engineering workspace?",
                "جاهز للبدء في مساحة عمل هندسية هادئة ومنظمة؟",
              )}
            </h2>
            <p className="text-sm sm:text-base text-[#CBD5E1] max-w-2xl mx-auto">
              {t(
                "Open the AI Chat to start building, or launch the Cloud Workspace to configure providers, manage files, and monitor live sessions.",
                "افتح المحادثة الذكية لبدء العمل فوراً، أو انتقل إلى لوحة السحابة لإدارة مشاريعك ومزودي الخدمة.",
              )}
            </p>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-1">
              <Link
                href="/chat"
                data-testid="button-access"
                className="inline-flex items-center justify-center gap-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-medium px-6 py-3 rounded-lg transition-all hover:-translate-y-0.5"
              >
                <MessageSquare className="w-4 h-4" />
                <span>{t("Open Chat Workspace", "فتح مساحة المحادثة")}</span>
              </Link>
              <Link
                href="/cloud"
                className="inline-flex items-center justify-center gap-2 border border-white/15 bg-[#0F172A]/85 hover:bg-[#16223B] text-[#F8FAFC] text-sm font-medium px-6 py-3 rounded-lg transition-all hover:-translate-y-0.5"
              >
                <Cloud className="w-4 h-4 text-[#38BDF8]" />
                <span>{t("Open Cloud Console", "فتح لوحة السحابة")}</span>
              </Link>
            </div>
          </motion.div>
        </section>
      </main>

      {/* Semantic Footer */}
      <footer className="border-t border-white/[0.08] py-8 bg-[#060913]/90">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#94A3B8]">
          <div className="flex items-center gap-2.5">
            <img
              src="/images/logo.png"
              alt="YMS AI"
              className="w-5 h-5 object-contain opacity-90"
            />
            <span className="font-semibold text-white">YMS AI</span>
            <span aria-hidden="true">·</span>
            <span>© {new Date().getFullYear()}</span>
          </div>

          <nav
            aria-label={t("Footer navigation", "روابط التذييل")}
            className="flex flex-wrap items-center justify-center gap-5 sm:gap-6"
          >
            <Link href="/chat" className="hover:text-white transition-colors">
              {t("Chat", "المحادثة")}
            </Link>
            <Link href="/cloud" className="hover:text-white transition-colors">
              {t("Cloud", "السحابة")}
            </Link>
            <a href="#features" className="hover:text-white transition-colors">
              {t("Features", "المميزات")}
            </a>
            <LanguageToggle />
          </nav>
        </div>
      </footer>
    </div>
  );
}
