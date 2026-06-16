// API route tests �?settings endpoints
// Covers: POST /api/test-model, POST /api/refresh-models

import assert from "node:assert/strict";
import { createTestApp, withMockFetch } from "./helpers.mjs";
import { writeSettings } from "../../lib/store.js";

const { app, ctx } = await createTestApp();

// ── POST /api/test-model : model connection test ──

{
  let requestedUrl = "";
  await withMockFetch(async (url) => {
    requestedUrl = String(url);
    return new Response(JSON.stringify({ data: [] }), { status: 200 });
  }, async () => {
    const res = await app.request("/api/test-model", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ baseUrl: "https://models.example/v1", apiKey: "test-key" }).toString()
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(body.ok);
    assert.ok(requestedUrl.endsWith("/models"));

    console.log("  POST /api/test-model: ok");
  });
}

// ── POST /api/refresh-models : returns model list ──

{
  await withMockFetch(async () => new Response(JSON.stringify({
    data: [
      { id: "model-a" },
      { id: "model-b", name: "Model B" }
    ]
  }), { status: 200, headers: { "content-type": "application/json" } }), async () => {
    const res = await app.request("/api/refresh-models", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ baseUrl: "https://models.example/v1", apiKey: "test-key" }).toString()
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(body.ok);
    assert.equal(body.data.models.length, 2);
    assert.equal(body.data.models[0].id, "model-a");
    assert.equal(body.data.models[1].name, "Model B");

    console.log("  POST /api/refresh-models: ok");
  });
}

// ── POST /api/test-model : empty body �?400 ──

{
  // Reset store baseUrl to empty so the empty-body test is deterministic
  await writeSettings({ baseUrl: "" }, ctx);

  const res = await app.request("/api/test-model", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({}).toString()
  });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.ok(!body.ok);
  assert.ok(typeof body.error === "string");

  console.log("  POST /api/test-model (empty body �?400): ok");
}

// ── POST /api/test-model : upstream non-2xx �?502 ──

{
  await withMockFetch(async () => new Response("Unauthorized", { status: 401, statusText: "Unauthorized" }), async () => {
    const res = await app.request("/api/test-model", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ baseUrl: "https://models.example/v1", apiKey: "test-key" }).toString()
    });
    assert.equal(res.status, 502);
    const body = await res.json();
    assert.ok(!body.ok);
    assert.ok(typeof body.error === "string");

    console.log("  POST /api/test-model (fetch 401 �?502): ok");
  });
}

// ── POST /api/refresh-models : empty body �?400 ──

{
  // Reset store baseUrl to empty so the empty-body test is deterministic
  await writeSettings({ baseUrl: "" }, ctx);

  const res = await app.request("/api/refresh-models", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({}).toString()
  });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.ok(!body.ok);
  assert.ok(typeof body.error === "string");

  console.log("  POST /api/refresh-models (empty body �?400): ok");
}

// ── POST /api/refresh-models : upstream non-2xx �?502 ──

{
  await withMockFetch(async () => new Response("Forbidden", { status: 403, statusText: "Forbidden" }), async () => {
    const res = await app.request("/api/refresh-models", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ baseUrl: "https://models.example/v1", apiKey: "test-key" }).toString()
    });
    assert.equal(res.status, 502);
    const body = await res.json();
    assert.ok(!body.ok);
    assert.ok(typeof body.error === "string");

    console.log("  POST /api/refresh-models (fetch 403 �?502): ok");
  });
}

console.log("api-settings tests ok");
