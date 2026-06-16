// room-inspector.test.mjs �?Room inspector SSR rendering
import assert from "node:assert/strict";
import { Hono } from "hono";
import { createTestCtx } from "./helpers.mjs";
import { ensureStore, writeState } from "../../lib/store.js";
import { createCharacter } from "../../lib/characters.js";
import { createRoom } from "../../lib/rooms.js";
import registerPageRoutes from "../../routes/page-routes.js";

async function readResponseText(res) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
  }
  text += decoder.decode();
  return text;
}

function extractInspectorHtml(html) {
  // Target the right-inspector's data-dock-content="room"
  const match = html.match(/class="right-inspector[\s\S]*?data-dock-content="room">([\s\S]*?)<\/div>\s*<\/aside>/);
  return match ? match[1] : "";
}

// ── 1. Empty state when no room selected ──

async function testInspectorEmptyState() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  const inspectorHtml = extractInspectorHtml(html);

  assert.ok(inspectorHtml.includes("选择一个房�?), "empty state shown when no room selected");
  console.log("  1. inspector empty state: ok");
}

// ── 2. Selected room shows room name ──

async function testInspectorShowsRoomName() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "中控测试", memberIds: [charA.id, charB.id] }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  const inspectorHtml = extractInspectorHtml(html);

  assert.ok(inspectorHtml.includes("中控测试"), "room name shown in inspector");
  console.log("  2. inspector shows room name: ok");
}

// ── 3. Shows member count ──

async function testInspectorShowsMemberCount() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const charC = await createCharacter({ name: "查理", prompt: "" }, ctx);
  const room = await createRoom({ name: "三人�?, memberIds: [charA.id, charB.id, charC.id] }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  const inspectorHtml = extractInspectorHtml(html);

  assert.ok(inspectorHtml.includes("3 �?), "member count shown");
  console.log("  3. inspector shows member count: ok");
}

// ── 4. Shows mode buttons ──

async function testInspectorShowsModeButtons() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "模式切换", memberIds: [charA.id, charB.id] }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  const inspectorHtml = extractInspectorHtml(html);

  assert.ok(inspectorHtml.includes("data-room-mode=\"free\""), "free mode button");
  assert.ok(inspectorHtml.includes("data-room-mode=\"round_robin\""), "round_robin mode button");
  assert.ok(inspectorHtml.includes("data-room-mode=\"called\""), "called mode button");
  console.log("  4. inspector shows mode buttons: ok");
}

// ── 5. Current mode has active class ──

async function testInspectorCurrentModeActive() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "模式测试", memberIds: [charA.id, charB.id], mode: "called" }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  const inspectorHtml = extractInspectorHtml(html);

  assert.ok(inspectorHtml.includes('data-room-mode="called"'), "called mode present");
  assert.ok(inspectorHtml.includes('mode-btn active'), "active mode has active class");
  console.log("  5. current mode has active class: ok");
}

// ── 6. Shows current speaker name ──

