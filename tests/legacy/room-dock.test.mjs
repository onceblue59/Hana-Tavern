// room-dock.test.mjs �?Room dock SSR rendering + click behavior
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

function extractHtml(html, selector) {
  // Simple HTML parser using regex to extract inner content
  const regex = new RegExp(`${selector.replace(/\[([^\]]+)\]/g, '\\[$1\\]')}\\s*>([\\s\\S]*?)(?=<\\/${selector.split(/[\\[. ]/)[0]}|$)`, 'i');
  const match = html.match(regex);
  return match ? match[1].trim() : "";
}

// ── Setup helpers ──

async function setup(ctx) {
  ctx.pluginDir = process.cwd();
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const charC = await createCharacter({ name: "查理", prompt: "" }, ctx);
  return { charA, charB, charC };
}

// ── 1. SSR renders rooms in [data-dock-content="room"] ──

async function testRoomDockRendersRooms() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { charA, charB } = await setup(ctx);

  const room = await createRoom({ name: "测试房间", memberIds: [charA.id, charB.id] }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  ctx.pluginDir = process.cwd();
  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);

  // data-dock-content="room" should contain room items
  assert.ok(html.includes('data-room-item="' + room.id + '"'), "room item rendered in dock");
  assert.ok(html.includes("测试房间"), "room name in dock");
  console.log("  1. room dock renders rooms: ok");
}

// ── 2. Room item displays name ──

async function testRoomItemShowsName() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { charA, charB } = await setup(ctx);

  const room = await createRoom({ name: "专属房间�?, memberIds: [charA.id, charB.id] }, ctx);

  ctx.pluginDir = process.cwd();
  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);

  assert.ok(html.includes("专属房间�?), "room name visible in dock");
  assert.ok(!html.includes("暂无房间"), "no empty-state when rooms exist");
  console.log("  2. room item shows name: ok");
}

// ── 3. Room item displays member count ──

async function testRoomItemShowsMemberCount() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { charA, charB, charC } = await setup(ctx);

  const room = await createRoom({ name: "三人�?, memberIds: [charA.id, charB.id, charC.id] }, ctx);

  ctx.pluginDir = process.cwd();
  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);

  assert.ok(html.includes("3 �?), "member count shown");
  console.log("  3. room item shows member count: ok");
}

// ── 4. Room item displays correct mode label ──

async function testRoomItemShowsModeLabel() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { charA, charB } = await setup(ctx);

  const room = await createRoom({ name: "模式测试", memberIds: [charA.id, charB.id], mode: "called" }, ctx);

  ctx.pluginDir = process.cwd();
  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);

  assert.ok(html.includes("点名"), "mode label shown (called �?点名)");
  assert.ok(!html.includes("自由"), "default label not shown for called mode");

  // Also test free mode
  const roomFree = await createRoom({ name: "自由模式", memberIds: [charA.id, charB.id], mode: "free" }, ctx);
  const res2 = await app.request("/page?dock=room", { method: "GET" });
  const html2 = await readResponseText(res2);
  assert.ok(html2.includes("自由"), "free mode label shown");

  console.log("  4. room item shows correct mode label: ok");
}

// ── 5. Active room gets active class ──

async function testActiveRoomHighlighted() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { charA, charB } = await setup(ctx);

  const room1 = await createRoom({ name: "房间1", memberIds: [charA.id, charB.id] }, ctx);
  const room2 = await createRoom({ name: "房间2", memberIds: [charA.id, charB.id] }, ctx);

  // Select room1
  await writeState({ currentSession: { type: "room", id: room1.id }, activeRoomId: room1.id }, ctx);

  ctx.pluginDir = process.cwd();
  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);

  // room1 should be active
  assert.ok(html.includes('data-room-item="' + room1.id + '" data-active="1"'), "room1 is active");
  assert.ok(html.includes('data-room-item="' + room2.id + '" data-active="0"'), "room2 is not active");

  // Select room2
  await writeState({ currentSession: { type: "room", id: room2.id }, activeRoomId: room2.id }, ctx);
  const res2 = await app.request("/page?dock=room", { method: "GET" });
  const html2 = await readResponseText(res2);

  assert.ok(html2.includes('data-room-item="' + room2.id + '" data-active="1"'), "room2 now active");
  assert.ok(html2.includes('data-room-item="' + room1.id + '" data-active="0"'), "room1 now inactive");
  console.log("  5. active room highlighted: ok");
}

// ── 6. Empty state when no rooms ──

async function testEmptyState() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  await setup(ctx);

  ctx.pluginDir = process.cwd();
  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);

  assert.ok(html.includes("暂无房间"), "empty state shown when no rooms");
  console.log("  6. empty state shown: ok");
}

// ── 7. Client bundle uses routeUrl not bare /page ──

