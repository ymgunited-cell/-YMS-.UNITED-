import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type {
  CloudProject,
  CloudSession,
  FailoverEvent,
  ProjectCategory,
  ScheduleDecision,
  SiteOrganizationReport,
} from "./types.js";
import { CostAndQuotaGuard } from "./cost-guard.js";
import { CloudStorageManager, type IncomingFilePayload } from "./storage.js";
import { ProjectAnalyzer } from "./analyzer.js";
import { ProviderRegistry } from "./providers.js";
import { IntelligentCloudScheduler } from "./scheduler.js";
import { YmsAiOrganizer, type YmsAiModelPlanner } from "./ai-orchestrator.js";
import {
  OutboundSecurityError,
  secureOutboundRequest,
  validateWorkerEndpoint,
} from "./security.js";

export interface CreateProjectInput {
  ownerUserId: string;
  name: string;
  category?: ProjectCategory;
  sourceType: "upload" | "url" | "template";
  sourceUrl?: string | null;
  description?: string;
  files?: IncomingFilePayload[];
}

export class CloudPlatformOrchestrator {
  readonly costGuard: CostAndQuotaGuard;
  readonly storage: CloudStorageManager;
  readonly analyzer: ProjectAnalyzer;
  readonly providers: ProviderRegistry;
  readonly scheduler: IntelligentCloudScheduler;
  readonly aiOrganizer: YmsAiOrganizer;

  private readonly sessionsPath: string;
  private sessions: Map<string, CloudSession> = new Map();

  constructor(rootDir: string) {
    const resolvedRoot = path.resolve(rootDir);
    this.costGuard = new CostAndQuotaGuard();
    this.storage = new CloudStorageManager(resolvedRoot, this.costGuard);
    this.analyzer = new ProjectAnalyzer();
    this.providers = new ProviderRegistry(resolvedRoot, this.costGuard);
    this.scheduler = new IntelligentCloudScheduler(this.costGuard);
    this.aiOrganizer = new YmsAiOrganizer(this.costGuard);
    this.sessionsPath = path.join(resolvedRoot, "sessions.json");
    this.loadSessions();
  }

  setAiPlanner(planner: YmsAiModelPlanner | null): void {
    this.aiOrganizer.setPlanner(planner);
  }

  private loadSessions(): void {
    if (!fs.existsSync(this.sessionsPath)) return;
    try {
      const list = JSON.parse(
        fs.readFileSync(this.sessionsPath, "utf8"),
      ) as CloudSession[];
      for (const s of list) {
        this.sessions.set(s.id, s);
      }
    } catch {
      this.sessions.clear();
    }
  }

  private persistSessions(): void {
    const tmp = `${this.sessionsPath}.${process.pid}.tmp`;
    fs.writeFileSync(
      tmp,
      JSON.stringify(Array.from(this.sessions.values()), null, 2),
      "utf8",
    );
    fs.renameSync(tmp, this.sessionsPath);
  }

