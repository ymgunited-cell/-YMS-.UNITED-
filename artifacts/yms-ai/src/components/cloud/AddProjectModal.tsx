import { useMemo, useState } from "react";
import {
  X,
  Upload,
  Globe,
  Sparkles,
  Gamepad2,
  AppWindow,
  Cpu,
  AlertTriangle,
  HardDrive,
  FolderSync,
} from "lucide-react";
import {
  cloudApi,
  formatBytes,
  type CloudProject,
  type ProjectCategory,
} from "@/lib/cloud-api";
import { useLanguage } from "@/lib/i18n";

interface Props {
  open: boolean;
  existingProjects: CloudProject[];
  onClose: () => void;
  onCreated: (project: CloudProject, autoLaunch?: boolean) => void;
  onOpenStorage: (projectId: string) => void;
}

export function AddProjectModal({
  open,
  existingProjects,
  onClose,
  onCreated,
  onOpenStorage,
}: Props) {
  const { t } = useLanguage();
  const [tab, setTab] = useState<"template" | "upload" | "url" | "storage">(
    "template",
  );
  const [name, setName] = useState("");
  const [category, setCategory] = useState<ProjectCategory>("web");
  const [description, setDescription] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [selectedFiles, setSelectedFiles] = useState<
    { path: string; content: string; encoding: "utf8" | "base64"; size: number }[]
  >([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const templates = [
    {
      id: "html5-game",
      title: "Neon Defender HTML5",
      category: "game" as ProjectCategory,
      note: t(
        "Lightweight HTML5 Canvas game running in an isolated browser sandbox.",
        "لعبة أكشن HTML5 Canvas تعمل بالكامل عبر المتصفح المعزول بدون تحميل محلي.",
      ),
      estCpu: "1 vCore",
      estRam: "128 MB",
      estMode: "Single Worker",
      icon: Gamepad2,
      colorClass: "text-[#60A5FA]",
    },
    {
      id: "web-app",
      title: "Budget & Task Studio",
      category: "web" as ProjectCategory,
      note: t(
        "Interactive web app allocated cleanly to one free-tier worker node.",
        "تطبيق ويب تفاعلي خفيف يُخصص له خادم مجاني واحد بدون تقسيم غير مبرر.",
      ),
      estCpu: "1 vCore",
      estRam: "128 MB",
      estMode: "Single Worker",
      icon: Globe,
      colorClass: "text-emerald-400",
    },
    {
      id: "cloud-app",
      title: "Cloud Notes & Metrics App",
      category: "application" as ProjectCategory,
      note: t(
        "Browser-streamed productivity app with isolated snapshot persistence.",
        "تطبيق إنتاجية سحابي تفاعلي يعمل داخل المتصفح المعزول مع حفظ اللقطات.",
      ),
      estCpu: "1 vCore",
      estRam: "256 MB",
      estMode: "App Stream",
      icon: AppWindow,
      colorClass: "text-amber-400",
    },
    {
      id: "ai-pipeline",
      title: "Distributed AI Pipeline",
      category: "ai" as ProjectCategory,
      note: t(
        "DAG workflow partitioned across parallel and sequential stateless tasks.",
        "سير عمل ذكاء اصطناعي قابل للتقسيم عبر عدة مهام متوازية ومتتابعة.",
      ),
      estCpu: "2 vCore",
      estRam: "1024 MB",
      estMode: "Multi-Worker DAG",
      icon: Cpu,
      colorClass: "text-[#93C5FD]",
    },
    {
      id: "native-gpu-game",
      title: t("3D Unreal Engine (GPU Check)", "3D Unreal Engine (اختبار GPU)"),
      category: "game" as ProjectCategory,
      note: t(
        "Demonstrates honest scheduling: blocks safely if no free GPU worker is available.",
        "يوضح صدق المجدول: يطلب GPU ويرفض التشغيل بأمان عند عدم توفر خادم GPU مجاني.",
      ),
      estCpu: "4 vCore",
      estRam: "4096 MB",
      estMode: "GPU Stream Required",
      icon: AlertTriangle,
      colorClass: "text-amber-400",
    },
  ];

  const categoryCards: {
    id: ProjectCategory;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: "game", label: t("Game", "لعبة"), icon: Gamepad2 },
    { id: "application", label: t("Application", "تطبيق"), icon: AppWindow },
    { id: "web", label: t("Web App", "موقع ويب"), icon: Globe },
    { id: "ai", label: t("AI Workflow", "ذكاء اصطناعي"), icon: Cpu },
  ];

  const estimatedResources = useMemo(() => {
    const totalBytes = selectedFiles.reduce((acc, f) => acc + f.size, 0);
    const hasGpuHints = selectedFiles.some((f) =>
      /\.(exe|dll|pak|hlsl|glsl|bin)$/i.test(f.path),
    );
    const hasAiHints =
      category === "ai" ||
      selectedFiles.some((f) => /\.(py|ipynb)$/i.test(f.path));

    if (hasGpuHints) {
      return {
        cpu: "4 vCore",
        ram: "4096 MB",
        gpu: "GPU Required",
        mode: "GPU Stream",
        sizeLabel: formatBytes(totalBytes),
      };
    }
    if (hasAiHints) {
      return {
        cpu: "2 vCore",
        ram: "1024 MB",
        gpu: "Optional",
        mode: selectedFiles.length >= 3 ? "Multi-Worker DAG" : "HTTP Worker",
        sizeLabel: formatBytes(totalBytes),
      };
    }
    return {
      cpu: category === "application" ? "2 vCore" : "1 vCore",
      ram: category === "application" ? "512 MB" : "128 MB",
      gpu: "None",
      mode: "Single Worker",
      sizeLabel: formatBytes(totalBytes),
    };
  }, [category, selectedFiles]);

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setError(null);
    const loaded: {
      path: string;
      content: string;
      encoding: "utf8" | "base64";
      size: number;
    }[] = [];
    for (const file of Array.from(fileList)) {
      const isText =
        /\.(html?|css|js|mjs|ts|tsx|json|md|txt|py|svg|xml|yml|yaml)$/i.test(
          file.name,
        );
      if (isText) {
        const text = await file.text();
        loaded.push({
          path: file.name,
          content: text,
          encoding: "utf8",
          size: file.size,
        });
      } else {
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let binary = "";
        for (let i = 0; i < bytes.byteLength; i++) {
          binary += String.fromCharCode(bytes[i]);
        }
        loaded.push({
          path: file.name,
          content: btoa(binary),
          encoding: "base64",
          size: file.size,
        });
      }
    }
    setSelectedFiles(loaded);
    if (!name && fileList[0]) {
      setName(fileList[0].name.replace(/\.[^.]+$/, ""));
    }
  };

  const createFromTemplate = async (templateId: string, autoLaunch = true) => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await cloudApi.createProject({
        templateId,
        sourceType: "template",
      });
      onCreated(res.project, autoLaunch);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("Failed to create project", "فشل إنشاء المشروع"),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      if (tab === "upload") {
        if (selectedFiles.length === 0) {
          throw new Error(
            t(
              "Please select at least one file from your device.",
              "يرجى اختيار ملف واحد على الأقل من جهازك",
            ),
          );
        }
        const res = await cloudApi.createProject({
          name: name.trim() || t("Uploaded Project", "مشروع مرفوع"),
          category,
          sourceType: "upload",
          description,
          files: selectedFiles.map(({ path, content, encoding }) => ({
            path,
            content,
            encoding,
          })),
        });
        onCreated(res.project, false);
        onClose();
      } else if (tab === "url") {
        if (!sourceUrl.trim()) {
          throw new Error(
            t(
              "Please enter a valid public HTTP/HTTPS URL.",
              "يرجى إدخال رابط HTTP/HTTPS صالح للمشروع",
            ),
          );
        }
        const res = await cloudApi.createProject({
          name: name.trim() || t("Web Cloud Project", "مشروع ويب سحابي"),
          category,
          sourceType: "url",
          sourceUrl: sourceUrl.trim(),
          description,
        });
        onCreated(res.project, false);
        onClose();
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("Failed to save project", "تعذّر حفظ المشروع"),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
      dir="ltr"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl rounded-xl border border-white/10 bg-[#111724] text-[#F1F5F9] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4 bg-[#0E131D]">
          <div>
            <h2 className="text-base font-semibold text-white">
              {t("Add Project to YMS Cloud", "إضافة مشروع جديد إلى YMS Cloud")}
            </h2>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              {t(
                "Files are isolated per project and resource quotas are estimated prior to scheduling.",
                "تُحفظ الملفات في التخزين السحابي المعزول وتُقدر الموارد تلقائياً قبل الجدولة.",
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-9 w-9 flex items-center justify-center rounded-lg border border-white/[0.08] text-[#94A3B8] hover:bg-white/[0.05] hover:text-white transition-colors"
            aria-label={t("Close", "إغلاق")}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap border-b border-white/[0.08] bg-[#0B0F17] px-5 gap-1.5 pt-2.5">
          {[
            { id: "template", label: t("Templates", "قوالب جاهزة"), icon: Sparkles },
            { id: "upload", label: t("Upload Files", "رفع من الجهاز"), icon: Upload },
            { id: "url", label: t("Public URL", "رابط ويب"), icon: Globe },
            {
              id: "storage",
              label: t("From Storage", "من التخزين السحابي"),
              icon: FolderSync,
            },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id as "template" | "upload" | "url" | "storage");
                  setError(null);
                }}
                className={`flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium rounded-t-lg border-b-2 whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? "border-[#2563EB] text-white bg-[#111724]"
                    : "border-transparent text-[#94A3B8] hover:text-white"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="p-5 max-h-[76vh] overflow-y-auto space-y-4">
          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
              {error}
            </div>
          )}

          {tab === "template" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {templates.map((tpl) => {
                const Icon = tpl.icon;
                return (
                  <div
                    key={tpl.id}
                    className="flex flex-col justify-between rounded-lg border border-white/[0.08] bg-[#0B0F17] p-4 space-y-3 hover:border-white/20 transition-colors"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg border border-white/[0.08] bg-[#111724] flex items-center justify-center shrink-0">
                          <Icon className={`w-4 h-4 ${tpl.colorClass}`} />
                        </div>
                        <span className="text-sm font-semibold text-white">
                          {tpl.title}
                        </span>
                      </div>
                      <p className="text-xs text-[#94A3B8] leading-relaxed">
                        {tpl.note}
                      </p>
                      <div className="text-[11px] font-mono text-[#64748B] tabular-nums">
                        {tpl.estCpu} · {tpl.estRam} ·{" "}
                        <span className="text-[#93C5FD]">{tpl.estMode}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => createFromTemplate(tpl.id, true)}
                        className="flex-1 h-9 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium px-3 transition-colors disabled:opacity-50"
                      >
                        {t("Create & Launch", "إنشاء وتشغيل")}
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => createFromTemplate(tpl.id, false)}
                        className="h-9 rounded-lg border border-white/[0.08] hover:border-white/25 text-[#E2E8F0] text-xs px-3 transition-colors disabled:opacity-50"
                      >
                        {t("Save Only", "حفظ فقط")}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : tab === "storage" ? (
            <div className="space-y-3">
              <div className="text-xs text-[#94A3B8]">
                {t(
                  "Select an existing project from cloud storage to manage its files or restore snapshots:",
                  "اختر مشروعاً محفوظاً مسبقاً في التخزين السحابي لإدارة ملفاته أو استعادة نسخه الاحتياطية:",
                )}
              </div>
              {existingProjects.length === 0 ? (
                <div className="rounded-lg border border-white/[0.08] bg-[#0B0F17] p-8 text-center text-xs text-[#94A3B8]">
                  {t(
                    "No projects found in storage yet. Upload files or start from a template first.",
                    "لا توجد مشاريع في التخزين السحابي حالياً. ارفع ملفات أو اختر قالباً جاهزاً أولاً.",
                  )}
                </div>
              ) : (
                <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.08] bg-[#0B0F17]">
                  {existingProjects.map((p) => (
                    <div
                      key={p.id}
                      className="p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-white truncate">
                          {p.name}
                        </div>
                        <div className="text-xs text-[#94A3B8] font-mono tabular-nums">
                          {p.analysis.runtimeLabel} · {formatBytes(p.storageBytes)} ·{" "}
                          {p.snapshotCount} {t("snapshots", "نسخ")}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenStorage(p.id);
                        }}
                        className="h-8 rounded-lg border border-white/10 bg-[#111724] hover:border-white/25 px-3 text-xs text-[#93C5FD] shrink-0"
                      >
                        {t("Open in Storage", "فتح في التخزين")}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleSubmitCustom} className="space-y-4">
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-[#CBD5E1]">
                  {t("Project Category", "نوع المشروع")}
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {categoryCards.map((cat) => {
                    const Icon = cat.icon;
                    const active = category === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCategory(cat.id)}
                        className={`h-10 flex items-center justify-center gap-2 rounded-lg border text-xs font-medium transition-colors ${
                          active
                            ? "border-[#2563EB] bg-[#2563EB]/15 text-white"
                            : "border-white/[0.08] bg-[#0B0F17] text-[#94A3B8] hover:text-white"
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        <span>{cat.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#CBD5E1]">
                    {t("Project Name", "اسم المشروع")}
                  </span>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t("e.g. My Cloud Project", "مثال: My Cloud Project")}
                    className="w-full h-10 rounded-lg border border-white/10 bg-[#0B0F17] px-3 text-sm text-white focus:outline-none focus:border-[#3B82F6]"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#CBD5E1]">
                    {t("Short Description (optional)", "وصف مختصر (اختياري)")}
                  </span>
                  <input
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={t("Brief runtime notes...", "وصف سريع لمتطلبات التشغيل...")}
                    className="w-full h-10 rounded-lg border border-white/10 bg-[#0B0F17] px-3 text-sm text-white focus:outline-none focus:border-[#3B82F6]"
                  />
                </label>
              </div>

              {tab === "upload" ? (
                <label className="block rounded-lg border border-dashed border-white/15 bg-[#0B0F17] p-5 text-center cursor-pointer hover:border-[#3B82F6] transition-colors">
                  <Upload className="w-5 h-5 text-[#60A5FA] mx-auto mb-2" />
                  <div className="text-xs font-medium text-[#E2E8F0]">
                    {t(
                      "Click to select project files (HTML, JS, CSS, Python, JSON...)",
                      "اضغط لاختيار ملفات المشروع من الجهاز (HTML, JS, CSS, Python, JSON...)",
                    )}
                  </div>
                  <div className="text-[11px] text-[#64748B] mt-1">
                    {t(
                      "Secret files such as .env, .pem, and service-account.json are blocked automatically.",
                      "تُحظر تلقائياً ملفات الأسرار مثل .env أو .pem أو service-account.json.",
                    )}
                  </div>
                  <input
                    type="file"
                    multiple
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  {selectedFiles.length > 0 && (
                    <div className="mt-3 text-xs text-[#60A5FA] font-mono">
                      {selectedFiles.length} {t("files selected", "ملفات محددة")} ·{" "}
                      {selectedFiles.map((f) => f.path).join(" · ")}
                    </div>
                  )}
                </label>
              ) : (
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#CBD5E1]">
                    {t(
                      "Public Web URL (HTTPS/HTTP)",
                      "رابط المشروع الخارجي (HTTPS/HTTP عام)",
                    )}
                  </span>
                  <input
                    type="url"
                    dir="ltr"
                    value={sourceUrl}
                    onChange={(e) => setSourceUrl(e.target.value)}
                    placeholder="https://example.com/app"
                    className="w-full h-10 rounded-lg border border-white/10 bg-[#0B0F17] px-3 text-sm text-white font-mono focus:outline-none focus:border-[#3B82F6]"
                  />
                </label>
              )}

              {/* Live Estimated Resources */}
              <div className="rounded-lg border border-white/[0.08] bg-[#0B0F17] p-3.5 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-white flex items-center gap-1.5">
                    <HardDrive className="w-3.5 h-3.5 text-[#60A5FA]" />
                    <span>
                      {t("Estimated Resource Allocation", "الموارد المقدّرة قبل الحفظ")}
                    </span>
                  </span>
                  <span className="font-mono text-[#94A3B8] tabular-nums">
                    {estimatedResources.sizeLabel}
                  </span>
                </div>
                <div className="text-xs font-mono text-[#94A3B8] tabular-nums">
                  CPU: {estimatedResources.cpu} · RAM: {estimatedResources.ram} · GPU:{" "}
                  {estimatedResources.gpu} ·{" "}
                  <span className="text-[#93C5FD]">{estimatedResources.mode}</span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 rounded-lg border border-white/10 px-4 text-xs text-[#CBD5E1] hover:bg-white/[0.05]"
                >
                  {t("Cancel", "إلغاء")}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="h-9 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-medium px-4 text-xs disabled:opacity-50"
                >
                  {submitting
                    ? t("Saving & Analyzing...", "جارٍ الحفظ والتحليل...")
                    : t("Create Project", "إنشاء المشروع السحابي")}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