async function testClientBundleUsesRouteUrl() {
  const { readFileSync } = await import("node:fs");
  const { join } = await import("node:path");

  // Check tavern-api.js for bare '/page' usage inside fetch/routeUrl
  const source = readFileSync(join(process.cwd(), "assets", "tavern-api.js"), "utf8");

  // Allowed: routeUrl("/page") or routeUrl('/page')
  // Not allowed: fetch("/page") or fetch('/page') without routeUrl
  const barePageRefs = source.match(/fetch\s*\(\s*["']\/page["']\s*[^)]*\)/g);
  // Each bare fetch("/page") should use routeUrl("/page")
  // Actually, let's check that every fetch("/page") uses routeUrl
  const bareFetches = source.match(/fetch\s*\(\s*["']\/page["']/g);
  const routeUrlFetches = source.match(/routeUrl\s*\(\s*["']\/page["']/g);

  // There should be no fetch calls with bare "/page" string
  // (routeUrl renders to a full path, not a literal "/page")
  if (bareFetches) {
    // Verify each instance is preceded by routeUrl
    const lines = source.split("\n");
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes('fetch("') && lines[i].includes('/page"')) {
        // Must have routeUrl in the same statement
        assert.ok(lines[i].includes("routeUrl"), "fetch('/page') must use routeUrl: line " + (i + 1));
      }
    }
  }

  console.log("  7. client bundle uses routeUrl: ok");
}

// ── 8. Room item click submits POST /page via selectRoom ──

async function testSelectRoomGoesThroughPageAction() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { charA, charB } = await setup(ctx);

  const room = await createRoom({ name: "选择测试", memberIds: [charA.id, charB.id] }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);

  // Simulate the POST /page that the frontend would send
  const body = new FormData();
  body.append("action", "select-room");
  body.append("roomId", room.id);
  body.append("ajax", "1");

  const res = await app.request("/page", { method: "POST", body });
  assert.equal(res.status, 200, "select-room returns 200");

  const data = await res.json();
  assert.ok(data.ok, "select-room returns ok");
  assert.equal(data.data.room.id, room.id, "response includes room");

  // Verify state was updated
  const { readState } = await import("../lib/store.js");
  const state = await readState(ctx);
  assert.equal(state.currentSession.type, "room");
  assert.equal(state.currentSession.id, room.id);
  assert.equal(state.activeRoomId, room.id);

  console.log("  8. select-room goes through POST /page: ok");
}

// ── 9. POST select-room returns JSON, not HTML ──

async function testSelectRoomReturnsJson() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { charA, charB } = await setup(ctx);

  const room = await createRoom({ name: "JSON测试", memberIds: [charA.id, charB.id] }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);

  const body = new FormData();
  body.append("action", "select-room");
  body.append("roomId", room.id);
  body.append("ajax", "1");

  const res = await app.request("/page", { method: "POST", body });
  const contentType = res.headers.get("Content-Type") || "";
  assert.ok(contentType.includes("application/json"), "response is JSON: " + contentType);

  const data = await res.json();
  assert.ok(data.ok);
  assert.ok(data.data);
  assert.ok(data.data.room);
  assert.ok(data.data.members);
  assert.ok(data.data.messages !== undefined);

  console.log("  9. select-room returns JSON: ok");
}

// ── 10. Room dock has data-delete-room buttons ──

async function testRoomDockHasDeleteButtons() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { charA, charB } = await setup(ctx);

  const room = await createRoom({ name: "删除测试", memberIds: [charA.id, charB.id] }, ctx);

  ctx.pluginDir = process.cwd();
  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);

  assert.ok(html.includes('data-delete-room="' + room.id + '"'), "dock has delete button for room");
  assert.ok(html.includes("room-delete-btn"), "dock has room-delete-btn class");
  assert.ok(!html.includes('data-delete-room="nonexistent"'), "no extra delete button for nonexistent rooms");

  console.log("  10. room dock has delete buttons: ok");
}

// ── 11. select-room form still present ──

async function testRoomDockSelectFormStillPresent() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { charA, charB } = await setup(ctx);

  const room = await createRoom({ name: "表单测试", memberIds: [charA.id, charB.id] }, ctx);

  ctx.pluginDir = process.cwd();
  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);

  assert.ok(html.includes('name="action"'), "action hidden field present");
  assert.ok(html.includes('value="select-room"'), "action value is select-room");
  assert.ok(html.includes('name="roomId"'), "roomId hidden field present");

  // Each room item should have both a submit button and a delete button
  assert.ok(html.includes('type="submit"'), "submit button still present");
  assert.ok(html.includes('type="button"'), "delete button is type=button");

  console.log("  11. select-room form still present: ok");
}

// ── Run tests ──

const tests = [
  testRoomDockRendersRooms,
  testRoomItemShowsName,
  testRoomItemShowsMemberCount,
  testRoomItemShowsModeLabel,
  testActiveRoomHighlighted,
  testEmptyState,
  testClientBundleUsesRouteUrl,
  testSelectRoomGoesThroughPageAction,
  testSelectRoomReturnsJson,
  testRoomDockHasDeleteButtons,
  testRoomDockSelectFormStillPresent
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
  console.log(`\nroom-dock tests: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

runTests();
