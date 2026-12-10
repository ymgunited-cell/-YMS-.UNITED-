import { useState } from "react";
import {
  Server,
  ShieldCheck,
  ShieldAlert,
  RefreshCw,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import {
  cloudApi,
  type ProviderRecord,
  type ProviderTier,
  type WorkerCapability,
} from "@/lib/cloud-api";
import { useLanguage } from "@/lib/i18n";

interface Props {
  providers: ProviderRecord[];
  blockedPaidAttempts: number;
  onRefresh: () => void;
}

const CAPABILITY_OPTIONS: { id: WorkerCapability; label: string }[] = [
  { id: "web-static", label: "Web Static" },
  { id: "html5-game", label: "HTML5 Game" },
  { id: "node-runtime", label: "Node Runtime" },
  { id: "python-runtime", label: "Python Runtime" },
  { id: "ai-inference", label: "AI Inference" },
  { id: "gpu-compute", label: "GPU Compute" },
  { id: "app-stream", label: "App Stream" },
  { id: "static-analysis", label: "Static Analysis" },
];

export function ProvidersPoolView({
  providers,
  blockedPaidAttempts,
  onRefresh,
}: Props) {
  const { t } = useLanguage();
  const [name, setName] = useState("");
  const [vendor, setVendor] = useState("Self-Hosted Node");
  const [tier, setTier] = useState<ProviderTier>("free-tier");
  const [endpointUrl, setEndpointUrl] = useState("");
  const [cpuCores, setCpuCores] = useState(2);
  const [ramMb, setRamMb] = useState(2048);
  const [gpu, setGpu] = useState(false);
  const [caps, setCaps] = useState<WorkerCapability[]>([
    "node-runtime",
    "ai-inference",
  ]);
  const [probingId, setProbingId] = useState<string | null>(null);
  const [probingAll, setProbingAll] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const toggleCap = (cap: WorkerCapability) => {
    setCaps((prev) =>
      prev.includes(cap) ? prev.filter((c) => c !== cap) : [...prev, cap],
    );
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await cloudApi.registerProvider({
        name: name.trim(),
        providerVendor: vendor.trim(),
        tier,
        endpointUrl: endpointUrl.trim(),
        cpuCores,
        ramMb,
        gpu,
        gpuVramMb: gpu ? 4096 : 0,
        quotaTotalUnits: 200,
        capabilities: caps,
      });
      setSuccess(
        t(
          `Registered node "${res.provider.name}". Click "Probe" to verify connectivity.`,
          `تم تسجيل العقدة "${res.provider.name}". اضغط «فحص» للتحقق الفعلي من الاتصال.`,
        ),
      );
      setName("");
      setEndpointUrl("");
      onRefresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("Provider registration rejected", "تم رفض تسجيل الخادم"),
      );
      onRefresh();
    } finally {
      setSubmitting(false);
    }
  };

  const handleProbe = async (id: string) => {
    setProbingId(id);
    setError(null);
    try {
      await cloudApi.probeProvider(id);
      onRefresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("Connectivity probe failed", "فشل فحص الاتصال"),
      );
    } finally {
      setProbingId(null);
    }
  };

  const handleProbeAll = async () => {
    setProbingAll(true);
    setError(null);
    try {
      for (const p of providers) {
        await cloudApi.probeProvider(p.id);
      }
      onRefresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("Failed to probe providers", "فشل فحص الخوادم"),
      );
    } finally {
      setProbingAll(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Zero-Cost Guard Banner */}
      <div className="cloud-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg border border-emerald-500/30 bg-emerald-500/10 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
          </div>
          <div>
            <div className="text-sm font-semibold text-white">
              {t(
                "Free Provider Pool & Zero-Cost Guard",
                "تجميعة الخوادم المجانية وحارس Zero-Cost",
              )}
            </div>
            <div className="text-xs text-[#94A3B8]">
              {t(
                "Paid or unknown endpoints and internal SSRF network ranges are blocked automatically.",
                "يتم حظر المزودين المدفوعين أو غير المعروفين وعناوين SSRF الداخلية تلقائياً.",
              )}
            </div>
          </div>
        </div>
        <div className="text-xs font-mono text-[#CBD5E1] tabular-nums">
          {t("Blocked Paid Attempts", "محاولات مدفوعة محظورة")}:{" "}
          <span className="text-red-400 font-semibold">
            {blockedPaidAttempts}
          </span>
        </div>
      </div>

      {/* Provider Pool Table */}
      <div className="cloud-card overflow-hidden">
        <div className="border-b border-white/[0.08] px-4 py-3.5 flex flex-wrap items-center justify-between gap-2 bg-[#0E131D]">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Server className="w-4 h-4 text-[#60A5FA]" />
            <span>
              {t("Available Nodes", "الخوادم والعقد المتاحة")} ({providers.length})
            </span>
          </h3>
          <button
            type="button"
            onClick={handleProbeAll}
            disabled={probingAll}
            className="h-8 inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0B0F17] hover:border-white/25 px-3 text-xs text-[#E2E8F0] transition-colors disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[#60A5FA] ${probingAll ? "animate-spin" : ""}`}
            />
            <span>{t("Probe All", "فحص جميع الخوادم")}</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-start border-collapse">
            <thead>
              <tr className="border-b border-white/[0.08] bg-[#0B0F17] text-[11px] font-medium text-[#94A3B8]">
                <th className="py-3 px-4 text-start">{t("Provider / Node", "الخادم / المزود")}</th>
                <th className="py-3 px-4 text-start">{t("Tier", "الطبقة")}</th>
                <th className="py-3 px-4 text-start">{t("Specs & Capabilities", "المواصفات والقدرات")}</th>
                <th className="py-3 px-4 text-start">{t("Quota", "الحصة")}</th>
                <th className="py-3 px-4 text-start">{t("Latency", "الاستجابة")}</th>
                <th className="py-3 px-4 text-start">{t("Status", "الحالة")}</th>
                <th className="py-3 px-4 text-end">{t("Actions", "إجراء")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-xs">
              {providers.map((p) => {
                const healthy = p.status === "available";
                const quotaPct =
                  p.quotaTotalUnits > 0
                    ? Math.min(
                        100,
                        Math.round(
                          (p.quotaUsedUnits / p.quotaTotalUnits) * 100,
                        ),
                      )
                    : 0;
                return (
                  <tr
                    key={p.id}
                    className="hover:bg-white/[0.02] transition-colors"
                  >
                    <td className="py-3.5 px-4 align-top">
                      <div className="font-semibold text-white">{p.name}</div>
                      <div className="text-[11px] text-[#94A3B8]">
                        {p.providerVendor}
                      </div>
                      {p.endpointUrl && (
                        <div className="text-[11px] text-[#64748B] font-mono truncate max-w-[220px]">
                          {p.endpointUrl}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 align-top font-mono text-[#93C5FD] whitespace-nowrap">
                      {p.tier}
                    </td>
                    <td className="py-3.5 px-4 align-top">
                      <div className="font-mono text-[#E2E8F0] tabular-nums">
                        {p.cpuCores} vCPU · {p.ramMb} MB ·{" "}
                        {p.gpu ? `GPU ${p.gpuVramMb}MB` : "CPU Only"}
                      </div>
                      <div className="text-[11px] font-mono text-[#64748B] mt-1">
                        {p.capabilities.join(" · ")}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-top font-mono whitespace-nowrap tabular-nums">
                      <div className="text-[#E2E8F0]">
                        {p.quotaUsedUnits} /{" "}
                        {p.quotaTotalUnits === 0 ? "∞" : p.quotaTotalUnits}
                      </div>
                      {p.quotaTotalUnits > 0 && (
                        <div className="w-20 h-1.5 rounded-full bg-[#0B0F17] mt-1.5 overflow-hidden">
                          <div
                            className="h-full bg-[#2563EB]"
                            style={{ width: `${quotaPct}%` }}
                          />
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 align-top font-mono text-[#CBD5E1] whitespace-nowrap tabular-nums">
                      {p.latencyMs}ms
                    </td>
                    <td className="py-3.5 px-4 align-top whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-mono ${
                          healthy ? "text-emerald-400" : "text-amber-400"
                        }`}
                      >
                        {healthy ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <AlertCircle className="w-3.5 h-3.5" />
                        )}
                        <span>{p.status}</span>
                      </span>
                    </td>
                    <td className="py-3.5 px-4 align-top whitespace-nowrap">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => handleProbe(p.id)}
                          disabled={probingId === p.id}
                          className="h-8 inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0B0F17] hover:border-white/25 px-3 text-xs text-[#E2E8F0] transition-colors"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 text-[#60A5FA] ${
                              probingId === p.id ? "animate-spin" : ""
                            }`}
                          />
                          <span>{t("Probe", "فحص")}</span>
                        </button>
                        {!p.builtIn && (
                          <button
                            type="button"
                            onClick={async () => {
                              setError(null);
                              try {
                                await cloudApi.deleteProvider(p.id);
                                onRefresh();
                              } catch (err) {
                                setError(
                                  err instanceof Error
                                    ? err.message
                                    : t("Failed to remove node", "تعذّر حذف الخادم"),
                                );
                              }
                            }}
                            className="h-8 w-8 flex items-center justify-center rounded-lg border border-white/10 text-[#94A3B8] hover:text-red-400 hover:border-red-500/40 transition-colors"
                            title={t("Delete provider", "حذف الخادم")}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Register Custom Free Worker */}
      <form onSubmit={handleRegister} className="cloud-card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Plus className="w-4 h-4 text-[#60A5FA]" />
          <h3 className="text-sm font-semibold text-white">
            {t(
              "Register Free Provider or Self-Hosted HTTP Worker",
              "تسجيل خادم مجاني أو عقدة ذاتية (HTTP Worker)",
            )}
          </h3>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300">
            {success}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="block space-y-1">
            <span className="text-xs text-[#CBD5E1]">
              {t("Provider Name", "اسم الخادم")}
            </span>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("e.g. Free Worker EU-1", "مثال: Free Worker EU-1")}
              className="w-full h-10 rounded-lg border border-white/10 bg-[#0B0F17] px-3 text-xs text-white focus:outline-none focus:border-[#3B82F6]"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[#CBD5E1]">
              {t("Vendor", "المزود")}
            </span>
            <input
              value={vendor}
              onChange={(e) => setVendor(e.target.value)}
              className="w-full h-10 rounded-lg border border-white/10 bg-[#0B0F17] px-3 text-xs text-white focus:outline-none focus:border-[#3B82F6]"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[#CBD5E1]">
              {t("Cost Tier", "تصنيف التكلفة")}
            </span>
            <select
              value={tier}
              onChange={(e) => setTier(e.target.value as ProviderTier)}
              className="w-full h-10 rounded-lg border border-white/10 bg-[#0B0F17] px-3 text-xs text-white focus:outline-none focus:border-[#3B82F6]"
            >
              <option value="free-tier">free-tier ({t("allowed", "مسموح")})</option>
              <option value="self-hosted">self-hosted ({t("allowed", "مسموح")})</option>
              <option value="local">local ({t("allowed", "مسموح")})</option>
              <option value="paid">paid ({t("auto-blocked", "حظر تلقائي")})</option>
              <option value="unknown">unknown ({t("auto-blocked", "حظر تلقائي")})</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <label className="block space-y-1 md:col-span-2">
            <span className="text-xs text-[#CBD5E1]">
              {t("Endpoint URL", "رابط العقدة")}
            </span>
            <input
              required
              type="url"
              dir="ltr"
              value={endpointUrl}
              onChange={(e) => setEndpointUrl(e.target.value)}
              placeholder="https://worker.example.com"
              className="w-full h-10 rounded-lg border border-white/10 bg-[#0B0F17] px-3 text-xs text-white font-mono focus:outline-none focus:border-[#3B82F6]"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[#CBD5E1]">CPU Cores</span>
            <input
              type="number"
              min={1}
              max={64}
              value={cpuCores}
              onChange={(e) => setCpuCores(Number(e.target.value))}
              className="w-full h-10 rounded-lg border border-white/10 bg-[#0B0F17] px-3 text-xs text-white font-mono tabular-nums"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[#CBD5E1]">RAM (MB)</span>
            <input
              type="number"
              min={128}
              step={128}
              value={ramMb}
              onChange={(e) => setRamMb(Number(e.target.value))}
              className="w-full h-10 rounded-lg border border-white/10 bg-[#0B0F17] px-3 text-xs text-white font-mono tabular-nums"
            />
          </label>
        </div>

        <div className="space-y-2.5">
          <label className="inline-flex items-center gap-2 text-xs text-[#E2E8F0] cursor-pointer">
            <input
              type="checkbox"
              checked={gpu}
              onChange={(e) => setGpu(e.target.checked)}
            />
            <span>{t("Supports GPU Compute", "يدعم GPU Compute")}</span>
          </label>
          <div className="flex flex-wrap gap-2">
            {CAPABILITY_OPTIONS.map((c) => {
              const active = caps.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => toggleCap(c.id)}
                  className={`h-8 px-3 rounded-lg text-xs border transition-colors ${
                    active
                      ? "border-[#2563EB] bg-[#2563EB]/15 text-white"
                      : "border-white/[0.08] bg-[#0B0F17] text-[#94A3B8]"
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting}
            className="h-9 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-medium px-4 text-xs transition-colors disabled:opacity-50"
          >
            {submitting
              ? t("Validating & Registering...", "جارٍ التحقق والتسجيل...")
              : t("Register Worker Node", "تسجيل الخادم في التجميعة")}
          </button>
        </div>
      </form>
    </div>
  );
}
