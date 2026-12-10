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

export interface ProviderRecord {
  id: string;
  ownerUserId?: string | null;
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
  status: "pending" | "running" | "completed" | "failed" | "reassigned" | "blocked";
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

export interface YmsAiEngineStatus {
  orchestratedBy: "YMS AI";
  enabled: boolean;
  blockedDisabledRemoved: boolean;
  activeProvider: YmsAiBackendKind;
  activeModel: string;
  llmConnected: boolean;
  zeroCostEnforced: boolean;
  message: string;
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

export interface CloudOverviewResponse {
  quotaSummary: CloudQuotaSummary;
  projects: CloudProject[];
  providers: ProviderRecord[];
  sessions: CloudSession[];
  aiOrchestrator?: YmsAiEngineStatus;
}

const API_BASE = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api/cloud`;

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    ...init,
  });
  const data = (await res.json().catch(() => ({}))) as T & {
    error?: string;
    code?: string;
  };
  if (!res.ok) {
    const err = new Error(data.error || `HTTP ${res.status}`) as Error & {
      code?: string;
      status?: number;
    };
    err.code = data.code;
    err.status = res.status;
    throw err;
  }
  return data;
}

export const cloudApi = {
  getOverview: () => requestJson<CloudOverviewResponse>(`${API_BASE}/overview`),
  getOrchestratorStatus: () =>
    requestJson<{ aiOrchestrator: YmsAiEngineStatus }>(`${API_BASE}/orchestrator/status`),
  organizeSite: (command?: string) =>
    requestJson<{ report: SiteOrganizationReport; aiOrchestrator: YmsAiEngineStatus }>(
      `${API_BASE}/orchestrator/organize`,
      {
        method: "POST",
        body: JSON.stringify({ command }),
      },
    ),
  createProject: (payload: {
    name?: string;
    category?: ProjectCategory;
    sourceType?: "upload" | "url" | "template";
    sourceUrl?: string;
    description?: string;
    templateId?: string;
    files?: { path: string; content: string; encoding?: "utf8" | "base64" }[];
  }) =>
    requestJson<{ project: CloudProject }>(`${API_BASE}/projects`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getProjectDetails: (projectId: string) =>
    requestJson<{
      project: CloudProject;
      files: StoredFileEntry[];
      snapshots: ProjectSnapshot[];
    }>(`${API_BASE}/projects/${encodeURIComponent(projectId)}`),
  deleteProject: (projectId: string) =>
    requestJson<{ deleted: boolean }>(
      `${API_BASE}/projects/${encodeURIComponent(projectId)}`,
      { method: "DELETE" },
    ),
  scheduleProject: (projectId: string) =>
    requestJson<{ decision: ScheduleDecision }>(
      `${API_BASE}/projects/${encodeURIComponent(projectId)}/schedule`,
      { method: "POST" },
    ),
  launchProject: (projectId: string) =>
    requestJson<{ session: CloudSession }>(
      `${API_BASE}/projects/${encodeURIComponent(projectId)}/launch`,
      { method: "POST" },
    ),
  uploadFiles: (
    projectId: string,
    files: { path: string; content: string; encoding?: "utf8" | "base64" }[],
  ) =>
    requestJson<{ project: CloudProject; files: StoredFileEntry[] }>(
      `${API_BASE}/projects/${encodeURIComponent(projectId)}/files`,
      { method: "POST", body: JSON.stringify({ files }) },
    ),
  deleteFile: (projectId: string, relPath: string) =>
    requestJson<{ project: CloudProject; files: StoredFileEntry[] }>(
      `${API_BASE}/projects/${encodeURIComponent(projectId)}/files?path=${encodeURIComponent(relPath)}`,
      { method: "DELETE" },
    ),
  createSnapshot: (projectId: string, label: string) =>
    requestJson<{ snapshot: ProjectSnapshot }>(
      `${API_BASE}/projects/${encodeURIComponent(projectId)}/snapshots`,
      { method: "POST", body: JSON.stringify({ label }) },
    ),
  restoreSnapshot: (projectId: string, snapshotId: string) =>
    requestJson<{ project: CloudProject; snapshot: ProjectSnapshot }>(
      `${API_BASE}/projects/${encodeURIComponent(projectId)}/snapshots/${encodeURIComponent(snapshotId)}/restore`,
      { method: "POST" },
    ),
  cleanTemp: (projectId: string) =>
    requestJson<{ freedBytes: number; project: CloudProject }>(
      `${API_BASE}/projects/${encodeURIComponent(projectId)}/temp`,
      { method: "DELETE" },
    ),
  registerProvider: (payload: {
    name: string;
    providerVendor: string;
    tier: ProviderTier;
    endpointUrl: string;
    cpuCores: number;
    ramMb: number;
    gpu: boolean;
    gpuName?: string;
    gpuVramMb?: number;
    quotaTotalUnits: number;
    capabilities: WorkerCapability[];
  }) =>
    requestJson<{ provider: ProviderRecord }>(`${API_BASE}/providers`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  probeProvider: (providerId: string) =>
    requestJson<{ provider: ProviderRecord }>(
      `${API_BASE}/providers/${encodeURIComponent(providerId)}/probe`,
      { method: "POST" },
    ),
  deleteProvider: (providerId: string) =>
    requestJson<{ deleted: boolean }>(
      `${API_BASE}/providers/${encodeURIComponent(providerId)}`,
      { method: "DELETE" },
    ),
  getSession: (sessionId: string) =>
    requestJson<{ session: CloudSession }>(
      `${API_BASE}/sessions/${encodeURIComponent(sessionId)}`,
    ),
  heartbeatSession: (
    sessionId: string,
    payload: { userTouched?: boolean; activeBackgroundJob?: boolean },
  ) =>
    requestJson<{ session: CloudSession }>(
      `${API_BASE}/sessions/${encodeURIComponent(sessionId)}/heartbeat`,
      { method: "POST", body: JSON.stringify(payload) },
    ),
  pauseSession: (sessionId: string) =>
    requestJson<{ session: CloudSession }>(
      `${API_BASE}/sessions/${encodeURIComponent(sessionId)}/pause`,
      { method: "POST" },
    ),
  resumeSession: (sessionId: string) =>
    requestJson<{ session: CloudSession }>(
      `${API_BASE}/sessions/${encodeURIComponent(sessionId)}/resume`,
      { method: "POST" },
    ),
  stopSession: (sessionId: string) =>
    requestJson<{ session: CloudSession }>(
      `${API_BASE}/sessions/${encodeURIComponent(sessionId)}/stop`,
      { method: "POST" },
    ),
  failoverSession: (sessionId: string, reason?: string) =>
    requestJson<{ session: CloudSession }>(
      `${API_BASE}/sessions/${encodeURIComponent(sessionId)}/failover`,
      { method: "POST", body: JSON.stringify({ reason }) },
    ),
};

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
