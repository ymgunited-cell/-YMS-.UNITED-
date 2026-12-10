import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import {
  clearValidatedDnsCache,
  CloudAuthorizationError,
  CloudPlatformOrchestrator,
  CostAndQuotaGuard,
  LEGACY_UNCLAIMED_OWNER_ID,
  OutboundSecurityError,
  sanitizeRelativePath,
  secureOutboundRequest,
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

test("Security blocks path traversal, secret files, and SSRF private/IPv6/HTTP destinations", async () => {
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

  const extHttpCheck = await validateWorkerEndpoint("http://worker.example.com:8080", {
    allowLocalDev: true,
    isProduction: false,
    resolveDns: false,
  });
  assert.equal(extHttpCheck.ok, false);

  const prodLoopbackHttp = await validateWorkerEndpoint("http://127.0.0.1:8080", {
    allowLocalDev: true,
    isProduction: true,
    resolveDns: false,
  });
  assert.equal(prodLoopbackHttp.ok, false);

  for (const blockedUrl of [
    "http://[::1]:8080",
    "https://[fe80::1]:8443",
    "https://[fd00:ec2::254]/latest",
    "https://[::ffff:169.254.169.254]/latest",
    "https://user:pass@worker.example.com",
    "https://worker.example.com#frag",
    "https://metadata.google.internal/computeMetadata",
    "https://db.internal:5432",
    "https://worker.example.com:6379",
  ]) {
    const res = await validateWorkerEndpoint(blockedUrl, {
      allowLocalDev: false,
      isProduction: false,
      resolveDns: false,
    });
    assert.equal(res.ok, false, `Expected ${blockedUrl} to be rejected`);
  }
});

test("SSRF blocks simulated DNS rebinding to private IPs and never caches blocked results", async () => {
  clearValidatedDnsCache();
  let calls = 0;
  const check = await validateWorkerEndpoint("https://rebind.example.com", {
    isProduction: false,
    allowLocalDev: false,
    lookupFn: async () => {
      calls += 1;
      return [{ address: "10.0.0.5", family: 4 }];
    },
  });
  assert.equal(check.ok, false);
  assert.equal(calls, 1);

  // If cached improperly, second call wouldn't re-invoke lookupFn; since blocked, must re-check.
  const second = await validateWorkerEndpoint("https://rebind.example.com", {
    isProduction: false,
    allowLocalDev: false,
    lookupFn: async () => {
      calls += 1;
      return [{ address: "192.168.1.10", family: 4 }];
    },
  });
  assert.equal(second.ok, false);
  assert.equal(calls, 2);
});

test("secureOutboundRequest blocks 3xx redirects and oversized responses on live HTTP server", async () => {
  const prevEnv = process.env.NODE_ENV;
  const prevAllow = process.env.YMS_CLOUD_ALLOW_LOCAL_WORKERS;
  process.env.NODE_ENV = "development";
  process.env.YMS_CLOUD_ALLOW_LOCAL_WORKERS = "true";

  const server = http.createServer((req, res) => {
    if (req.url === "/redir") {
      res.writeHead(302, { Location: "http://169.254.169.254/latest/meta-data/" });
      res.end();
      return;
    }
    if (req.url === "/huge") {
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end("A".repeat(8192));
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    await assert.rejects(
      () =>
        secureOutboundRequest(`${baseUrl}/redir`, {
          validation: { allowLocalDev: true, isProduction: false },
        }),
      (err: unknown) =>
        err instanceof OutboundSecurityError && err.code === "REDIRECT_BLOCKED",
    );

    await assert.rejects(
      () =>
        secureOutboundRequest(`${baseUrl}/huge`, {
          maxBytes: 1024,
          validation: { allowLocalDev: true, isProduction: false },
        }),
      (err: unknown) =>
        err instanceof OutboundSecurityError && err.code === "RESPONSE_TOO_LARGE",
    );
  } finally {
    process.env.NODE_ENV = prevEnv;
    process.env.YMS_CLOUD_ALLOW_LOCAL_WORKERS = prevAllow;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("Multi-tenant provider isolation prevents cross-user listing, probing, deletion, and AI worker leakage", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "yms-cloud-prov-iso-"));
  const prevEnv = process.env.NODE_ENV;
  const prevAllow = process.env.YMS_CLOUD_ALLOW_LOCAL_WORKERS;
  process.env.NODE_ENV = "development";
  process.env.YMS_CLOUD_ALLOW_LOCAL_WORKERS = "true";

  // Seed legacy unclaimed provider record before instantiating orchestrator
  fs.writeFileSync(
    path.join(tmpDir, "providers.json"),
    JSON.stringify([
      {
        id: "prov_legacy",
        name: "Legacy Shared Worker",
        providerVendor: "Old Pool",
        tier: "self-hosted",
        endpointUrl: "https://legacy.example.com",
        cpuCores: 2,
        ramMb: 1024,
        gpu: false,
        storageMb: 512,
        status: "available",
        latencyMs: 10,
        quotaTotalUnits: 100,
        quotaUsedUnits: 0,
        expiresAt: null,
        capabilities: ["ai-inference"],
        lastProbedAt: null,
        builtIn: false,
      },
    ]),
    "utf8",
  );

  const workerServer = http.createServer((req, res) => {
    if (req.url === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "ok" }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise<void>((resolve) => workerServer.listen(0, "127.0.0.1", resolve));
  const addr = workerServer.address();
  assert.ok(addr && typeof addr === "object");

  try {
    const cloud = new CloudPlatformOrchestrator(tmpDir);

    // Legacy unclaimed record must be quarantined and hidden from all users
    assert.equal(
      cloud.providers.listForUser("user-a").some((p) => p.id === "prov_legacy"),
      false,
    );
    assert.equal(
      cloud.providers.listForUser("user-b").some((p) => p.id === "prov_legacy"),
      false,
    );
    const rawStored = JSON.parse(
      fs.readFileSync(path.join(tmpDir, "providers.json"), "utf8"),
    ) as { id: string; ownerUserId?: string | null }[];
    const legacyStored = rawStored.find((p) => p.id === "prov_legacy");
    assert.equal(legacyStored?.ownerUserId, LEGACY_UNCLAIMED_OWNER_ID);

    // User A registers a private AI worker
    const provA = await cloud.providers.register({
      ownerUserId: "user-a",
      name: "User A Secret Worker",
      providerVendor: "Self-Hosted",
      tier: "self-hosted",
      endpointUrl: `http://127.0.0.1:${addr.port}`,
      cpuCores: 2,
      ramMb: 2048,
      capabilities: ["ai-inference", "node-runtime"],
    });
    assert.equal(provA.ownerUserId, "user-a");
    assert.equal(provA.scope, "private");

    // User A probes it cleanly
    const probed = await cloud.providers.probe("user-a", provA.id);
    assert.equal(probed.status, "available");

    // User B cannot list, get, probe, delete, or route AI chat through User A's private worker
    assert.equal(
      cloud.providers.listForUser("user-b").some((p) => p.id === provA.id),
      false,
    );
    assert.equal(cloud.providers.list().some((p) => p.id === provA.id), false);
    assert.equal(cloud.providers.getForUser("user-b", provA.id), null);
    assert.equal(
      cloud.providers.findHealthyWorkerUrlForUser("user-a", "ai-inference"),
      `http://127.0.0.1:${addr.port}`,
    );
    assert.equal(
      cloud.providers.findHealthyWorkerUrlForUser("user-b", "ai-inference"),
      null,
    );

    await assert.rejects(
      () => cloud.providers.probe("user-b", provA.id),
      (err: unknown) =>
        err instanceof CloudAuthorizationError &&
        err.statusCode === 403 &&
        !err.message.includes("Secret Worker"),
    );

    assert.throws(
      () => cloud.providers.remove("user-b", provA.id),
      (err: unknown) =>
        err instanceof CloudAuthorizationError && err.statusCode === 403,
    );

    assert.throws(
      () => cloud.providers.remove("user-a", "builtin-browser-sandbox"),
      (err: unknown) =>
        err instanceof CloudAuthorizationError && err.statusCode === 403,
    );

    // Scheduler for User B AI project cannot select User A's private worker
    const aiProjB = await cloud.createProject({
      ownerUserId: "user-b",
      name: "User B AI Task",
      category: "ai",
      sourceType: "upload",
      files: [{ path: "pipeline.py", content: "print('hi')" }],
    });
    const schedB = cloud.scheduleProject("user-b", aiProjB.id);
    assert.equal(schedB.assignedProviderIds.includes(provA.id), false);
  } finally {
    process.env.NODE_ENV = prevEnv;
    process.env.YMS_CLOUD_ALLOW_LOCAL_WORKERS = prevAllow;
    await new Promise<void>((resolve) => workerServer.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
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
