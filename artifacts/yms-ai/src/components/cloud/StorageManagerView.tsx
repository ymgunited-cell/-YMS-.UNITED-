import { useEffect, useState } from "react";
import {
  FolderKanban,
  Upload,
  Trash2,
  History,
  RotateCcw,
  Sparkles,
  FileCode2,
} from "lucide-react";
import {
  cloudApi,
  formatBytes,
  type CloudProject,
  type CloudQuotaSummary,
  type ProjectSnapshot,
  type StoredFileEntry,
} from "@/lib/cloud-api";
import { useLanguage } from "@/lib/i18n";

interface Props {
  projects: CloudProject[];
  quotaSummary: CloudQuotaSummary;
  initialProjectId?: string;
  onRefresh: () => void;
}

export function StorageManagerView({
  projects,
  quotaSummary,
  initialProjectId,
  onRefresh,
}: Props) {
  const { t } = useLanguage();
  const [selectedId, setSelectedId] = useState<string>(
    initialProjectId || projects[0]?.id || "",
  );
  const [files, setFiles] = useState<StoredFileEntry[]>([]);
  const [snapshots, setSnapshots] = useState<ProjectSnapshot[]>([]);
  const [snapshotLabel, setSnapshotLabel] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialProjectId) {
      setSelectedId(initialProjectId);
    } else if (!selectedId && projects[0]?.id) {
      setSelectedId(projects[0].id);
    }
  }, [initialProjectId, projects, selectedId]);

  const loadDetails = async (projectId: string) => {
    if (!projectId) {
      setFiles([]);
      setSnapshots([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await cloudApi.getProjectDetails(projectId);
      setFiles(res.files);
      setSnapshots(res.snapshots);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("Failed to load storage details", "فشل تحميل بيانات التخزين"),
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetails(selectedId);
  }, [selectedId]);

  const selectedProject = projects.find((p) => p.id === selectedId);
  const usagePercent = Math.min(
    100,
    Math.round(
      (quotaSummary.storageUsedBytes / quotaSummary.storageLimitBytes) * 100,
    ),
  );

  const handleUploadMore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!selectedId || !e.target.files?.length) return;
    setError(null);
    setMessage(null);
    try {
      const incoming: { path: string; content: string; encoding: "utf8" | "base64" }[] = [];
      for (const file of Array.from(e.target.files)) {
        const text = await file.text();
        incoming.push({ path: file.name, content: text, encoding: "utf8" });
      }
      await cloudApi.uploadFiles(selectedId, incoming);
      setMessage(
        t(
          `Uploaded ${incoming.length} file(s) to cloud storage.`,
          `تم رفع ${incoming.length} ملف إلى التخزين السحابي بنجاح.`,
        ),
      );
      await loadDetails(selectedId);
      onRefresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("Failed to upload files", "فشل رفع الملفات"),
      );
    } finally {
      e.target.value = "";
    }
  };

  const handleCreateSnapshot = async () => {
    if (!selectedId) return;
    setError(null);
    setMessage(null);
    try {
      await cloudApi.createSnapshot(
        selectedId,
        snapshotLabel.trim() ||
          t(
            `Manual Snapshot ${new Date().toLocaleTimeString()}`,
            `نسخة يدوية ${new Date().toLocaleTimeString()}`,
          ),
      );
      setSnapshotLabel("");
      setMessage(
        t(
          "Snapshot saved successfully.",
          "تم إنشاء نسخة احتياطية (Snapshot) بنجاح.",
        ),
      );
      await loadDetails(selectedId);
      onRefresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("Failed to create snapshot", "فشل إنشاء النسخة"),
      );
    }
  };

  const handleRestore = async (snapshotId: string) => {
    if (!selectedId) return;
    setError(null);
    setMessage(null);
    try {
      await cloudApi.restoreSnapshot(selectedId, snapshotId);
      setMessage(
        t(
          "Project files restored from selected snapshot.",
          "تمت استعادة ملفات المشروع من النسخة المحددة.",
        ),
      );
      await loadDetails(selectedId);
      onRefresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("Failed to restore snapshot", "فشل استعادة النسخة"),
      );
    }
  };

  const handleCleanTemp = async () => {
    if (!selectedId) return;
    setError(null);
    setMessage(null);
    try {
      const res = await cloudApi.cleanTemp(selectedId);
      setMessage(
        t(
          `Cleaned temporary files and freed ${formatBytes(res.freedBytes)}.`,
          `تم تنظيف الملفات المؤقتة وتحرير ${formatBytes(res.freedBytes)}.`,
        ),
      );
      onRefresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("Failed to clean temporary files", "فشل تنظيف الملفات المؤقتة"),
      );
    }
  };

  return (
    <div className="space-y-4">
      <div className="cloud-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg border border-white/10 bg-[#0B0F17] flex items-center justify-center">
              <FolderKanban className="w-4 h-4 text-[#60A5FA]" />
            </div>
            <h2 className="text-sm font-semibold text-white">
              {t(
                "Cloud Storage & Snapshots Manager",
                "مدير التخزين السحابي والنسخ الاحتياطية",
              )}
            </h2>
          </div>
          <span dir="ltr" className="text-xs font-mono text-[#CBD5E1] tabular-nums">
            {formatBytes(quotaSummary.storageUsedBytes)} /{" "}
            {formatBytes(quotaSummary.storageLimitBytes)} ({usagePercent}%)
          </span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-[#0B0F17] overflow-hidden border border-white/[0.06]">
          <div
            className="h-full bg-[#2563EB] transition-all"
            style={{
              width: `${Math.max(usagePercent, quotaSummary.storageUsedBytes > 0 ? 2 : 0)}%`,
            }}
          />
        </div>
        <div className="text-xs text-[#94A3B8] tabular-nums">
          {t("Snapshots per project limit", "النسخ المسموحة لكل مشروع")}:{" "}
          {quotaSummary.maxSnapshotsPerProject} ·{" "}
          {t("Stored projects", "المشاريع المحفوظة")}: {projects.length} /{" "}
          {quotaSummary.maxProjectsPerUser}
        </div>
      </div>

      {projects.length === 0 ? (
        <div className="cloud-card p-10 text-center text-xs text-[#94A3B8]">
          {t(
            "No stored projects yet. Add a project to manage its files and snapshots.",
            "لا توجد مشاريع في التخزين السحابي بعد. أضف مشروعاً لبدء إدارة ملفاته ونسخه الاحتياطية.",
          )}
        </div>
      ) : (
        <>
          <div className="cloud-card p-4 flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs text-[#CBD5E1]">
              <span>{t("Selected Project:", "المشروع المحدد:")}</span>
              <select
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                className="h-9 rounded-lg border border-white/10 bg-[#0B0F17] px-3 text-xs text-white"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({formatBytes(p.storageBytes)})
                  </option>
                ))}
              </select>
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <label className="h-9 cursor-pointer inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-medium px-3.5 text-xs transition-colors">
                <Upload className="w-3.5 h-3.5" />
                <span>{t("Upload Files", "رفع ملفات إضافية")}</span>
                <input
                  type="file"
                  multiple
                  onChange={handleUploadMore}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={handleCleanTemp}
                className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0B0F17] hover:border-white/25 px-3 text-xs text-[#E2E8F0] transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#60A5FA]" />
                <span>
                  {t("Clean Temp", "تنظيف المؤقت")} (
                  {formatBytes(selectedProject?.tempBytes ?? 0)})
                </span>
              </button>
            </div>
          </div>

          {message && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
              {message}
            </div>
          )}
          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="cloud-card p-4 space-y-3">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <FileCode2 className="w-4 h-4 text-[#60A5FA]" />
                <span>
                  {t("Project Files", "ملفات المشروع")} ({files.length})
                </span>
              </h3>
              {loading ? (
                <div className="text-xs text-[#94A3B8] py-4">
                  {t("Loading...", "جارٍ التحميل...")}
                </div>
              ) : files.length === 0 ? (
                <div className="text-xs text-[#94A3B8] py-4">
                  {t("No files uploaded yet.", "لا توجد ملفات مرفوعة.")}
                </div>
              ) : (
                <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.08] bg-[#0B0F17]">
                  {files.map((f) => (
                    <div
                      key={f.path}
                      className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-white truncate">
                          {f.path}
                          {f.isEntrypoint ? " · entrypoint" : ""}
                        </div>
                        <div className="text-[11px] text-[#64748B] font-mono tabular-nums">
                          {formatBytes(f.sizeBytes)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await cloudApi.deleteFile(selectedId, f.path);
                          await loadDetails(selectedId);
                          onRefresh();
                        }}
                        className="h-8 w-8 flex items-center justify-center rounded-md text-[#94A3B8] hover:text-red-400 hover:bg-red-500/10"
                        title={t("Delete file", "حذف الملف")}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="cloud-card p-4 space-y-3">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <History className="w-4 h-4 text-[#60A5FA]" />
                <span>
                  {t("Snapshots", "النسخ الاحتياطية")} ({snapshots.length})
                </span>
              </h3>
              <div className="flex gap-2">
                <input
                  value={snapshotLabel}
                  onChange={(e) => setSnapshotLabel(e.target.value)}
                  placeholder={t("Snapshot label...", "اسم النسخة الاحتياطية...")}
                  className="flex-1 h-9 rounded-lg border border-white/10 bg-[#0B0F17] px-3 text-xs text-white focus:outline-none focus:border-[#3B82F6]"
                />
                <button
                  type="button"
                  onClick={handleCreateSnapshot}
                  className="h-9 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-medium px-3.5 text-xs shrink-0"
                >
                  {t("Save Snapshot", "حفظ نسخة")}
                </button>
              </div>
              {snapshots.length === 0 ? (
                <div className="text-xs text-[#94A3B8] py-4">
                  {t(
                    "No snapshots saved for this project yet.",
                    "لا توجد نسخ احتياطية محفوظة لهذا المشروع بعد.",
                  )}
                </div>
              ) : (
                <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.08] bg-[#0B0F17]">
                  {snapshots.map((snap) => (
                    <div
                      key={snap.id}
                      className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-white truncate">
                          {snap.label}
                        </div>
                        <div className="text-[11px] text-[#64748B] font-mono tabular-nums">
                          {snap.reason} · {snap.fileCount} {t("files", "ملف")} ·{" "}
                          {formatBytes(snap.totalBytes)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRestore(snap.id)}
                        className="h-8 inline-flex items-center gap-1.5 rounded-lg border border-white/10 hover:border-white/25 px-3 text-xs text-[#E2E8F0] shrink-0"
                      >
                        <RotateCcw className="w-3 h-3 text-[#60A5FA]" />
                        <span>{t("Restore", "استعادة")}</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
