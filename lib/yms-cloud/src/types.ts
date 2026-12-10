export type ProjectCategory = "game" | "application" | "web" | "ai";

export type ProviderTier =
  | "browser-sandbox"
  | "free-tier"
  | "self-hosted"
  | "local"
  | "paid"
  | "unknown";

export type ProviderStatus = "available" | "busy" | "cooldown" | "offline";

export type WorkerCapability =
  | "web-static"
  | "html5-game"
  | "node-runtime"
  | "python-runtime"
  | "ai-inference"
  | "gpu-compute"
  | "app-stream"
  | "static-analysis";

export type StreamMode =
  | "iframe-sandbox"
  | "http-worker"
  | "multi-worker-dag"
  | "gpu-stream";

export type SessionState =
  | "starting"
  | "running"
  | "evaluating_idle"
  | "paused"
  | "blocked"
  | "failed"
  | "completed"
  | "stopped";

export type TaskStatus =
  | "pending"
  | "running"
  | "completed"
  | "failed"
  | "reassigned"
  | "blocked";

export interface ProviderRecord {
  id: string;
  ownerUserId: string | null;
  scope?: "built-in" | "private";
  name: string;
  providerVendor: string;
  tier: ProviderTier;
  endpointUrl: string | null;
  cpuCores: number;
  ramMb: number;
  gpu: boolean;
  gpuName?: string;
  gpuVramMb?: number;
  storageMb: number;
  status: ProviderStatus;
  latencyMs: number;
  quotaTotalUnits: number;
  quotaUsedUnits: number;
  expiresAt: string | null;
  capabilities: WorkerCapability[];
  lastProbedAt: string | null;
  lastError?: string | null;
  builtIn: boolean;
}

export interface ProjectAnalysis {
  detectedCategory: ProjectCategory;
  runtimeLabel: string;
  fileCount: number;
  totalBytes: number;
  estimatedCpuCores: number;
  estimatedRamMb: number;
  gpuRequired: boolean;
  estimatedGpuVramMb: number;
  estimatedStorageMb: number;
  splitable: boolean;
  splitReason: string;
  recommendedStreamMode: StreamMode;
  entrypoint: string | null;
  warnings: string[];
  analyzedAt: string;
}

export interface CloudProject {
  id: string;
  ownerUserId: string;
  name: string;
  category: ProjectCategory;
  sourceType: "upload" | "url" | "template";
  sourceUrl: string | null;
  description: string;
  createdAt: string;
  updatedAt: string;
  storageBytes: number;
  tempBytes: number;
  snapshotCount: number;
  analysis: ProjectAnalysis;
}

export interface StoredFileEntry {
  path: string;
  sizeBytes: number;
  updatedAt: string;
  isEntrypoint: boolean;
}

export interface ProjectSnapshot {
  id: string;
  projectId: string;
  ownerUserId: string;
  label: string;
  reason: "manual" | "idle_suspend" | "failover" | "pre_launch";
  fileCount: number;
  totalBytes: number;
  createdAt: string;
}

export interface TaskNode {
  id: string;
  label: string;
  role: "gateway" | "compute" | "analysis" | "aggregator" | "stream";
  stateless: boolean;
  dependsOn: string[];
  assignedProviderId: string | null;
  assignedProviderName: string | null;
  status: TaskStatus;
  attemptCount: number;
  outputSummary?: string;
  error?: string;
}

export type YmsAiBackendKind = "gemini" | "free-local" | "cloud-worker" | "yms-neural-core";

export interface YmsAiDecisionMeta {
  orchestratedBy: "YMS AI";
  backendKind: YmsAiBackendKind;
  modelName: string;
  llmEnhanced: boolean;
  confidenceScore: number;
  aiReasoning: string;
  optimizationTips: string[];
  idleGraceSeconds: number;
  idlePauseSeconds: number;
  policyValidated: boolean;
  generatedAt: string;
}

export interface SiteOrganizationAction {
  id: string;
  type:
    | "reanalyze_project"
    | "probe_provider"
    | "clean_temp"
    | "pause_idle_session"
    | "schedule_project"
    | "launch_project"
    | "summary_only";
  targetId?: string;
  title: string;
  detail: string;
  status: "executed" | "skipped" | "recommended";
}

export interface SiteOrganizationReport {
  orchestratedBy: "YMS AI";
  backendKind: YmsAiBackendKind;
  modelName: string;
  llmEnhanced: boolean;
  summary: string;
  efficiencyScore: number;
  actions: SiteOrganizationAction[];
  recommendations: string[];
  launchedSessionId?: string;
  evaluatedAt: string;
}

export interface ScheduleDecision {
  feasible: boolean;
  reasonCode:
    | "SCHEDULED_SINGLE_WORKER"
    | "SCHEDULED_MULTI_WORKER_DAG"
    | "NO_COMPATIBLE_FREE_WORKER"
    | "ZERO_COST_POLICY_BLOCKED"
    | "QUOTA_EXCEEDED";
  summary: string;
  workerCount: number;
  streamMode: StreamMode;
  assignedProviderIds: string[];
  missingCapabilities: string[];
  factors: {
    projectCategory: ProjectCategory;
    totalBytes: number;
    resourceProfile: string;
    splitable: boolean;
    candidateProvidersEvaluated: number;
  };
  tasks: TaskNode[];
  aiMeta?: YmsAiDecisionMeta;
}

export interface FailoverEvent {
  id: string;
  timestamp: string;
  fromProviderId: string;
  toProviderId: string | null;
  reason: string;
  mode: "stateless_redispatch" | "stateful_snapshot_relaunch" | "failed_no_backup";
  snapshotId?: string;
}

export interface CloudSession {
  id: string;
  projectId: string;
  ownerUserId: string;
  state: SessionState;
  stateReason: string;
  streamMode: StreamMode;
  previewUrl: string | null;
  workerIds: string[];
  workerNames: string[];
  tasks: TaskNode[];
  failoverEvents: FailoverEvent[];
  activeBackgroundJob: boolean;
  idleGraceSeconds: number;
  idlePauseSeconds: number;
  lastActivityAt: string;
  lastHeartbeatAt: string;
  createdAt: string;
  updatedAt: string;
  logs: string[];
}

export interface CloudQuotaSummary {
  storageLimitBytes: number;
  storageUsedBytes: number;
  maxSnapshotsPerProject: number;
  maxProjectsPerUser: number;
  zeroCostEnforced: boolean;
  blockedPaidAttempts: number;
}
