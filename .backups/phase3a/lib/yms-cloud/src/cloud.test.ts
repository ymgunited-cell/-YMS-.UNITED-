import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  CloudPlatformOrchestrator,
  CostAndQuotaGuard,
  sanitizeRelativePath,
  validateWorkerEndpoint,
} from "./index.js";

test("CostAndQuotaGuard blocks paid and unknown providers strictly", () => {
  const guard = new CostAndQuotaGuard();
  assert.equal(guard.isTierAllowed("paid").allowed, false);
  assert.equal(guard.isTierAllowed("unknown").allowed, false);
  assert.equal(guard.isTierAllowed("free-tier").allowed, true);
  assert.equal(guard.isTierAllowed("self-hosted").allowed, true);
  assert.equal(guard.getBlockedPaidAttempts(), 2);
});

test("Security blocks path traversal, secret files, and SSRF private IPs", async () => {
  assert.throws(() => sanitizeRelativePath("../../etc/passwd"));
  assert.throws(() => sanitizeRelativePath(".env.production"));
  assert.throws(() => sanitizeRelativePath("keys/service-account.json"));

  const metaCheck = await validateWorkerEndpoint("http://169.254.169.254/latest", {
    allowLocalDev: false,
    resolveDns: false,
  });
  assert.equal(metaCheck.ok, false);

  const loopbackCheck = await validateWorkerEndpoint("http://127.0.0.1:8080", {
    allowLocalDev: false,
    resolveDns: false,
  });
  assert.equal(loopbackCheck.ok, false);
});

test("Scheduler assigns 1 worker for web projects and blocks GPU games honestly when no GPU worker exists", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "yms-cloud-test-"));
  try {
    const cloud = new CloudPlatformOrchestrator(tmpDir);

    const webProj = await cloud.createProject({
      ownerUserId: "user-a",
      name: "Simple Site",
      sourceType: "upload",
      files: [{ path: "index.html", content: "<h1>Hello</h1>" }],
    });
    const webSched = cloud.scheduleProject("user-a", webProj.id);
    assert.equal(webSched.feasible, true);
    assert.equal(webSched.workerCount, 1);

    const gpuProj = await cloud.createProject({
      ownerUserId: "user-a",
      name: "Heavy 3D Game",
      category: "game",
      sourceType: "upload",
      files: [{ path: "game.exe", content: "binary-placeholder" }],
    });
    const gpuSched = cloud.scheduleProject("user-a", gpuProj.id);
    assert.equal(gpuSched.feasible, false);
    assert.equal(gpuSched.reasonCode, "NO_COMPATIBLE_FREE_WORKER");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Cloud storage isolates users A/B and snapshots restore cleanly", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "yms-cloud-iso-"));
  try {
    const cloud = new CloudPlatformOrchestrator(tmpDir);
    const projA = await cloud.createProject({
      ownerUserId: "user-a",
      name: "User A App",
      sourceType: "upload",
      files: [{ path: "index.html", content: "v1" }],
    });

    assert.equal(cloud.storage.getProject("user-b", projA.id), null);
    assert.equal(cloud.storage.listProjects("user-b").length, 0);

    const snap1 = cloud.storage.createSnapshot("user-a", projA.id, "v1", "manual");
    cloud.storage.writeProjectFiles("user-a", projA.id, [
      { path: "index.html", content: "v2" },
    ]);
    assert.equal(
      cloud.storage.readProjectFileBuffer("user-a", projA.id, "index.html")?.toString("utf8"),
      "v2",
    );

    cloud.storage.restoreSnapshot("user-a", projA.id, snap1.id);
    assert.equal(
      cloud.storage.readProjectFileBuffer("user-a", projA.id, "index.html")?.toString("utf8"),
      "v1",
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Idle controller respects active background jobs and suspends truly idle sessions", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "yms-cloud-idle-"));
  try {
    const cloud = new CloudPlatformOrchestrator(tmpDir);
    const proj = await cloud.createProject({
      ownerUserId: "user-a",
      name: "HTML5 Game",
      category: "game",
      sourceType: "upload",
      files: [{ path: "index.html", content: "<canvas id='c'></canvas>" }],
    });
    const session = await cloud.launchProject("user-a", proj.id);
    assert.equal(session.state, "running");

    // Simulate active background job -> must NOT pause even after 120s without touch
    cloud.recordHeartbeat("user-a", session.id, {
      userTouched: false,
      activeBackgroundJob: true,
    });
    const futureMs = Date.now() + 120_000;
    const stillRunning = cloud.evaluateIdlePolicy(session, futureMs);
    assert.equal(stillRunning.state, "running");

    // Disable background job -> must pause and save snapshot after idlePauseSeconds
    cloud.recordHeartbeat("user-a", session.id, {
      userTouched: false,
      activeBackgroundJob: false,
    });
    const paused = cloud.evaluateIdlePolicy(session, futureMs);
    assert.equal(paused.state, "paused");
    assert.ok(cloud.storage.listSnapshots("user-a", proj.id).length >= 1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("YmsAiOrganizer replaces static scheduler, rejects hallucinated/paid workers, and organizes site cleanly", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "yms-cloud-ai-org-"));
  try {
    const cloud = new CloudPlatformOrchestrator(tmpDir);
    const webProj = await cloud.createProject({
      ownerUserId: "user-a",
      name: "AI Organized Web",
      sourceType: "upload",
      files: [{ path: "index.html", content: "<h1>YMS AI</h1>" }],
    });

    // Attach a mock AI planner that attempts to suggest a non-existent/paid worker ID
    cloud.setAiPlanner({
      backendKind: "gemini",
      modelName: "gemini-4-hydrogen",
      isLiveModelAvailable: () => true,
      async planProject() {
        return {
          preferredProviderIds: ["nonexistent-paid-node"],
          idleGraceSeconds: 45,
          idlePauseSeconds: 120,
          confidenceScore: 95,
          reasoning: "تم التحليل عبر YMS AI",
          optimizationTips: ["تحسين الذاكرة"],
        };
      },
      async planSiteOrganization() {
        return {
          intent: "organize_all",
          summary: "تم تنظيم الموقع عبر YMS AI بنجاح.",
          recommendations: ["تفعيل الفحص الدوري للخوادم."],
        };
      },
    });

    const decision = await cloud.scheduleProjectAsync("user-a", webProj.id);
    assert.equal(decision.feasible, true);
    assert.equal(decision.aiMeta?.orchestratedBy, "YMS AI");
    assert.equal(decision.aiMeta?.llmEnhanced, true);
    assert.equal(decision.aiMeta?.policyValidated, true);
    // Must fall back to valid free built-in worker rather than the invalid proposed ID
    assert.equal(decision.assignedProviderIds[0], "builtin-browser-sandbox");
    assert.equal(decision.aiMeta?.idleGraceSeconds, 45);
    assert.equal(decision.aiMeta?.idlePauseSeconds, 120);

    // Verify organizeSite executes full organization report
    cloud.storage.writeTempArtifact("user-a", webProj.id, "stale.tmp", "temp-data");
    const report = await cloud.organizeSite("user-a", "نظّم الموقع بالكامل");
    assert.equal(report.orchestratedBy, "YMS AI");
    assert.equal(report.llmEnhanced, true);
    assert.ok(report.efficiencyScore >= 70);
    assert.ok(report.actions.some((a) => a.type === "reanalyze_project" && a.status === "executed"));
    assert.ok(report.actions.some((a) => a.type === "clean_temp" && a.status === "executed"));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
