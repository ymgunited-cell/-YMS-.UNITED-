import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type {
  ProviderRecord,
  ProviderStatus,
  ProviderTier,
  WorkerCapability,
} from "./types.js";
import { CostAndQuotaGuard } from "./cost-guard.js";
import { validateWorkerEndpoint } from "./security.js";

export interface RegisterProviderInput {
  name: string;
  providerVendor: string;
  tier: ProviderTier;
  endpointUrl: string;
  cpuCores: number;
  ramMb: number;
  gpu?: boolean;
  gpuName?: string;
  gpuVramMb?: number;
  storageMb?: number;
  quotaTotalUnits?: number;
  expiresAt?: string | null;
  capabilities: WorkerCapability[];
}

export class ProviderRegistry {
  private readonly storePath: string;
  private readonly costGuard: CostAndQuotaGuard;
  private providers: Map<string, ProviderRecord> = new Map();

  constructor(rootDir: string, costGuard: CostAndQuotaGuard) {
    this.storePath = path.join(path.resolve(rootDir), "providers.json");
    this.costGuard = costGuard;
    this.init();
  }

  private init(): void {
    fs.mkdirSync(path.dirname(this.storePath), { recursive: true });
    if (fs.existsSync(this.storePath)) {
      try {
        const list = JSON.parse(
          fs.readFileSync(this.storePath, "utf8"),
        ) as ProviderRecord[];
        for (const p of list) {
          this.providers.set(p.id, p);
        }
      } catch {
        this.providers.clear();
      }
    }

    // Ensure built-in isolated browser sandbox & workspace static analyzer exist
    if (!this.providers.has("builtin-browser-sandbox")) {
      this.providers.set("builtin-browser-sandbox", {
        id: "builtin-browser-sandbox",
        name: "Browser Sandbox Worker",
        providerVendor: "Client Sandboxed Iframe",
        tier: "browser-sandbox",
        endpointUrl: null,
        cpuCores: 1,
        ramMb: 256,
        gpu: false,
        storageMb: 100,
        status: "available",
        latencyMs: 5,
        quotaTotalUnits: 0, // unlimited within client sandbox
        quotaUsedUnits: 0,
        expiresAt: null,
        capabilities: ["web-static", "html5-game", "app-stream"],
        lastProbedAt: new Date().toISOString(),
        lastError: null,
        builtIn: true,
      });
    }

    if (!this.providers.has("builtin-analysis-worker")) {
      this.providers.set("builtin-analysis-worker", {
        id: "builtin-analysis-worker",
        name: "Workspace Safe Analysis Node",
        providerVendor: "YMS Cloud Control Plane",
        tier: "self-hosted",
        endpointUrl: null,
        cpuCores: 1,
        ramMb: 512,
        gpu: false,
        storageMb: 100,
        status: "available",
        latencyMs: 12,
        quotaTotalUnits: 500,
        quotaUsedUnits: 0,
        expiresAt: null,
        capabilities: ["static-analysis", "web-static"],
        lastProbedAt: new Date().toISOString(),
        lastError: null,
        builtIn: true,
      });
    }

    this.persist();
  }

  private persist(): void {
    const tmp = `${this.storePath}.${process.pid}.tmp`;
    fs.writeFileSync(
      tmp,
      JSON.stringify(Array.from(this.providers.values()), null, 2),
      "utf8",
    );
    fs.renameSync(tmp, this.storePath);
  }

  list(): ProviderRecord[] {
    return Array.from(this.providers.values());
  }

  get(id: string): ProviderRecord | null {
    return this.providers.get(id) ?? null;
  }

