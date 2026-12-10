import type { ProviderRecord, ProviderTier } from "./types.js";

export interface CostGuardDecision {
  allowed: boolean;
  code:
    | "ALLOWED_ZERO_COST"
    | "ZERO_COST_POLICY_VIOLATION"
    | "PROVIDER_QUOTA_EXHAUSTED"
    | "PROVIDER_EXPIRED"
    | "STORAGE_QUOTA_EXCEEDED";
  reason: string;
}

const ALLOWED_FREE_TIERS: ReadonlySet<ProviderTier> = new Set([
  "browser-sandbox",
  "free-tier",
  "self-hosted",
  "local",
]);

export class CostAndQuotaGuard {
  private blockedPaidAttempts = 0;

  isTierAllowed(tier: ProviderTier): CostGuardDecision {
    if (!ALLOWED_FREE_TIERS.has(tier)) {
      this.blockedPaidAttempts += 1;
      return {
        allowed: false,
        code: "ZERO_COST_POLICY_VIOLATION",
        reason: `Provider tier "${tier}" is blocked under mandatory Zero-Cost policy. Paid and unverified providers are never permitted.`,
      };
    }
    return {
      allowed: true,
      code: "ALLOWED_ZERO_COST",
      reason: `Tier "${tier}" verified within Zero-Cost policy.`,
    };
  }

  canUseProvider(provider: ProviderRecord, requiredUnits = 1): CostGuardDecision {
    const tierCheck = this.isTierAllowed(provider.tier);
    if (!tierCheck.allowed) return tierCheck;

    if (provider.expiresAt) {
      const expMs = Date.parse(provider.expiresAt);
      if (!Number.isNaN(expMs) && expMs <= Date.now()) {
        return {
          allowed: false,
          code: "PROVIDER_EXPIRED",
          reason: `Free tier resource for "${provider.name}" expired at ${provider.expiresAt}.`,
        };
      }
    }

    if (
      provider.quotaTotalUnits > 0 &&
      provider.quotaUsedUnits + requiredUnits > provider.quotaTotalUnits
    ) {
      return {
        allowed: false,
        code: "PROVIDER_QUOTA_EXHAUSTED",
        reason: `Free quota exhausted for "${provider.name}" (${provider.quotaUsedUnits}/${provider.quotaTotalUnits} units).`,
      };
    }

    return {
      allowed: true,
      code: "ALLOWED_ZERO_COST",
      reason: "Within zero-cost policy and free quota limits.",
    };
  }

  canWriteStorage(
    currentUsedBytes: number,
    deltaBytes: number,
    limitBytes: number,
  ): CostGuardDecision {
    if (currentUsedBytes + deltaBytes > limitBytes) {
      return {
        allowed: false,
        code: "STORAGE_QUOTA_EXCEEDED",
        reason: `Storage quota exceeded (${currentUsedBytes + deltaBytes} bytes > ${limitBytes} bytes free limit).`,
      };
    }
    return {
      allowed: true,
      code: "ALLOWED_ZERO_COST",
      reason: "Within free storage quota.",
    };
  }

  getBlockedPaidAttempts(): number {
    return this.blockedPaidAttempts;
  }
}
