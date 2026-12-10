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
        `تم تسجيل العقدة "${res.provider.name}". اضغط «فحص» للتحقق الفعلي من الاتصال.`,
      );
      setName("");
      setEndpointUrl("");
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تم رفض تسجيل الخادم");
      onRefresh();
    } finally {
      setSubmitting(false);
    }
  };

  const [probingAll, setProbingAll] = useState(false);

  const handleProbe = async (id: string) => {
    setProbingId(id);
    setError(null);
    try {
      await cloudApi.probeProvider(id);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل فحص الاتصال");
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
      setError(err instanceof Error ? err.message : "فشل فحص الخوادم");
    } finally {
      setProbingAll(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Zero-Cost Guard Banner */}
      <div className="cloud-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg border border-[#10B981]/30 bg-[#10B981]/10 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-[#10B981]" />
          </div>
          <div>
            <div className="text-sm font-bold text-[#F8FAFC]">
              تجميعة الخوادم المجانية وحارس Zero-Cost
            </div>
            <div className="text-xs text-[#94A3B8]">
              يتم حظر المزودين المدفوعين أو غير المعروفين وعناوين SSRF الداخلية تلقائياً
            </div>
          </div>
        </div>
        <div className="rounded-lg border border-white/[0.08] bg-[#090D16] px-3 py-1.5 text-xs font-cloud-mono text-[#CBD5E1]">
          محاولات مدفوعة محظورة:{" "}
          <span className="text-[#F87171] font-semibold">
            {blockedPaidAttempts}
          </span>
        </div>
      </div>

      {/* Professional Provider Pool Table */}
      <div className="cloud-card overflow-hidden">
        <div className="border-b border-white/[0.08] px-4 py-3.5 flex flex-wrap items-center justify-between gap-2 bg-[#090D16]/40">
          <h3 className="text-sm font-bold text-[#F8FAFC] flex items-center gap-2">
            <Server className="w-4 h-4 text-[#38BDF8]" />
            الخوادم والعقد المتاحة ({providers.length})
          </h3>
          <button
            type="button"
            onClick={handleProbeAll}
            disabled={probingAll}
            className="min-h-[34px] inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#090D16] hover:border-[#0EA5E9] px-3 text-xs text-[#E2E8F0] transition-colors disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[#38BDF8] ${probingAll ? "animate-spin" : ""}`}
            />
            فحص جميع الخوادم
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="border-b border-white/[0.08] bg-[#090D16]/60 text-[11px] text-[#94A3B8]">
                <th className="py-3 px-4 font-medium">الخادم / المزود</th>
                <th className="py-3 px-4 font-medium">الطبقة</th>
                <th className="py-3 px-4 font-medium">القدرات والمواصفات</th>
                <th className="py-3 px-4 font-medium">الكوتا</th>
                <th className="py-3 px-4 font-medium">الاستجابة</th>
                <th className="py-3 px-4 font-medium">الحالة</th>
                <th className="py-3 px-4 font-medium text-left">إجراء</th>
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
                      <div className="font-semibold text-[#F8FAFC]">
                        {p.name}
                      </div>
                      <div className="text-[11px] text-[#94A3B8]">
                        {p.providerVendor}
                      </div>
                      {p.endpointUrl && (
                        <div className="text-[11px] text-[#64748B] font-cloud-mono truncate max-w-[220px]">
                          {p.endpointUrl}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 align-top font-cloud-mono text-[#38BDF8] whitespace-nowrap">
                      {p.tier}
                    </td>
                    <td className="py-3.5 px-4 align-top">
                      <div className="font-cloud-mono text-[#E2E8F0]">
                        {p.cpuCores} vCPU · {p.ramMb} MB ·{" "}
                        {p.gpu ? `GPU ${p.gpuVramMb}MB` : "CPU Only"}
                      </div>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {p.capabilities.map((cap) => (
                          <span
                            key={cap}
                            className="rounded border border-white/[0.08] bg-[#090D16] px-1.5 py-0.5 text-[10px] font-cloud-mono text-[#94A3B8]"
                          >
                            {cap}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-top font-cloud-mono whitespace-nowrap">
                      <div className="text-[#E2E8F0]">
                        {p.quotaUsedUnits} /{" "}
                        {p.quotaTotalUnits === 0 ? "∞" : p.quotaTotalUnits}
                      </div>
                      {p.quotaTotalUnits > 0 && (
                        <div className="w-20 h-1.5 rounded-full bg-[#090D16] mt-1.5 overflow-hidden">
                          <div
                            className="h-full bg-[#0EA5E9]"
                            style={{ width: `${quotaPct}%` }}
                          />
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 align-top font-cloud-mono text-[#CBD5E1] whitespace-nowrap">
                      {p.latencyMs}ms
                    </td>
                    <td className="py-3.5 px-4 align-top whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                          healthy
                            ? "border-[#10B981]/30 bg-[#10B981]/10 text-[#6EE7B7]"
                            : "border-[#F59E0B]/30 bg-[#F59E0B]/10 text-[#FCD34D]"
                        }`}
                      >
                        {healthy ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <AlertCircle className="w-3 h-3" />
                        )}
                        {p.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 align-top whitespace-nowrap">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => handleProbe(p.id)}
                          disabled={probingId === p.id}
                          className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#090D16] hover:border-[#0EA5E9] px-3 text-xs text-[#E2E8F0] transition-colors"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 text-[#38BDF8] ${
                              probingId === p.id ? "animate-spin" : ""
                            }`}
                          />
                          فحص
                        </button>
                        {!p.builtIn && (
                          <button
                            type="button"
                            onClick={async () => {
                              await cloudApi.deleteProvider(p.id);
                              onRefresh();
                            }}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-white/[0.08] text-[#94A3B8] hover:text-[#FCA5A5] hover:border-[#EF4444]/40 transition-colors"
                            title="حذف الخادم"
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
          <Plus className="w-4 h-4 text-[#38BDF8]" />
          <h3 className="text-sm font-bold text-[#F8FAFC]">
            تسجيل خادم مجاني أو عقدة ذاتية (HTTP Worker)
          </h3>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 px-4 py-3 text-xs text-[#FCA5A5]">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div className="rounded-lg border border-[#10B981]/40 bg-[#10B981]/10 px-4 py-3 text-xs text-[#6EE7B7]">
            {success}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="block space-y-1">
            <span className="text-xs text-[#CBD5E1]">اسم الخادم</span>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثال: Free Worker EU-1"
              className="w-full min-h-[42px] rounded-lg border border-white/[0.08] bg-[#090D16] px-3 text-xs text-white focus:outline-none focus:border-[#0EA5E9]"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[#CBD5E1]">المزود</span>
            <input
              value={vendor}
              onChange={(e) => setVendor(e.target.value)}
              className="w-full min-h-[42px] rounded-lg border border-white/[0.08] bg-[#090D16] px-3 text-xs text-white focus:outline-none focus:border-[#0EA5E9]"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[#CBD5E1]">
              تصنيف التكلفة (Tier)
            </span>
            <select
              value={tier}
              onChange={(e) => setTier(e.target.value as ProviderTier)}
              className="w-full min-h-[42px] rounded-lg border border-white/[0.08] bg-[#090D16] px-3 text-xs text-white focus:outline-none focus:border-[#0EA5E9]"
            >
              <option value="free-tier">free-tier (مسموح)</option>
              <option value="self-hosted">self-hosted (مسموح)</option>
              <option value="local">local (مسموح)</option>
              <option value="paid">paid (لاختبار الحظر التلقائي)</option>
              <option value="unknown">unknown (لاختبار الحظر التلقائي)</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <label className="block space-y-1 md:col-span-2">
            <span className="text-xs text-[#CBD5E1]">رابط العقدة (Endpoint URL)</span>
            <input
              required
              type="url"
              dir="ltr"
              value={endpointUrl}
              onChange={(e) => setEndpointUrl(e.target.value)}
              placeholder="https://worker.example.com"
              className="w-full min-h-[42px] rounded-lg border border-white/[0.08] bg-[#090D16] px-3 text-xs text-white font-cloud-mono focus:outline-none focus:border-[#0EA5E9]"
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
              className="w-full min-h-[42px] rounded-lg border border-white/[0.08] bg-[#090D16] px-3 text-xs text-white font-cloud-mono"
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
              className="w-full min-h-[42px] rounded-lg border border-white/[0.08] bg-[#090D16] px-3 text-xs text-white font-cloud-mono"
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
            يدعم GPU Compute
          </label>
          <div className="flex flex-wrap gap-2">
            {CAPABILITY_OPTIONS.map((c) => {
              const active = caps.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => toggleCap(c.id)}
                  className={`min-h-[34px] px-3 rounded-lg text-xs border transition-colors ${
                    active
                      ? "border-[#0EA5E9] bg-[#0EA5E9]/15 text-[#38BDF8]"
                      : "border-white/[0.08] bg-[#090D16] text-[#94A3B8]"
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
            className="min-h-[42px] rounded-lg bg-gradient-to-l from-[#0EA5E9] to-[#38BDF8] text-[#041421] font-semibold px-5 text-xs disabled:opacity-50"
          >
            {submitting ? "جارٍ التحقق والتسجيل..." : "تسجيل الخادم في التجميعة"}
          </button>
        </div>
      </form>
    </div>
  );
}
