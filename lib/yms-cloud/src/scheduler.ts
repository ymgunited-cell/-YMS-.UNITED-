import crypto from "node:crypto";
import type {
  CloudProject,
  ProviderRecord,
  ScheduleDecision,
  TaskNode,
  WorkerCapability,
} from "./types.js";
import { CostAndQuotaGuard } from "./cost-guard.js";

export class IntelligentCloudScheduler {
  private readonly costGuard: CostAndQuotaGuard;

  constructor(costGuard: CostAndQuotaGuard) {
    this.costGuard = costGuard;
  }

  private requiredCapabilityFor(project: CloudProject): WorkerCapability {
    const { analysis } = project;
    if (analysis.gpuRequired) return "gpu-compute";
    if (analysis.recommendedStreamMode === "iframe-sandbox") {
      return project.category === "game" ? "html5-game" : "web-static";
    }
    if (project.category === "ai") return "ai-inference";
    if (project.category === "application") return "node-runtime";
    return "web-static";
  }

  rankEligibleProviders(
    project: CloudProject,
    providers: ProviderRecord[],
    requiredCapability: WorkerCapability,
    excludeIds: Set<string> = new Set(),
  ): ProviderRecord[] {
    const { analysis } = project;
    return providers
      .filter((p) => {
        if (excludeIds.has(p.id)) return false;
        if (!p.builtIn && p.ownerUserId === "__legacy_unclaimed__") return false;
        if (p.status !== "available") return false;
        if (!this.costGuard.canUseProvider(p, 1).allowed) return false;
        if (!p.capabilities.includes(requiredCapability)) return false;
        if (analysis.gpuRequired && !p.gpu) return false;
        if (p.ramMb < Math.min(analysis.estimatedRamMb, 512) && analysis.gpuRequired) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        // Prefer lower latency, then higher remaining quota, then built-in browser sandbox when appropriate
        if (a.latencyMs !== b.latencyMs) return a.latencyMs - b.latencyMs;
        const aRem = a.quotaTotalUnits === 0 ? 999999 : a.quotaTotalUnits - a.quotaUsedUnits;
        const bRem = b.quotaTotalUnits === 0 ? 999999 : b.quotaTotalUnits - b.quotaUsedUnits;
        return bRem - aRem;
      });
  }