  async createProject(input: CreateProjectInput): Promise<CloudProject> {
    if (input.sourceType === "url" && input.sourceUrl) {
      const check = await validateWorkerEndpoint(input.sourceUrl, {
        resolveDns: false,
      });
      if (!check.ok) {
        throw new Error(check.error ?? "Invalid project URL");
      }
    }

    const id = `proj_${crypto.randomBytes(5).toString("hex")}`;
    const now = new Date().toISOString();

    const placeholder: CloudProject = {
      id,
      ownerUserId: input.ownerUserId,
      name: input.name.trim() || "Untitled Cloud Project",
      category: input.category ?? "web",
      sourceType: input.sourceType,
      sourceUrl: input.sourceUrl?.trim() || null,
      description: input.description?.trim() || "",
      createdAt: now,
      updatedAt: now,
      storageBytes: 0,
      tempBytes: 0,
      snapshotCount: 0,
      analysis: {
        detectedCategory: input.category ?? "web",
        runtimeLabel: "Pending Analysis",
        fileCount: 0,
        totalBytes: 0,
        estimatedCpuCores: 1,
        estimatedRamMb: 128,
        gpuRequired: false,
        estimatedGpuVramMb: 0,
        estimatedStorageMb: 8,
        splitable: false,
        splitReason: "Pending analysis",
        recommendedStreamMode: "iframe-sandbox",
        entrypoint: null,
        warnings: [],
        analyzedAt: now,
      },
    };

    this.storage.saveProjectRecord(placeholder);

    let fileEntries = [];
    const textContents: Record<string, string> = {};
    if (input.files && input.files.length > 0) {
      fileEntries = this.storage.writeProjectFiles(
        input.ownerUserId,
        id,
        input.files,
      );
      for (const f of input.files) {
        if (f.encoding !== "base64") {
          textContents[f.path] = f.content.slice(0, 8000);
        }
      }
    } else {
      fileEntries = this.storage.listProjectFiles(input.ownerUserId, id);
    }

    const analysis = this.analyzer.analyze({
      preferredCategory: input.category,
      sourceType: input.sourceType,
      sourceUrl: placeholder.sourceUrl,
      files: fileEntries,
      fileContents: textContents,
    });

    const updated: CloudProject = {
      ...placeholder,
      category: input.category ?? analysis.detectedCategory,
      storageBytes: fileEntries.reduce((s, f) => s + f.sizeBytes, 0),
      analysis,
      updatedAt: new Date().toISOString(),
    };
    this.storage.saveProjectRecord(updated);
    return updated;
  }

  reanalyzeProject(ownerUserId: string, projectId: string): CloudProject {
    const proj = this.storage.getProject(ownerUserId, projectId);
    if (!proj) throw new Error("Project not found");
    const files = this.storage.listProjectFiles(ownerUserId, projectId);
    const contents: Record<string, string> = {};
    for (const f of files.slice(0, 12)) {
      if (f.sizeBytes <= 65536) {
        const buf = this.storage.readProjectFileBuffer(
          ownerUserId,
          projectId,
          f.path,
        );
        if (buf) contents[f.path] = buf.toString("utf8");
      }
    }
    const analysis = this.analyzer.analyze({
      preferredCategory: proj.category,
      sourceType: proj.sourceType,
      sourceUrl: proj.sourceUrl,
      files,
      fileContents: contents,
    });
    const updated: CloudProject = {
      ...proj,
      analysis,
      updatedAt: new Date().toISOString(),
    };
    this.storage.saveProjectRecord(updated);
    return updated;
  }

  scheduleProject(
    ownerUserId: string,
    projectId: string,
    excludeIds: Set<string> = new Set(),
  ): ScheduleDecision {
    const proj = this.storage.getProject(ownerUserId, projectId);
    if (!proj) throw new Error("Project not found");
    const userProviders = this.providers.listForUser(ownerUserId);
    const baseline = this.scheduler.schedule(proj, userProviders, excludeIds);
    return this.aiOrganizer.applyValidatedProposal(
      proj,
      baseline,
      userProviders,
      excludeIds,
      null,
      this.aiOrganizer.getActiveEngineMeta(ownerUserId),
    );
  }

  async scheduleProjectAsync(
    ownerUserId: string,
    projectId: string,
    excludeIds: Set<string> = new Set(),
  ): Promise<ScheduleDecision> {
    const proj = this.storage.getProject(ownerUserId, projectId);
    if (!proj) throw new Error("Project not found");
    return this.aiOrganizer.scheduleWithAi(
      proj,
      this.providers.listForUser(ownerUserId),
      excludeIds,
    );
  }

  async organizeSite(
    ownerUserId: string,
    command?: string,
  ): Promise<SiteOrganizationReport> {
    const quota = this.storage.getQuotaSummary(ownerUserId);
    return this.aiOrganizer.organizeSite({
      ownerUserId,
      command,
      projects: this.storage.listProjects(ownerUserId),
      providers: this.providers.listForUser(ownerUserId),
      sessions: this.listSessions(ownerUserId),
      storageUsedBytes: quota.storageUsedBytes,
      storageLimitBytes: quota.storageLimitBytes,
      reanalyzeProject: (projectId) => this.reanalyzeProject(ownerUserId, projectId),
      probeProvider: (providerId) => this.providers.probe(ownerUserId, providerId),
      cleanTemp: (projectId) => this.storage.cleanTempFiles(ownerUserId, projectId),
      evaluateIdleSession: (session) => this.evaluateIdlePolicy(session),
      launchProject: (projectId) => this.launchProject(ownerUserId, projectId, "/api/cloud"),
    });
  }

