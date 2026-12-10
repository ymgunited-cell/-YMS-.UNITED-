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
import {
  OutboundSecurityError,
  secureOutboundRequest,
  validateWorkerEndpoint,
} from "./security.js";

export const LEGACY_UNCLAIMED_OWNER_ID = "__legacy_unclaimed__";

export class CloudAuthorizationError extends Error {
  readonly statusCode: 400 | 403 | 404;
  readonly code: string;

  constructor(
    message: string,
    statusCode: 400 | 403 | 404 = 403,
    code = "FORBIDDEN",
  ) {
    super(message);
    this.name = "CloudAuthorizationError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface RegisterProviderInput {
  ownerUserId: string;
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

function isBuiltInRecord(p: ProviderRecord): boolean {
  return (
    Boolean(p.builtIn) ||
    p.id === "builtin-browser-sandbox" ||
    p.id === "builtin-analysis-worker"
  );
}

function isVisibleToUser(p: ProviderRecord, ownerUserId?: string): boolean {
  if (p.builtIn) return true;
  if (!ownerUserId || ownerUserId === LEGACY_UNCLAIMED_OWNER_ID) return false;
  return p.ownerUserId === ownerUserId;
}

function sanitizeProbeError(err: unknown): string {
  if (err instanceof OutboundSecurityError) {
    return err.message;
  }
  return "Endpoint unreachable or health check failed";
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
        for (const raw of list) {
          if (isBuiltInRecord(raw)) {
            this.providers.set(raw.id, {
              ...raw,
              builtIn: true,
              ownerUserId: null,
              scope: "built-in",
            });
            continue;
          }

          const rawOwner =
            typeof raw.ownerUserId === "string" ? raw.ownerUserId.trim() : "";
          const hasValidOwner =
            rawOwner.length > 0 &&
            rawOwner !== "*" &&
            rawOwner !== LEGACY_UNCLAIMED_OWNER_ID;

          this.providers.set(raw.id, {
            ...raw,
            builtIn: false,
            ownerUserId: hasValidOwner ? rawOwner : LEGACY_UNCLAIMED_OWNER_ID,
            scope: "private",
            status: hasValidOwner ? raw.status : "offline",
            lastError: hasValidOwner
              ? raw.lastError
              : "Quarantined legacy unclaimed worker — re-register under your account to use",
          });
        }
      } catch {
        this.providers.clear();
      }
    }

    // Ensure built-in isolated browser sandbox & workspace static analyzer exist
    if (!this.providers.has("builtin-browser-sandbox")) {
      this.providers.set("builtin-browser-sandbox", {
        id: "builtin-browser-sandbox",
        ownerUserId: null,
        scope: "built-in",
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
        ownerUserId: null,
        scope: "built-in",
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

  listForUser(ownerUserId?: string): ProviderRecord[] {
    return Array.from(this.providers.values()).filter((p) =>
      isVisibleToUser(p, ownerUserId),
    );
  }

  list(ownerUserId?: string): ProviderRecord[] {
    return this.listForUser(ownerUserId);
  }

  getForUser(ownerUserId: string, id: string): ProviderRecord | null {
    const prov = this.providers.get(id);
    if (!prov) return null;
    return isVisibleToUser(prov, ownerUserId) ? prov : null;
  }

  assertProviderAccess(
    ownerUserId: string,
    id: string,
    opts: { requireOwner?: boolean } = {},
  ): ProviderRecord {
    const cleanOwner = ownerUserId.trim();
    if (!cleanOwner || cleanOwner === LEGACY_UNCLAIMED_OWNER_ID || cleanOwner === "*") {
      throw new CloudAuthorizationError("Forbidden", 403, "FORBIDDEN");
    }

    const prov = this.providers.get(id);
    if (!prov) {
      throw new CloudAuthorizationError("Provider not found", 404, "NOT_FOUND");
    }

    if (prov.builtIn) {
      if (opts.requireOwner) {
        throw new CloudAuthorizationError(
          "Built-in system workers cannot be modified or deleted",
          403,
          "FORBIDDEN",
        );
      }
      return prov;
    }

    if (prov.ownerUserId !== cleanOwner) {
      throw new CloudAuthorizationError(
        "You do not have permission to access this worker",
        403,
        "FORBIDDEN",
      );
    }

    return prov;
  }

  findHealthyWorkerUrlForUser(
    ownerUserId: string,
    capability: WorkerCapability,
  ): string | null {
    if (!ownerUserId || ownerUserId === LEGACY_UNCLAIMED_OWNER_ID) {
      return null;
    }
    const candidates = this.listForUser(ownerUserId).filter(
      (p) =>
        p.status === "available" &&
        Boolean(p.endpointUrl) &&
        p.capabilities.includes(capability) &&
        this.costGuard.canUseProvider(p, 1).allowed,
    );
    return candidates[0]?.endpointUrl ?? null;
  }

  async register(input: RegisterProviderInput): Promise<ProviderRecord> {
    const cleanOwner =
      typeof input.ownerUserId === "string" ? input.ownerUserId.trim() : "";
    if (
      !cleanOwner ||
      cleanOwner === "*" ||
      cleanOwner === LEGACY_UNCLAIMED_OWNER_ID
    ) {
      throw new CloudAuthorizationError(
        "Authenticated owner user ID is required to register a worker",
        403,
        "FORBIDDEN",
      );
    }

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
      ownerUserId: cleanOwner,
      scope: "private",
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

  async probe(ownerUserId: string, id: string): Promise<ProviderRecord> {
    const prov = this.assertProviderAccess(ownerUserId, id);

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

    const start = Date.now();
    try {
      const probeTarget = `${prov.endpointUrl}/health`;
      const res = await secureOutboundRequest(probeTarget, {
        method: "GET",
        headers: { Accept: "application/json" },
        timeoutMs: 5000,
        maxBytes: 65_536,
      });
      prov.latencyMs = Date.now() - start;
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
      prov.lastError = sanitizeProbeError(err);
    }

    this.persist();
    return prov;
  }

  setStatusForUser(
    ownerUserId: string,
    id: string,
    status: ProviderStatus,
    errorMessage?: string,
  ): void {
    const prov = this.getForUser(ownerUserId, id);
    if (!prov) return;
    prov.status = status;
    if (errorMessage !== undefined) {
      prov.lastError = errorMessage;
    }
    this.persist();
  }

  consumeQuota(ownerUserId: string, id: string, units = 1): void {
    const prov = this.getForUser(ownerUserId, id);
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

  remove(ownerUserId: string, id: string): boolean {
    this.assertProviderAccess(ownerUserId, id, { requireOwner: true });
    this.providers.delete(id);
    this.persist();
    return true;
  }
}
