/**
 * Phase 3A Security Regression Tests
 * Executes real Express HTTP requests against createApp() over ephemeral loopback ports.
 * Does NOT call external paid APIs or expose secrets.
 */

import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import type { Express, Request } from "express";
import { createApp } from "../../artifacts/api-server/src/app";
import {
  isDevGuestModeEnabled,
  resolveAuthUserId,
} from "../../artifacts/api-server/src/routes/openai/require-user";

const tempCloudDir = fs.mkdtempSync(path.join(os.tmpdir(), "yms-sec-reg-"));
process.env.YMS_CLOUD_DATA_DIR = tempCloudDir;
after(() => {
  fs.rmSync(tempCloudDir, { recursive: true, force: true });
});

async function withExpressServer(
  envOverrides: Record<string, string | undefined>,
  fn: (baseUrl: string) => Promise<void>,
) {
  const saved: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(envOverrides)) {
    saved[k] = process.env[k];
    if (v === undefined) {
      delete process.env[k];
    } else {
      process.env[k] = v;
    }
  }

  let app: Express;
  try {
    app = createApp();
  } catch (err) {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    throw err;
  }

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

test("Auth fails closed (401) across protected routes when Clerk is unconfigured, even with YMS_DEV_GUEST_AUTH=true in production", async () => {
  await withExpressServer(
    {
      NODE_ENV: "production",
      CLERK_PUBLISHABLE_KEY: undefined,
      CLERK_SECRET_KEY: undefined,
      YMS_DEV_GUEST_AUTH: "true",
    },
    async (baseUrl) => {
      // Loopback liveness probe remains reachable in production
      const health = await fetch(`${baseUrl}/api/healthz`);
      assert.equal(health.status, 200);

      // Plain HTTP /api/* without HTTPS proxy proto is rejected in production
      const plainCloud = await fetch(`${baseUrl}/api/cloud/overview`);
      assert.equal(plainCloud.status, 403);
      const plainBody = (await plainCloud.json()) as { code?: string };
      assert.equal(plainBody.code, "HTTPS_REQUIRED");

      // With confirmed proxy HTTPS header, auth still fails closed (401), never guest-local
      for (const [method, urlPath] of [
        ["GET", "/api/cloud/overview"],
        ["GET", "/api/cloud/providers"],
        ["GET", "/api/openai/conversations"],
        ["POST", "/api/openai/generate-image"],
        ["POST", "/api/openai/anime"],
      ] as const) {
        const res = await fetch(`${baseUrl}${urlPath}`, {
          method,
          headers: {
            "X-Forwarded-Proto": "https",
            "Content-Type": "application/json",
          },
          body: method === "POST" ? JSON.stringify({ prompt: "x" }) : undefined,
        });
        assert.equal(res.status, 401, `Expected 401 for ${method} ${urlPath} in production`);
      }
    },
  );
});

test("Auth fails closed (401) in development unless YMS_DEV_GUEST_AUTH=true is explicitly enabled", async () => {
  await withExpressServer(
    {
      NODE_ENV: "development",
      CLERK_PUBLISHABLE_KEY: undefined,
      CLERK_SECRET_KEY: undefined,
      YMS_DEV_GUEST_AUTH: undefined,
    },
    async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/cloud/overview`);
      assert.equal(res.status, 401);
      const body = (await res.json()) as { error?: string; code?: string };
      assert.equal(body.error, "Unauthorized");
      assert.equal(body.code, "AUTH_NOT_CONFIGURED");
    },
  );

  // Also test resolveAuthUserId directly against body/query spoofing
  const fakeReq = {
    body: { userId: "admin-spoof" },
    query: { userId: "admin-spoof" },
  } as unknown as Request;
  assert.equal(
    isDevGuestModeEnabled({ NODE_ENV: "production", YMS_DEV_GUEST_AUTH: "true" }),
    false,
  );
  assert.equal(
    resolveAuthUserId(fakeReq, { NODE_ENV: "development" }).userId,
    null,
  );
});

test("HSTS, CORS origin rejection, and security headers behave strictly", async () => {
  await withExpressServer(
    {
      NODE_ENV: "production",
      YMS_HTTPS_CONFIRMED: "false",
      CLERK_PUBLISHABLE_KEY: undefined,
      CLERK_SECRET_KEY: undefined,
    },
    async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/healthz`, {
        headers: {
          "X-Forwarded-Proto": "https",
          Origin: "https://evil-attacker.example",
        },
      });
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("x-powered-by"), null);
      assert.equal(res.headers.get("x-content-type-options"), "nosniff");
      assert.equal(res.headers.get("x-frame-options"), "DENY");
      assert.equal(res.headers.get("access-control-allow-origin"), null);
      assert.equal(res.headers.get("strict-transport-security"), null);
    },
  );

  await withExpressServer(
    {
      NODE_ENV: "production",
      YMS_HTTPS_CONFIRMED: "true",
      ALLOWED_ORIGINS: "https://trusted.yms.example",
      CLERK_PUBLISHABLE_KEY: undefined,
      CLERK_SECRET_KEY: undefined,
    },
    async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/healthz`, {
        headers: {
          "X-Forwarded-Proto": "https",
          Origin: "https://trusted.yms.example",
        },
      });
      assert.equal(res.status, 200);
      assert.match(res.headers.get("strict-transport-security") ?? "", /max-age=31536000/);
      assert.equal(
        res.headers.get("access-control-allow-origin"),
        "https://trusted.yms.example",
      );
    },
  );
});

test("Explicit dev guest mode allows local /api/cloud/overview, yet GEMINI_API_KEY still blocks paid OpenAI routes over HTTP", async () => {
  await withExpressServer(
    {
      NODE_ENV: "development",
      CLERK_PUBLISHABLE_KEY: undefined,
      CLERK_SECRET_KEY: undefined,
      YMS_DEV_GUEST_AUTH: "true",
      GEMINI_API_KEY: "dummy-gemini-key-for-negative-test",
      YMS_ALLOW_PAID_AI: "false",
    },
    async (baseUrl) => {
      const cloudRes = await fetch(`${baseUrl}/api/cloud/overview`);
      assert.equal(cloudRes.status, 200);

      const imgRes = await fetch(`${baseUrl}/api/openai/generate-image`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: "test" }),
      });
      assert.equal(imgRes.status, 503);
      const imgBody = (await imgRes.json()) as { code?: string };
      assert.equal(imgBody.code, "AI_UNAVAILABLE_ZERO_COST");

      const animeRes = await fetch(`${baseUrl}/api/openai/anime`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64: "AAAA" }),
      });
      assert.equal(animeRes.status, 503);
      const animeBody = (await animeRes.json()) as { code?: string };
      assert.equal(animeBody.code, "AI_UNAVAILABLE_ZERO_COST");
    },
  );
});