  async launchProject(
    ownerUserId: string,
    projectId: string,
    baseApiPath = "/api/cloud",
  ): Promise<CloudSession> {
    const proj = this.reanalyzeProject(ownerUserId, projectId);
    const decision = await this.aiOrganizer.scheduleWithAi(
      proj,
      this.providers.listForUser(ownerUserId),
    );
    const now = new Date().toISOString();
    const sessionId = `sess_${crypto.randomBytes(5).toString("hex")}`;

    if (proj.storageBytes > 0) {
      this.storage.createSnapshot(
        ownerUserId,
        projectId,
        "Pre-launch checkpoint",
        "pre_launch",
      );
    }

    const workerNames = decision.assignedProviderIds
      .map((id) => this.providers.getForUser(ownerUserId, id)?.name ?? id)
      .filter(Boolean);

    let previewUrl: string | null = null;
    if (decision.feasible && decision.streamMode === "iframe-sandbox") {
      if (proj.sourceType === "url" && proj.sourceUrl) {
        previewUrl = proj.sourceUrl;
      } else if (proj.analysis.entrypoint) {
        previewUrl = `${baseApiPath}/preview/${proj.id}/${proj.analysis.entrypoint}`;
      }
    }

    const session: CloudSession = {
      id: sessionId,
      projectId: proj.id,
      ownerUserId,
      state: decision.feasible ? "starting" : "blocked",
      stateReason: decision.summary,
      streamMode: decision.streamMode,
      previewUrl,
      workerIds: decision.assignedProviderIds,
      workerNames,
      tasks: decision.tasks,
      failoverEvents: [],
      activeBackgroundJob: proj.category === "ai",
      idleGraceSeconds: decision.aiMeta?.idleGraceSeconds ?? 30,
      idlePauseSeconds: decision.aiMeta?.idlePauseSeconds ?? 90,
      lastActivityAt: now,
      lastHeartbeatAt: now,
      createdAt: now,
      updatedAt: now,
      logs: [
        `[${now}] Analyzed project "${proj.name}" (${proj.analysis.runtimeLabel})`,
        `[${now}] YMS AI Orchestrator (${decision.aiMeta?.modelName ?? "YMS AI"}): ${decision.reasonCode} — ${decision.summary}`,
      ],
    };

    if (!decision.feasible) {
      this.sessions.set(session.id, session);
      this.persistSessions();
      return session;
    }

    // Consume 1 quota unit per allocated remote/self-hosted worker
    for (const pid of decision.assignedProviderIds) {
      this.providers.consumeQuota(ownerUserId, pid, 1);
    }

    if (decision.streamMode === "iframe-sandbox") {
      session.state = "running";
      session.stateReason =
        "Running inside isolated browser sandbox; host server execution disabled.";
      session.tasks = session.tasks.map((t) => ({
        ...t,
        status: "running",
        attemptCount: 1,
      }));
      session.logs.push(
        `[${new Date().toISOString()}] Stream engine mounted isolated sandbox preview.`,
      );
    } else {
      await this.executeWorkerTasks(ownerUserId, proj, session);
    }

    session.updatedAt = new Date().toISOString();
    this.sessions.set(session.id, session);
    this.persistSessions();
    return session;
  }