  async register(input: RegisterProviderInput): Promise<ProviderRecord> {
    const tierDecision = this.costGuard.isTierAllowed(input.tier);
    if (!tierDecision.allowed) {
      throw new Error(tierDecision.reason);
    }

    const endpointCheck = await validateWorkerEndpoint(input.endpointUrl);
    if (!endpointCheck.ok || !endpointCheck.normalizedUrl) {
      throw new Error(endpointCheck.error ?? "Invalid worker endpoint URL");
    }

    const record: ProviderRecord = {
      id: `prov_${crypto.randomBytes(4).toString("hex")}`,
      name: input.name.trim(),
      providerVendor: input.providerVendor.trim(),
      tier: input.tier,
      endpointUrl: endpointCheck.normalizedUrl,
      cpuCores: Math.max(1, Number(input.cpuCores) || 1),
      ramMb: Math.max(128, Number(input.ramMb) || 512),
      gpu: Boolean(input.gpu),
      gpuName: input.gpu ? input.gpuName?.trim() || "Generic GPU" : undefined,
      gpuVramMb: input.gpu ? Math.max(512, Number(input.gpuVramMb) || 2048) : 0,
      storageMb: Math.max(64, Number(input.storageMb) || 512),
      status: "offline", // Must pass real probe before becoming available
      latencyMs: 0,
      quotaTotalUnits: Math.max(0, Number(input.quotaTotalUnits) || 100),
      quotaUsedUnits: 0,
      expiresAt: input.expiresAt ?? null,
      capabilities: input.capabilities.length
        ? input.capabilities
        : ["static-analysis"],
      lastProbedAt: null,
      lastError: "Registered — run health probe to verify connectivity",
      builtIn: false,
    };

    this.providers.set(record.id, record);
    this.persist();
    return record;
  }

  async probe(id: string): Promise<ProviderRecord> {
    const prov = this.providers.get(id);
    if (!prov) throw new Error("Provider not found");

    if (prov.builtIn) {
      prov.lastProbedAt = new Date().toISOString();
      prov.status = "available";
      prov.lastError = null;
      this.persist();
      return prov;
    }

    if (!prov.endpointUrl) {
      prov.status = "offline";
      prov.lastError = "No endpoint URL configured";
      this.persist();
      return prov;
    }

    const endpointCheck = await validateWorkerEndpoint(prov.endpointUrl);
    if (!endpointCheck.ok) {
      prov.status = "offline";
      prov.lastError = endpointCheck.error ?? "Blocked by SSRF policy";
      prov.lastProbedAt = new Date().toISOString();
      this.persist();
      return prov;
    }

    const start = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);

    try {
      // Probe standard health or Ollama tags path cleanly
      const probeTarget = `${prov.endpointUrl}/health`;
      const res = await fetch(probeTarget, {
        method: "GET",
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      const elapsed = Date.now() - start;
      prov.latencyMs = elapsed;
      prov.lastProbedAt = new Date().toISOString();

      if (res.ok) {
        prov.status = "available";
        prov.lastError = null;
      } else {
        prov.status = "offline";
        prov.lastError = `Health check returned HTTP ${res.status}`;
      }
    } catch (err) {
      prov.latencyMs = Date.now() - start;
      prov.lastProbedAt = new Date().toISOString();
      prov.status = "offline";
      prov.lastError =
        err instanceof Error ? err.message : "Endpoint unreachable";
    } finally {
      clearTimeout(timer);
    }

    this.persist();
    return prov;
  }

  setStatus(id: string, status: ProviderStatus, errorMessage?: string): void {
    const prov = this.providers.get(id);
    if (!prov) return;
    prov.status = status;
    if (errorMessage !== undefined) {
      prov.lastError = errorMessage;
    }
    this.persist();
  }

  consumeQuota(id: string, units = 1): void {
    const prov = this.providers.get(id);
    if (!prov) return;
    prov.quotaUsedUnits += units;
    if (
      prov.quotaTotalUnits > 0 &&
      prov.quotaUsedUnits >= prov.quotaTotalUnits
    ) {
      prov.status = "cooldown";
      prov.lastError = "Free quota limit reached";
    }
    this.persist();
  }

  remove(id: string): boolean {
    const prov = this.providers.get(id);
    if (!prov || prov.builtIn) return false;
    this.providers.delete(id);
    this.persist();
    return true;
  }
}
