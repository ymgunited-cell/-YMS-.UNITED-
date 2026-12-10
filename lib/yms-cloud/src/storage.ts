import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type {
  CloudProject,
  CloudQuotaSummary,
  ProjectSnapshot,
  StoredFileEntry,
} from "./types.js";
import { CostAndQuotaGuard } from "./cost-guard.js";
import { resolveSafePath, sanitizeRelativePath } from "./security.js";

export interface IncomingFilePayload {
  path: string;
  content: string;
  encoding?: "utf8" | "base64";
}

interface PersistedIndex {
  projects: Record<string, CloudProject>;
  snapshots: Record<string, ProjectSnapshot[]>;
}

const DEFAULT_STORAGE_LIMIT_BYTES = 100 * 1024 * 1024; // 100 MB per user free tier
const MAX_SNAPSHOTS_PER_PROJECT = 10;
const MAX_PROJECTS_PER_USER = 30;

export class CloudStorageManager {
  private readonly rootDir: string;
  private readonly indexFile: string;
  private readonly costGuard: CostAndQuotaGuard;
  private index: PersistedIndex = { projects: {}, snapshots: {} };

  constructor(rootDir: string, costGuard: CostAndQuotaGuard) {
    this.rootDir = path.resolve(rootDir);
    this.indexFile = path.join(this.rootDir, "cloud-index.json");
    this.costGuard = costGuard;
    this.ensureInit();
  }

  private ensureInit(): void {
    fs.mkdirSync(this.rootDir, { recursive: true });
    fs.mkdirSync(path.join(this.rootDir, "workspaces"), { recursive: true });
    fs.mkdirSync(path.join(this.rootDir, "snapshots"), { recursive: true });
    fs.mkdirSync(path.join(this.rootDir, "temp"), { recursive: true });
    if (fs.existsSync(this.indexFile)) {
      try {
        const raw = fs.readFileSync(this.indexFile, "utf8");
        const parsed = JSON.parse(raw) as PersistedIndex;
        this.index = {
          projects: parsed.projects ?? {},
          snapshots: parsed.snapshots ?? {},
        };
      } catch {
        this.index = { projects: {}, snapshots: {} };
      }
    }
  }