  private async executeWorkerTasks(
    ownerUserId: string,
    project: CloudProject,
    session: CloudSession,
  ): Promise<void> {
    session.state = "running";
    session.stateReason = `Executing ${session.tasks.length} task(s) via YMS Cloud Orchestrator`;

    for (const task of session.tasks) {
      const provider = task.assignedProviderId
        ? this.providers.getForUser(ownerUserId, task.assignedProviderId)
        : null;
      if (!provider) {
        task.status = "failed";
        task.error = "Assigned worker not found";
        continue;
      }

      task.status = "running";
      task.attemptCount += 1;

      if (provider.endpointUrl) {
        try {
          const res = await secureOutboundRequest(`${provider.endpointUrl}/execute`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              sessionId: session.id,
              projectId: project.id,
              taskId: task.id,
              role: task.role,
              category: project.category,
            }),
            timeoutMs: 8000,
            maxBytes: 512 * 1024,
          });
          if (!res.ok) {
            throw new Error(`Worker HTTP ${res.status}`);
          }
          let summary: string | undefined;
          try {
            const payload = JSON.parse(res.bodyText) as { summary?: string };
            summary = payload.summary;
          } catch {
            summary = undefined;
          }
          task.status = "completed";
          task.outputSummary = summary ?? `Completed remotely on ${provider.name}`;
          session.logs.push(
            `[${new Date().toISOString()}] Task "${task.label}" completed on ${provider.name}.`,
          );
        } catch (err) {
          task.status = "failed";
          task.error =
            err instanceof OutboundSecurityError || err instanceof Error
              ? err.message
              : "Remote worker call failed";
          session.logs.push(
            `[${new Date().toISOString()}] Task "${task.label}" failed on ${provider.name}: ${task.error}`,
          );
          if (task.stateless) {
            await this.handleStatelessTaskFailover(
              ownerUserId,
              project,
              session,
              task.id,
              provider.id,
              task.error,
            );
          }
        }
      } else if (provider.id === "builtin-analysis-worker") {
        // Safe static workspace inspection (no untrusted code execution)
        const files = this.storage.listProjectFiles(ownerUserId, project.id);
        const report = {
          projectId: project.id,
          taskId: task.id,
          fileCount: files.length,
          totalBytes: files.reduce((s, f) => s + f.sizeBytes, 0),
          runtimeLabel: project.analysis.runtimeLabel,
          evaluatedAt: new Date().toISOString(),
        };
        this.storage.writeTempArtifact(
          ownerUserId,
          project.id,
          `${session.id}-${task.id}.json`,
          JSON.stringify(report, null, 2),
        );
        task.status = "completed";
        task.outputSummary = `Analyzed ${files.length} file(s) (${report.totalBytes} bytes) in safe workspace node.`;
        session.logs.push(
          `[${new Date().toISOString()}] ${task.label}: ${task.outputSummary}`,
        );
      } else {
        task.status = "blocked";
        task.error =
          "Worker does not expose an executable HTTP endpoint or browser sandbox.";
      }
    }

    const anyFailed = session.tasks.some((t) => t.status === "failed");
    const allCompleted = session.tasks.every((t) => t.status === "completed");
    session.activeBackgroundJob = false;
    if (allCompleted) {
      session.state = "completed";
      session.stateReason = "All scheduled cloud tasks completed and validated.";
    } else if (anyFailed) {
      session.state = "failed";
      session.stateReason =
        "One or more worker tasks failed; see task and failover logs.";
    }
  }

  private async handleStatelessTaskFailover(
    ownerUserId: string,
    project: CloudProject,
    session: CloudSession,
    taskId: string,
    failedProviderId: string,
    reason: string,
  ): Promise<void> {
    this.providers.setStatusForUser(ownerUserId, failedProviderId, "cooldown", reason);
    const exclude = new Set<string>([failedProviderId]);
    const decision = this.scheduler.schedule(
      project,
      this.providers.listForUser(ownerUserId),
      exclude,
    );
    const backupId = decision.assignedProviderIds[0] ?? null;
    const backup = backupId
      ? this.providers.getForUser(ownerUserId, backupId)
      : null;

    const snap = this.storage.createSnapshot(
      ownerUserId,
      project.id,
      `Failover backup (${failedProviderId})`,
      "failover",
    );

    const event: FailoverEvent = {
      id: `fo_${crypto.randomBytes(3).toString("hex")}`,
      timestamp: new Date().toISOString(),
      fromProviderId: failedProviderId,
      toProviderId: backupId,
      reason,
      mode: backup ? "stateless_redispatch" : "failed_no_backup",
      snapshotId: snap.id,
    };
    session.failoverEvents.push(event);

    const task = session.tasks.find((t) => t.id === taskId);
    if (task && backup) {
      task.assignedProviderId = backup.id;
      task.assignedProviderName = backup.name;
      task.status = "reassigned";
      task.error = undefined;
      task.outputSummary = `Reassigned to backup free worker "${backup.name}" after snapshot ${snap.id}.`;
      session.logs.push(
        `[${event.timestamp}] Failover: reassigned "${task.label}" from ${failedProviderId} to ${backup.name}.`,
      );
    } else {
      session.logs.push(
        `[${event.timestamp}] Failover failed: no healthy backup free worker available.`,
      );
    }
  }

  listSessions(ownerUserId: string): CloudSession[] {
    const list = Array.from(this.sessions.values())
      .filter((s) => s.ownerUserId === ownerUserId)
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    for (const s of list) {
      this.evaluateIdlePolicy(s);
    }
    return list;
  }

  getSession(ownerUserId: string, sessionId: string): CloudSession | null {
    const s = this.sessions.get(sessionId);
    if (!s || s.ownerUserId !== ownerUserId) return null;
    this.evaluateIdlePolicy(s);
    return s;
  }

  evaluateIdlePolicy(session: CloudSession, nowMs = Date.now()): CloudSession {
    if (
      session.state !== "running" &&
      session.state !== "evaluating_idle"
    ) {
      return session;
    }

    // Never suspend active background processing solely due to lack of touch input
    if (session.activeBackgroundJob) {
      if (session.state === "evaluating_idle") {
        session.state = "running";
        session.stateReason = "Active background job running — idle suspend bypassed.";
      }
      return session;
    }

    const lastMs = Date.parse(session.lastActivityAt);
    if (Number.isNaN(lastMs)) return session;
    const idleSec = (nowMs - lastMs) / 1000;

    if (idleSec >= session.idlePauseSeconds) {
      if (this.storage.getProject(session.ownerUserId, session.projectId)) {
        this.storage.createSnapshot(
          session.ownerUserId,
          session.projectId,
          "Auto-suspend idle snapshot",
          "idle_suspend",
        );
      }
      session.state = "paused";
      session.stateReason = `Paused automatically after ${Math.round(idleSec)}s idle to save free worker quota; project snapshot saved.`;
      session.updatedAt = new Date(nowMs).toISOString();
      session.logs.push(
        `[${session.updatedAt}] Idle controller saved snapshot and paused session.`,
      );
      this.persistSessions();
    } else if (
      idleSec >= session.idleGraceSeconds &&
      session.state === "running"
    ) {
      session.state = "evaluating_idle";
      session.stateReason = `Evaluating inactivity (${Math.round(idleSec)}s without user or job activity).`;
      session.updatedAt = new Date(nowMs).toISOString();
      this.persistSessions();
    }
    return session;
  }

  recordHeartbeat(
    ownerUserId: string,
    sessionId: string,
    opts: { userTouched?: boolean; activeBackgroundJob?: boolean } = {},
  ): CloudSession {
    const session = this.getSession(ownerUserId, sessionId);
    if (!session) throw new Error("Session not found");
    const now = new Date().toISOString();
    session.lastHeartbeatAt = now;
    if (opts.userTouched !== false) {
      session.lastActivityAt = now;
      if (session.state === "evaluating_idle") {
        session.state = "running";
        session.stateReason = "Activity resumed.";
      }
    }
    if (opts.activeBackgroundJob !== undefined) {
      session.activeBackgroundJob = opts.activeBackgroundJob;
    }
    session.updatedAt = now;
    this.persistSessions();
    return session;
  }

  pauseSession(ownerUserId: string, sessionId: string): CloudSession {
    const session = this.getSession(ownerUserId, sessionId);
    if (!session) throw new Error("Session not found");
    const snap = this.storage.createSnapshot(
      ownerUserId,
      session.projectId,
      "Manual pause checkpoint",
      "idle_suspend",
    );
    session.state = "paused";
    session.activeBackgroundJob = false;
    session.stateReason = `Paused by user; snapshot ${snap.id} saved to Cloud Storage.`;
    session.updatedAt = new Date().toISOString();
    session.logs.push(
      `[${session.updatedAt}] Session paused manually (snapshot ${snap.id}).`,
    );
    this.persistSessions();
    return session;
  }

  resumeSession(ownerUserId: string, sessionId: string): CloudSession {
    const session = this.getSession(ownerUserId, sessionId);
    if (!session) throw new Error("Session not found");
    const proj = this.storage.getProject(ownerUserId, session.projectId);
    if (!proj) throw new Error("Project not found");

    const decision = this.scheduler.schedule(
      proj,
      this.providers.listForUser(ownerUserId),
    );
    if (!decision.feasible) {
      session.state = "blocked";
      session.stateReason = decision.summary;
      session.updatedAt = new Date().toISOString();
      this.persistSessions();
      return session;
    }

    const now = new Date().toISOString();
    session.workerIds = decision.assignedProviderIds;
    session.workerNames = decision.assignedProviderIds.map(
      (id) => this.providers.getForUser(ownerUserId, id)?.name ?? id,
    );
    session.state = "running";
    session.stateReason = `Resumed on free worker(s): ${session.workerNames.join(", ")}`;
    session.lastActivityAt = now;
    session.lastHeartbeatAt = now;
    session.updatedAt = now;
    session.logs.push(`[${now}] Session resumed from Cloud Storage.`);
    this.persistSessions();
    return session;
  }

  stopSession(ownerUserId: string, sessionId: string): CloudSession {
    const session = this.getSession(ownerUserId, sessionId);
    if (!session) throw new Error("Session not found");
    session.state = "stopped";
    session.activeBackgroundJob = false;
    session.stateReason = "Session stopped and worker slots released.";
    session.updatedAt = new Date().toISOString();
    session.logs.push(`[${session.updatedAt}] Session stopped by user.`);
    this.persistSessions();
    return session;
  }

  triggerFailover(
    ownerUserId: string,
    sessionId: string,
    reason = "Free worker quota exhausted or degraded",
  ): CloudSession {
    const session = this.getSession(ownerUserId, sessionId);
    if (!session) throw new Error("Session not found");
    const proj = this.storage.getProject(ownerUserId, session.projectId);
    if (!proj) throw new Error("Project not found");

    const currentWorkerId = session.workerIds[0] ?? "none";
    const exclude = new Set<string>(
      currentWorkerId !== "none" ? [currentWorkerId] : [],
    );

    const snap = this.storage.createSnapshot(
      ownerUserId,
      proj.id,
      "Failover safety snapshot",
      "failover",
    );

    const backupDecision = this.scheduler.schedule(
      proj,
      this.providers.listForUser(ownerUserId),
      exclude,
    );

    const isStateless = proj.category === "web" || proj.analysis.splitable;
    const now = new Date().toISOString();

    if (!backupDecision.feasible) {
      const event: FailoverEvent = {
        id: `fo_${crypto.randomBytes(3).toString("hex")}`,
        timestamp: now,
        fromProviderId: currentWorkerId,
        toProviderId: null,
        reason,
        mode: "failed_no_backup",
        snapshotId: snap.id,
      };
      session.failoverEvents.push(event);
      session.state = "paused";
      session.stateReason = `Primary worker unavailable (${reason}). Saved snapshot ${snap.id}; no backup free worker currently available.`;
      session.logs.push(`[${now}] ${session.stateReason}`);
      session.updatedAt = now;
      this.persistSessions();
      return session;
    }

    const backupId = backupDecision.assignedProviderIds[0];
    const backupName =
      this.providers.getForUser(ownerUserId, backupId)?.name ?? backupId;
    const mode = isStateless
      ? "stateless_redispatch"
      : "stateful_snapshot_relaunch";

    const event: FailoverEvent = {
      id: `fo_${crypto.randomBytes(3).toString("hex")}`,
      timestamp: now,
      fromProviderId: currentWorkerId,
      toProviderId: backupId,
      reason,
      mode,
      snapshotId: snap.id,
    };
    session.failoverEvents.push(event);
    session.workerIds = backupDecision.assignedProviderIds;
    session.workerNames = backupDecision.assignedProviderIds.map(
      (id) => this.providers.getForUser(ownerUserId, id)?.name ?? id,
    );
    session.state = "running";
    session.stateReason = isStateless
      ? `Stateless failover: re-dispatched cleanly to "${backupName}" with snapshot ${snap.id}.`
      : `Stateful failover: saved snapshot ${snap.id} and relaunched session on "${backupName}".`;
    session.logs.push(`[${now}] ${session.stateReason}`);
    session.updatedAt = now;
    this.persistSessions();
    return session;
  }
}
