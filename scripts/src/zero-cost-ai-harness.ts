/**
 * Zero-cost AI gate tests for YMS AI.
 * Verifies Gemini and free-local engines are unblocked when configured safely,
 * while billable OpenAI remains strictly blocked by default and cannot be
 * authorized by GEMINI_API_KEY or YMS_LOCAL_AI_BASE_URL.
 */

import { strict as assert } from "node:assert";
import test from "node:test";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { evaluateZeroCostAi } from "../../artifacts/api-server/src/lib/zero-cost-ai";

test("default env without key or worker reports AI_KEY_OR_WORKER_REQUIRED honestly", () => {
  const d = evaluateZeroCostAi({});
  assert.equal(d.allowed, false);
  assert.equal(d.status, 503);
  assert.equal(d.code, "AI_KEY_OR_WORKER_REQUIRED");
});

test("GEMINI_API_KEY unblocks gemini-4-hydrogen for chat only under zero-cost", () => {
  const d = evaluateZeroCostAi({ GEMINI_API_KEY: "test-key-value" });
  assert.equal(d.allowed, true);
  if (d.allowed) {
    assert.equal(d.provider, "gemini");
    assert.equal(d.model, "gemini-4-hydrogen");
  }
});

test("GEMINI_API_KEY alone CANNOT authorize paid-openai image/anime routes", () => {
  const d = evaluateZeroCostAi(
    { GEMINI_API_KEY: "test-key-value" },
    { targetKind: "paid-openai", model: "gpt-image-1" },
  );
  assert.equal(d.allowed, false);
  assert.equal(d.status, 503);
  assert.equal(d.code, "AI_UNAVAILABLE_ZERO_COST");
});

test("YMS_LOCAL_AI_BASE_URL alone CANNOT authorize paid-openai routes", () => {
  const d = evaluateZeroCostAi(
    {
      YMS_AI_PROVIDER: "free-local",
      YMS_LOCAL_AI_BASE_URL: "http://127.0.0.1:11434",
    },
    { targetKind: "paid-openai", model: "gpt-4o" },
  );
  assert.equal(d.allowed, false);
  assert.equal(d.status, 503);
  assert.equal(d.code, "AI_UNAVAILABLE_ZERO_COST");
});

test("explicit YMS_ALLOW_PAID_AI=true with credentials authorizes paid-openai only", () => {
  const d = evaluateZeroCostAi(
    {
      YMS_ALLOW_PAID_AI: "true",
      AI_INTEGRATIONS_OPENAI_API_KEY: "sk-test-value",
      AI_INTEGRATIONS_OPENAI_BASE_URL: "https://api.openai.com/v1",
    },
    { targetKind: "paid-openai", model: "gpt-image-1" },
  );
  assert.equal(d.allowed, true);
  if (d.allowed) {
    assert.equal(d.provider, "openai");
    assert.equal(d.model, "gpt-image-1");
  }
});

test("YMS_AI_PROVIDER=openai is still blocked under zero-cost policy by default", () => {
  const d = evaluateZeroCostAi({ YMS_AI_PROVIDER: "openai" });
  assert.equal(d.allowed, false);
  assert.equal(d.code, "AI_UNAVAILABLE_ZERO_COST");
});

test("free-local without base URL is blocked cleanly", () => {
  const d = evaluateZeroCostAi({ YMS_AI_PROVIDER: "free-local" });
  assert.equal(d.allowed, false);
});

test("free-local with dev loopback base URL is unblocked in dev, rejected in production", () => {
  const devDecision = evaluateZeroCostAi({
    NODE_ENV: "development",
    YMS_AI_PROVIDER: "free-local",
    YMS_LOCAL_AI_BASE_URL: "http://127.0.0.1:11434",
  });
  assert.equal(devDecision.allowed, true);
  if (devDecision.allowed) {
    assert.equal(devDecision.provider, "free-local");
    assert.equal(devDecision.baseUrl, "http://127.0.0.1:11434");
  }

  const prodDecision = evaluateZeroCostAi({
    NODE_ENV: "production",
    YMS_AI_PROVIDER: "free-local",
    YMS_LOCAL_AI_BASE_URL: "http://127.0.0.1:11434",
  });
  assert.equal(prodDecision.allowed, false);
  assert.equal(prodDecision.code, "AI_UNAVAILABLE_ZERO_COST");
});

test("external plaintext HTTP or metadata IPs are blocked for local/cloud AI URLs", () => {
  const extHttp = evaluateZeroCostAi({
    NODE_ENV: "development",
    YMS_AI_PROVIDER: "free-local",
    YMS_LOCAL_AI_BASE_URL: "http://worker.example.com:11434",
  });
  assert.equal(extHttp.allowed, false);
  assert.equal(extHttp.code, "AI_UNAVAILABLE_ZERO_COST");

  const metadataUrl = evaluateZeroCostAi({
    NODE_ENV: "development",
    YMS_AI_PROVIDER: "free-local",
    YMS_LOCAL_AI_BASE_URL: "http://169.254.169.254/latest",
  });
  assert.equal(metadataUrl.allowed, false);
  assert.equal(metadataUrl.code, "AI_UNAVAILABLE_ZERO_COST");
});

test("healthy HTTPS cloud-worker endpoint unblocks auto mode", () => {
  const d = evaluateZeroCostAi({}, { cloudWorkerUrl: "https://worker.example.com" });
  assert.equal(d.allowed, true);
  if (d.allowed) {
    assert.equal(d.provider, "cloud-worker");
  }
});

test("production sources gate AI routes before provider calls", async () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const openaiDir = path.resolve(here, "../../artifacts/api-server/src/routes/openai");
  const libDir = path.resolve(here, "../../artifacts/api-server/src/lib");

  const guardSrc = await readFile(path.join(libDir, "zero-cost-ai.ts"), "utf8");
  assert.match(guardSrc, /evaluateZeroCostAi/);
  assert.match(guardSrc, /AI_UNAVAILABLE_ZERO_COST/);
  assert.match(guardSrc, /gemini-4-hydrogen/);
  assert.match(guardSrc, /paid-openai/);

  for (const file of ["generate-image.ts", "anime.ts", "conversations.ts"]) {
    const src = await readFile(path.join(openaiDir, file), "utf8");
    assert.match(src, /ensureZeroCostAiAllowed/, `${file} must call zero-cost guard`);
  }
});