  private persistIndex(): void {
    const tmp = `${this.indexFile}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.index, null, 2), "utf8");
    fs.renameSync(tmp, this.indexFile);
  }

  private getProjectDir(ownerUserId: string, projectId: string): string {
    const safeOwner = ownerUserId.replace(/[^a-zA-Z0-9_-]/g, "_");
    const safeProj = projectId.replace(/[^a-zA-Z0-9_-]/g, "_");
    return path.join(this.rootDir, "workspaces", safeOwner, safeProj);
  }

  private getSnapshotBaseDir(ownerUserId: string, projectId: string): string {
    const safeOwner = ownerUserId.replace(/[^a-zA-Z0-9_-]/g, "_");
    const safeProj = projectId.replace(/[^a-zA-Z0-9_-]/g, "_");
    return path.join(this.rootDir, "snapshots", safeOwner, safeProj);
  }

  private getTempDir(ownerUserId: string, projectId: string): string {
    const safeOwner = ownerUserId.replace(/[^a-zA-Z0-9_-]/g, "_");
    const safeProj = projectId.replace(/[^a-zA-Z0-9_-]/g, "_");
    return path.join(this.rootDir, "temp", safeOwner, safeProj);
  }

  private computeDirSize(dir: string): number {
    if (!fs.existsSync(dir)) return 0;
    let total = 0;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        total += this.computeDirSize(full);
      } else if (entry.isFile()) {
        total += fs.statSync(full).size;
      }
    }
    return total;
  }

  getUserStorageUsedBytes(ownerUserId: string): number {
    return Object.values(this.index.projects)
      .filter((p) => p.ownerUserId === ownerUserId)
      .reduce((acc, p) => acc + p.storageBytes, 0);
  }

  getQuotaSummary(ownerUserId: string): CloudQuotaSummary {
    return {
      storageLimitBytes: DEFAULT_STORAGE_LIMIT_BYTES,
      storageUsedBytes: this.getUserStorageUsedBytes(ownerUserId),
      maxSnapshotsPerProject: MAX_SNAPSHOTS_PER_PROJECT,
      maxProjectsPerUser: MAX_PROJECTS_PER_USER,
      zeroCostEnforced: true,
      blockedPaidAttempts: this.costGuard.getBlockedPaidAttempts(),
    };
  }

  listProjects(ownerUserId: string): CloudProject[] {
    return Object.values(this.index.projects)
      .filter((p) => p.ownerUserId === ownerUserId)
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  }

  getProject(ownerUserId: string, projectId: string): CloudProject | null {
    const proj = this.index.projects[projectId];
    if (!proj || proj.ownerUserId !== ownerUserId) return null;
    return proj;
  }

  saveProjectRecord(project: CloudProject): void {
    const existingCount = this.listProjects(project.ownerUserId).length;
    if (!this.index.projects[project.id] && existingCount >= MAX_PROJECTS_PER_USER) {
      throw new Error(
        `Project limit reached (${MAX_PROJECTS_PER_USER} projects per user in free storage tier).`,
      );
    }
    this.index.projects[project.id] = project;
    this.persistIndex();
  }

  writeProjectFiles(
    ownerUserId: string,
    projectId: string,
    files: IncomingFilePayload[],
  ): StoredFileEntry[] {
    const projDir = this.getProjectDir(ownerUserId, projectId);
    fs.mkdirSync(projDir, { recursive: true });

    const decoded: { cleanPath: string; buf: Buffer }[] = [];
    let incomingTotal = 0;
    for (const file of files) {
      const cleanPath = sanitizeRelativePath(file.path);
      const buf =
        file.encoding === "base64"
          ? Buffer.from(file.content, "base64")
          : Buffer.from(file.content, "utf8");
      incomingTotal += buf.byteLength;
      decoded.push({ cleanPath, buf });
    }

    const used = this.getUserStorageUsedBytes(ownerUserId);
    const quotaDecision = this.costGuard.canWriteStorage(
      used,
      incomingTotal,
      DEFAULT_STORAGE_LIMIT_BYTES,
    );
    if (!quotaDecision.allowed) {
      throw new Error(quotaDecision.reason);
    }

    for (const item of decoded) {
      const target = resolveSafePath(projDir, item.cleanPath);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, item.buf);
    }

    const storageBytes = this.computeDirSize(projDir);
    if (this.index.projects[projectId]) {
      this.index.projects[projectId].storageBytes = storageBytes;
      this.index.projects[projectId].updatedAt = new Date().toISOString();
      this.persistIndex();
    }

    return this.listProjectFiles(ownerUserId, projectId);
  }

  listProjectFiles(ownerUserId: string, projectId: string): StoredFileEntry[] {
    const proj = this.getProject(ownerUserId, projectId);
    if (!proj) return [];
    const projDir = this.getProjectDir(ownerUserId, projectId);
    if (!fs.existsSync(projDir)) return [];

    const results: StoredFileEntry[] = [];
    const walk = (dir: string, prefix: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full, rel);
        } else if (entry.isFile()) {
          const stat = fs.statSync(full);
          results.push({
            path: rel,
            sizeBytes: stat.size,
            updatedAt: stat.mtime.toISOString(),
            isEntrypoint: proj.analysis.entrypoint === rel,
          });
        }
      }
    };
    walk(projDir, "");
    return results.sort((a, b) => a.path.localeCompare(b.path));
  }

  readProjectFileBuffer(
    ownerUserId: string,
    projectId: string,
    relativePath: string,
  ): Buffer | null {
    const proj = this.getProject(ownerUserId, projectId);
    if (!proj) return null;
    const projDir = this.getProjectDir(ownerUserId, projectId);
    const target = resolveSafePath(projDir, relativePath);
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) return null;
    return fs.readFileSync(target);
  }

  deleteProjectFile(
    ownerUserId: string,
    projectId: string,
    relativePath: string,
  ): boolean {
    const proj = this.getProject(ownerUserId, projectId);
    if (!proj) return false;
    const projDir = this.getProjectDir(ownerUserId, projectId);
    const target = resolveSafePath(projDir, relativePath);
    if (!fs.existsSync(target)) return false;
    fs.rmSync(target, { force: true });
    proj.storageBytes = this.computeDirSize(projDir);
    proj.updatedAt = new Date().toISOString();
    this.persistIndex();
    return true;
  }

  writeTempArtifact(
    ownerUserId: string,
    projectId: string,
    relativePath: string,
    content: string,
  ): number {
    const proj = this.getProject(ownerUserId, projectId);
    if (!proj) throw new Error("Project not found");
    const tempDir = this.getTempDir(ownerUserId, projectId);
    fs.mkdirSync(tempDir, { recursive: true });
    const target = resolveSafePath(tempDir, relativePath);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content, "utf8");
    const tempBytes = this.computeDirSize(tempDir);
    proj.tempBytes = tempBytes;
    this.persistIndex();
    return tempBytes;
  }

  cleanTempFiles(ownerUserId: string, projectId: string): number {
    const proj = this.getProject(ownerUserId, projectId);
    if (!proj) return 0;
    const tempDir = this.getTempDir(ownerUserId, projectId);
    const freed = this.computeDirSize(tempDir);
    fs.rmSync(tempDir, { recursive: true, force: true });
    proj.tempBytes = 0;
    proj.updatedAt = new Date().toISOString();
    this.persistIndex();
    return freed;
  }

  createSnapshot(
    ownerUserId: string,
    projectId: string,
    label: string,
    reason: ProjectSnapshot["reason"],
  ): ProjectSnapshot {
    const proj = this.getProject(ownerUserId, projectId);
    if (!proj) throw new Error("Project not found");

    const projDir = this.getProjectDir(ownerUserId, projectId);
    const snapBase = this.getSnapshotBaseDir(ownerUserId, projectId);
    const snapId = `snap_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
    const snapDir = path.join(snapBase, snapId);
    fs.mkdirSync(snapDir, { recursive: true });

    let fileCount = 0;
    let totalBytes = 0;
    if (fs.existsSync(projDir)) {
      const copyWalk = (src: string, dest: string) => {
        for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
          const s = path.join(src, entry.name);
          const d = path.join(dest, entry.name);
          if (entry.isDirectory()) {
            fs.mkdirSync(d, { recursive: true });
            copyWalk(s, d);
          } else if (entry.isFile()) {
            fs.copyFileSync(s, d);
            fileCount += 1;
            totalBytes += fs.statSync(d).size;
          }
        }
      };
      copyWalk(projDir, snapDir);
    }

