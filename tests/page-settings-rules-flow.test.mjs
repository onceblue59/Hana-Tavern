// page-settings-rules-flow.test.mjs
// POST /page settings and rules persistence flow: save-settings → save-user-profile → add-dialogue-rule → add-regex-rule → v2-state
// No mock fetch needed — all actions are local file operations.

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Hono } from "hono";

import registerPageRoutes from "../routes/page-routes.js";
import { ensureStore, resetPaths, readSettings } from "../lib/store.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pluginDir = path.resolve(__dirname, "..");

// ── Helpers ──

async function createCtx() {
  resetPaths();
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "hana-tavern-settings-flow-"));
  return { dataDir, pluginDir, log: { info() {}, warn() {}, error() {} } };
}

function createApp(ctx) {
  const app = new Hono();
  registerPageRoutes(app, ctx);
  return app;
}

function formData(entries) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) {
    fd.set(k, String(v));
  }
  return fd;
}

async function postAction(ctx, app, entries) {
  const fd = formData(entries);
  return await app.request("http://localhost/page", { method: "POST", body: fd });
}

// ── Tests ──

let ctx, app;

{
  ctx = await createCtx();
  await ensureStore(ctx);
  app = createApp(ctx);

  // Verify initial settings have default structure
  const initial = await readSettings(ctx);
  assert.ok(initial.dialogueRules === undefined || Array.isArray(initial.dialogueRules), "dialogueRules field exists");
  assert.ok(initial.regexRules === undefined || Array.isArray(initial.regexRules), "regexRules field exists");

  console.log("  Setup: ok");
}

// ── Test 1: save-settings ──

{
  const res = await postAction(ctx, app, {
    action: "save-settings",
    ajax: "1",
    baseUrl: "https://test-save.local/v1/",
    apiKey: "sk-test-save",
    model: "test-save-model",
    temperature: "0.5",
    topP: "0.95",
    maxTokens: "2048",
    streamEnabled: "1",
    systemLanguage: "en"
  });
  assert.equal(res.status, 200, "save-settings status 200");
  const json = await res.json();
  assert.equal(json.ok, true, "save-settings ok");

  console.log("  POST /page save-settings: ok");
}

// ── Test 2: save-user-profile ──

{
  const res = await postAction(ctx, app, {
    action: "save-user-profile",
    ajax: "1",
    userName: "测试用户",
    userPersona: "一个测试环境中的虚拟用户。"
  });
  assert.equal(res.status, 200, "save-user-profile status 200");
  const json = await res.json();
  assert.equal(json.ok, true, "save-user-profile ok");

  console.log("  POST /page save-user-profile: ok");
}

// ── Test 3: add-dialogue-rule ──

{
  const res = await postAction(ctx, app, {
    action: "add-dialogue-rule",
    ruleName: "不替用户做主",
    ruleContent: "严禁替用户做决定。"
  });
  assert.equal(res.status, 200, "add-dialogue-rule status 200");
  const json = await res.json();
  assert.equal(json.ok, true, "add-dialogue-rule ok");

  console.log("  POST /page add-dialogue-rule: ok");
}

// ── Test 4: add-regex-rule ──

{
  const res = await postAction(ctx, app, {
    action: "add-regex-rule",
    regexName: "截断句尾",
    regexSearch: "\\.$",
    regexReplace: "。",
    regexScope: "ai",
    regexPriority: "5"
  });
  assert.equal(res.status, 200, "add-regex-rule status 200");
  const json = await res.json();
  assert.equal(json.ok, true, "add-regex-rule ok");

  console.log("  POST /page add-regex-rule: ok");
}

// ── Test 5: add second regex rule ──

{
  const res = await postAction(ctx, app, {
    action: "add-regex-rule",
    regexName: "清除敏感词",
    regexSearch: "badword",
    regexReplace: "***",
    regexScope: "user",
    regexPriority: "10"
  });
  assert.equal(res.status, 200, "add-regex-rule #2 status 200");
  const json = await res.json();
  assert.equal(json.ok, true, "add-regex-rule #2 ok");

  console.log("  POST /page add-regex-rule #2: ok");
}

// ── Test 6: v2-state reads back all settings ──

{
  const res = await postAction(ctx, app, { action: "v2-state", ajax: "1" });
  assert.equal(res.status, 200, "v2-state status 200");
  const json = await res.json();
  assert.equal(json.ok, true, "v2-state ok");

  const data = json.data;

  // app metadata
  assert.equal(data.app.architecture, "v2-app-shell", "architecture is v2-app-shell");

  // settings: model config
  const s = data.settings;
  assert.equal(s.baseUrl, "https://test-save.local/v1/", "baseUrl persisted");
  assert.equal(s.apiKey, "sk-test-save", "apiKey persisted");
  assert.equal(s.model, "test-save-model", "model persisted");
  assert.equal(Number(s.temperature), 0.5, "temperature persisted");
  assert.equal(s.maxTokens, 2048, "maxTokens persisted");
  assert.equal(s.streamEnabled, true, "streamEnabled persisted");
  assert.equal(s.systemLanguage, "en", "systemLanguage persisted");

  // settings: user profile
  assert.equal(s.userName, "测试用户", "userName persisted");
  assert.ok(s.userPersona?.includes("虚拟用户"), "userPersona persisted");

  // settings: dialogue rules
  assert.ok(Array.isArray(s.dialogueRules), "dialogueRules is array");
  const dr = s.dialogueRules.find((r) => r.name === "不替用户做主");
  assert.ok(dr, "dialogue rule '不替用户做主' found");
  assert.equal(dr.content, "严禁替用户做决定。", "dialogue rule content matches");
  assert.equal(dr.enabled, true, "dialogue rule is enabled");

  // settings: regex rules
  assert.ok(Array.isArray(s.regexRules), "regexRules is array");
  const rr1 = s.regexRules.find((r) => r.name === "截断句尾");
  assert.ok(rr1, "regex rule '截断句尾' found");
  assert.equal(rr1.search, "\\.$", "regex rule search matches");
  assert.equal(rr1.replace, "。", "regex rule replace matches");
  assert.equal(rr1.scope, "ai", "regex rule scope matches");
  assert.equal(Number(rr1.priority), 5, "regex rule priority matches");
  assert.equal(rr1.enabled, true, "regex rule is enabled");

  const rr2 = s.regexRules.find((r) => r.name === "清除敏感词");
  assert.ok(rr2, "regex rule '清除敏感词' found");
  assert.equal(rr2.search, "badword", "regex rule #2 search matches");
  assert.equal(rr2.scope, "user", "regex rule #2 scope matches");
  assert.equal(Number(rr2.priority), 10, "regex rule #2 priority matches");

  console.log("  POST /page v2-state settings readback: ok");
}

// ── Test 7: invalid regex rejected, not persisted ──

{
  const res = await postAction(ctx, app, {
    action: "add-regex-rule",
    regexName: "坏正则",
    regexSearch: "(",
    regexScope: "ai",
    regexPriority: "1"
  });
  assert.equal(res.status, 400, "invalid regex returns 400");
  const json = await res.json();
  assert.equal(json.ok, false, "invalid regex returns ok:false");
  assert.ok(json.error, "invalid regex returns error message");

  // v2-state must not contain the bad rule
  const res2 = await postAction(ctx, app, { action: "v2-state", ajax: "1" });
  const check = await res2.json();
  const badRule = check.data.settings.regexRules?.find((r) => r.name === "坏正则");
  assert.ok(!badRule, "bad regex rule was NOT persisted");

  console.log("  Invalid regex rejected and not persisted: ok");
}

console.log("page-settings-rules-flow tests ok");
