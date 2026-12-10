/**
 * Zero-cost AI gate tests for YMS AI.
 * Verifies Gemini and free-local engines are unblocked when configured,
 * while billable OpenAI remains blocked by default unless explicitly opted in.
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

test("GEMINI_API_KEY unblocks gemini-4-hydrogen automatically under zero-cost", () => {
  const d = evaluateZeroCostAi({ GEMINI_API_KEY: "test-key-value" });
  assert.equal(d.allowed, true);
  if (d.allowed) {
    assert.equal(d.provider, "gemini");
    assert.equal(d.model, "gemini-4-hydrogen");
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

test("free-local with base URL is unblocked and active", () => {
  const d = evaluateZeroCostAi({
    YMS_AI_PROVIDER: "free-local",
    YMS_LOCAL_AI_BASE_URL: "http://127.0.0.1:11434",
  });
  assert.equal(d.allowed, true);
  if (d.allowed) {
    assert.equal(d.provider, "free-local");
    assert.equal(d.baseUrl, "http://127.0.0.1:11434");
  }
});

test("healthy cloud-worker endpoint unblocks auto mode", () => {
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

  for (const file of ["generate-image.ts", "anime.ts", "conversations.ts"]) {
    const src = await readFile(path.join(openaiDir, file), "utf8");
    assert.match(src, /ensureZeroCostAiAllowed/, `${file} must call zero-cost guard`);
  }
});