    const snap: ProjectSnapshot = {
      id: snapId,
      projectId,
      ownerUserId,
      label: label.trim() || `Snapshot ${new Date().toLocaleTimeString()}`,
      reason,
      fileCount,
      totalBytes,
      createdAt: new Date().toISOString(),
    };

    const list = this.index.snapshots[projectId] ?? [];
    list.unshift(snap);
    while (list.length > MAX_SNAPSHOTS_PER_PROJECT) {
      const dropped = list.pop();
      if (dropped) {
        fs.rmSync(path.join(snapBase, dropped.id), {
          recursive: true,
          force: true,
        });
      }
    }
    this.index.snapshots[projectId] = list;
    proj.snapshotCount = list.length;
    proj.updatedAt = new Date().toISOString();
    this.persistIndex();
    return snap;
  }

  listSnapshots(ownerUserId: string, projectId: string): ProjectSnapshot[] {
    const proj = this.getProject(ownerUserId, projectId);
    if (!proj) return [];
    return (this.index.snapshots[projectId] ?? []).filter(
      (s) => s.ownerUserId === ownerUserId,
    );
  }

  restoreSnapshot(
    ownerUserId: string,
    projectId: string,
    snapshotId: string,
  ): ProjectSnapshot {
    const proj = this.getProject(ownerUserId, projectId);
    if (!proj) throw new Error("Project not found");

    const list = this.index.snapshots[projectId] ?? [];
    const snap = list.find(
      (s) => s.id === snapshotId && s.ownerUserId === ownerUserId,
    );
    if (!snap) throw new Error("Snapshot not found");

    const snapDir = path.join(
      this.getSnapshotBaseDir(ownerUserId, projectId),
      snapshotId,
    );
    if (!fs.existsSync(snapDir)) {
      throw new Error("Snapshot directory missing on disk");
    }

    const projDir = this.getProjectDir(ownerUserId, projectId);
    fs.rmSync(projDir, { recursive: true, force: true });
    fs.mkdirSync(projDir, { recursive: true });

    const copyWalk = (src: string, dest: string) => {
      for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
        const s = path.join(src, entry.name);
        const d = path.join(dest, entry.name);
        if (entry.isDirectory()) {
          fs.mkdirSync(d, { recursive: true });
          copyWalk(s, d);
        } else if (entry.isFile()) {
          fs.copyFileSync(s, d);
        }
      }
    };
    copyWalk(snapDir, projDir);

    proj.storageBytes = this.computeDirSize(projDir);
    proj.updatedAt = new Date().toISOString();
    this.persistIndex();
    return snap;
  }

  deleteProject(ownerUserId: string, projectId: string): boolean {
    const proj = this.getProject(ownerUserId, projectId);
    if (!proj) return false;
    fs.rmSync(this.getProjectDir(ownerUserId, projectId), {
      recursive: true,
      force: true,
    });
    fs.rmSync(this.getSnapshotBaseDir(ownerUserId, projectId), {
      recursive: true,
      force: true,
    });
    fs.rmSync(this.getTempDir(ownerUserId, projectId), {
      recursive: true,
      force: true,
    });
    delete this.index.projects[projectId];
    delete this.index.snapshots[projectId];
    this.persistIndex();
    return true;
  }
}