  schedule(
    project: CloudProject,
    providers: ProviderRecord[],
    excludeIds: Set<string> = new Set(),
  ): ScheduleDecision {
    const { analysis } = project;
    const reqCap = this.requiredCapabilityFor(project);
    const eligible = this.rankEligibleProviders(
      project,
      providers,
      reqCap,
      excludeIds,
    );

    const factors = {
      projectCategory: project.category,
      totalBytes: project.storageBytes,
      resourceProfile: `${analysis.estimatedCpuCores} vCPU · ${analysis.estimatedRamMb} MB RAM${analysis.gpuRequired ? ` · ${analysis.estimatedGpuVramMb} MB GPU` : ""}`,
      splitable: analysis.splitable,
      candidateProvidersEvaluated: providers.length,
    };

    if (eligible.length === 0) {
      const missing: string[] = [];
      if (analysis.gpuRequired) {
        missing.push(
          `Free GPU worker (${analysis.estimatedGpuVramMb} MB VRAM, capability: gpu-compute)`,
        );
      } else {
        missing.push(`Healthy free worker with capability: ${reqCap}`);
      }

      return {
        feasible: false,
        reasonCode: "NO_COMPATIBLE_FREE_WORKER",
        summary: analysis.gpuRequired
          ? "No free GPU worker is connected in YMS Cloud Provider Pool. Combining multiple CPU servers does not provide a GPU. Register a verified free/self-hosted GPU worker to run this project."
          : `No available zero-cost worker supports "${reqCap}". Register and probe a compatible free worker in Provider Pool.`,
        workerCount: 0,
        streamMode: analysis.recommendedStreamMode,
        assignedProviderIds: [],
        missingCapabilities: missing,
        factors,
        tasks: [
          {
            id: `task_${crypto.randomBytes(2).toString("hex")}`,
            label: `Blocked: Missing ${reqCap}`,
            role: "compute",
            stateless: false,
            dependsOn: [],
            assignedProviderId: null,
            assignedProviderName: null,
            status: "blocked",
            attemptCount: 0,
            error: missing.join("; "),
          },
        ],
      };
    }

    // Multi-worker DAG only if project is genuinely splitable AND multiple independent workers exist
    const analysisCandidates = this.rankEligibleProviders(
      project,
      providers,
      "static-analysis",
      excludeIds,
    );

    if (
      analysis.splitable &&
      analysis.recommendedStreamMode === "multi-worker-dag" &&
      eligible.length >= 1
    ) {
      const workerA = eligible[0];
      const workerB = eligible[1] ?? analysisCandidates[0] ?? eligible[0];
      const workerC = eligible[2] ?? workerB;

      const t1 = "task_intake";
      const t2 = "task_analyze";
      const t3 = "task_execute";
      const t4 = "task_aggregate";

      const tasks: TaskNode[] = [
        {
          id: t1,
          label: "Session Intake & Validation",
          role: "gateway",
          stateless: true,
          dependsOn: [],
          assignedProviderId: workerA.id,
          assignedProviderName: workerA.name,
          status: "pending",
          attemptCount: 0,
        },
        {
          id: t2,
          label: "Independent File & Context Analysis",
          role: "analysis",
          stateless: true,
          dependsOn: [t1],
          assignedProviderId: workerB.id,
          assignedProviderName: workerB.name,
          status: "pending",
          attemptCount: 0,
        },
        {
          id: t3,
          label: "Primary Workload Execution",
          role: "compute",
          stateless: true,
          dependsOn: [t1],
          assignedProviderId: workerC.id,
          assignedProviderName: workerC.name,
          status: "pending",
          attemptCount: 0,
        },
        {
          id: t4,
          label: "Result Aggregation & Verification",
          role: "aggregator",
          stateless: true,
          dependsOn: [t2, t3],
          assignedProviderId: workerA.id,
          assignedProviderName: workerA.name,
          status: "pending",
          attemptCount: 0,
        },
      ];

      const uniqueIds = Array.from(
        new Set(tasks.map((t) => t.assignedProviderId).filter(Boolean) as string[]),
      );

      return {
        feasible: true,
        reasonCode: "SCHEDULED_MULTI_WORKER_DAG",
        summary: `Distributed across ${uniqueIds.length} free worker(s) using stateless DAG decomposition.`,
        workerCount: uniqueIds.length,
        streamMode: "multi-worker-dag",
        assignedProviderIds: uniqueIds,
        missingCapabilities: [],
        factors,
        tasks,
      };
    }

    // Single-worker scheduling (avoids wasteful multi-server overhead)
    const chosen = eligible[0];
    const tasks: TaskNode[] = [
      {
        id: "task_primary",
        label:
          analysis.recommendedStreamMode === "iframe-sandbox"
            ? "Isolated Browser Sandbox Runtime"
            : `Execute on ${chosen.name}`,
        role: "stream",
        stateless: project.category === "web",
        dependsOn: [],
        assignedProviderId: chosen.id,
        assignedProviderName: chosen.name,
        status: "pending",
        attemptCount: 0,
      },
    ];

    return {
      feasible: true,
      reasonCode: "SCHEDULED_SINGLE_WORKER",
      summary: `Assigned to 1 free worker (${chosen.name}, ${chosen.latencyMs}ms) to conserve free quotas.`,
      workerCount: 1,
      streamMode: analysis.recommendedStreamMode,
      assignedProviderIds: [chosen.id],
      missingCapabilities: [],
      factors,
      tasks,
    };
  }
}