async function testInspectorShowsCurrentSpeaker() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "发言测试", memberIds: [charA.id, charB.id], currentSpeakerId: charA.id }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  const inspectorHtml = extractInspectorHtml(html);

  assert.ok(inspectorHtml.includes("爱丽�?), "current speaker name shown");
  assert.ok(inspectorHtml.includes("当前�?), "current speaker label shown");
  // The word "未指�? should only appear in the next speaker row, not the current
  var currentSection = inspectorHtml.slice(inspectorHtml.indexOf("当前�?), inspectorHtml.indexOf("下一位："));
  assert.ok(currentSection.includes("爱丽�?), "current speaker section has character name: " + currentSection);
  assert.ok(!currentSection.includes("未指�?), "current speaker section not '未指�?: " + currentSection);
  console.log("  6. inspector shows current speaker: ok");
}

// ── 7. Shows next speaker name ──

async function testInspectorShowsNextSpeaker() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "下一位测�?, memberIds: [charA.id, charB.id], nextSpeakerId: charB.id }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  const inspectorHtml = extractInspectorHtml(html);

  assert.ok(inspectorHtml.includes("鲍勃"), "next speaker name shown");
  console.log("  7. inspector shows next speaker: ok");
}

// ── 8. Shows all members ──

async function testInspectorShowsAllMembers() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const charC = await createCharacter({ name: "查理", prompt: "" }, ctx);
  const room = await createRoom({ name: "全成�?, memberIds: [charA.id, charB.id, charC.id] }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  const inspectorHtml = extractInspectorHtml(html);

  assert.ok(inspectorHtml.includes("爱丽�?) && inspectorHtml.includes("鲍勃") && inspectorHtml.includes("查理"), "all members shown");
  // Count data-member-id (one per member entry)
  var memberCount = (inspectorHtml.match(/data-member-id=/g) || []).length;
  assert.equal(memberCount, 3, "3 member entries, got " + memberCount);
  console.log("  8. inspector shows all members: ok");
}

// ── 9. Current speaker has badge ──

async function testInspectorCurrentHasBadge() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "标记测试", memberIds: [charA.id, charB.id], currentSpeakerId: charA.id }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  const inspectorHtml = extractInspectorHtml(html);

  assert.ok(inspectorHtml.includes("badge-current"), "current speaker has badge");
  assert.ok(inspectorHtml.includes("当前"), "badge text shows '当前'");
  console.log("  9. current speaker has badge: ok");
}

// ── 10. Next speaker has badge ──

async function testInspectorNextHasBadge() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "标记测试", memberIds: [charA.id, charB.id], nextSpeakerId: charB.id }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  const inspectorHtml = extractInspectorHtml(html);

  assert.ok(inspectorHtml.includes("badge-next"), "next speaker has badge");
  assert.ok(inspectorHtml.includes("下一�?), "badge text shows '下一�?");
  console.log("  10. next speaker has badge: ok");
}

// ── 11. Force speak button present for non-empty rooms ──

async function testInspectorForceSpeakButtonPresent() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "发言测试", memberIds: [charA.id, charB.id] }, ctx);
  // Add a message to make it non-empty
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  const inspectorHtml = extractInspectorHtml(html);

  assert.ok(inspectorHtml.includes("data-force-speak"), "force speak data attr present");
  assert.ok(inspectorHtml.includes("发言"), "button text present");
  console.log("  11. force speak button present: ok");
}

// ── 12. Empty room has force speak disabled ──

async function testInspectorForceSpeakDisabledWhenEmpty() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "空房�?, memberIds: [charA.id, charB.id] }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  const inspectorHtml = extractInspectorHtml(html);

  // Empty room: force speak buttons should be disabled
  const disabledCount = (inspectorHtml.match(/force-speak-btn.*disabled/g) || []).length;
  assert.ok(disabledCount > 0, "force speak buttons are disabled in empty room");
  console.log("  12. force speak disabled in empty room: ok");
}

// ── 13. Selected room inspector has data-delete-room ──

async function testSelectedRoomHasDeleteButton() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "删除测试", memberIds: [charA.id, charB.id] }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  const inspectorHtml = extractInspectorHtml(html);

  assert.ok(inspectorHtml.includes('data-delete-room="' + room.id + '"'), "inspector has delete button for selected room");
  assert.ok(inspectorHtml.includes("room-delete-inspector-btn"), "inspector delete button has inspector class");
  console.log("  13. selected room has delete button: ok");
}

// ── 14. Empty inspector does not have data-delete-room ──

async function testEmptyInspectorNoDeleteButton() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  // Don't select any room �?inspector should show empty state

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  const inspectorHtml = extractInspectorHtml(html);

  // Empty state should not have room member panel at all
  assert.ok(inspectorHtml.includes("选择一个房�?), "empty state shown");
  assert.ok(!inspectorHtml.includes("data-delete-room"), "empty inspector has no delete button");
  assert.ok(!inspectorHtml.includes("room-delete-btn"), "empty inspector has no delete button class");
  console.log("  14. empty inspector has no delete button: ok");
}

// ── Run tests ──

const tests = [
  testInspectorEmptyState,
  testInspectorShowsRoomName,
  testInspectorShowsMemberCount,
  testInspectorShowsModeButtons,
  testInspectorCurrentModeActive,
  testInspectorShowsCurrentSpeaker,
  testInspectorShowsNextSpeaker,
  testInspectorShowsAllMembers,
  testInspectorCurrentHasBadge,
  testInspectorNextHasBadge,
  testInspectorForceSpeakButtonPresent,
  testInspectorForceSpeakDisabledWhenEmpty,
  testSelectedRoomHasDeleteButton,
  testEmptyInspectorNoDeleteButton
];

async function runTests() {
  let passed = 0;
  let failed = 0;
  for (const test of tests) {
    try {
      await test();
      passed++;
    } catch (e) {
      console.log(`  ${test.name}: FAIL �?${e.message || e}`);
      failed++;
    }
  }
  console.log(`\nroom-inspector tests: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

runTests();
