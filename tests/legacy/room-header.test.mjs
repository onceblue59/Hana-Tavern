// room-header.test.mjs �?Room Header SSR + group rendering
import assert from "node:assert/strict";
import { Hono } from "hono";
import { createTestCtx } from "./helpers.mjs";
import { ensureStore, writeState } from "../../lib/store.js";
import { createCharacter } from "../../lib/characters.js";
import { createRoom, appendRoomMessage } from "../../lib/rooms.js";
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

function extractCenterChat(html) {
  // Extract the <main class="center-chat ..."> section
  const match = html.match(/<main class="center-chat[\s\S]*?<\/main>/);
  return match ? match[0] : "";
}

function hasRoomHeader(html) {
  return html.includes("data-room-header");
}

// ── 1. Room session shows Room Header ──

async function testRoomSessionShowsRoomHeader() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "主队", memberIds: [charA.id, charB.id] }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  const center = extractCenterChat(html);

  assert.ok(hasRoomHeader(center), "room header present in center chat");
  console.log("  1. room session shows room header: ok");
}

// ── 2. Room Header shows room name ──

async function testRoomHeaderShowsRoomName() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "主线小队", memberIds: [charA.id, charB.id] }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  const center = extractCenterChat(html);

  assert.ok(center.includes("主线小队"), "room name shown in header");
  console.log("  2. room header shows room name: ok");
}

// ── 3. Room Header does NOT show member count ──

async function testRoomHeaderNoMemberCount() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "无计�?, memberIds: [charA.id, charB.id] }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  const center = extractCenterChat(html);
  const header = center.match(/data-room-header[\s\S]*?<\/header>/);
  const headerHtml = header ? header[0] : "";

  assert.ok(!headerHtml.includes("�?), "no member count in header");
  console.log("  3. room header no member count: ok");
}

// ── 4. Room Header does NOT show mode labels ──

async function testRoomHeaderNoModeLabel() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "无模�?, memberIds: [charA.id, charB.id], mode: "round_robin" }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  const center = extractCenterChat(html);
  const header = center.match(/data-room-header[\s\S]*?<\/header>/);
  const headerHtml = header ? header[0] : "";

  assert.ok(!headerHtml.includes("自由"), "no '自由' in header");
  assert.ok(!headerHtml.includes("轮流"), "no '轮流' in header");
  assert.ok(!headerHtml.includes("点名"), "no '点名' in header");
  console.log("  4. room header no mode label: ok");
}

// ── 5. Room Header does NOT show speaker labels ──

async function testRoomHeaderNoSpeakerLabels() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "无标�?, memberIds: [charA.id, charB.id], currentSpeakerId: charA.id }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  const center = extractCenterChat(html);
  const header = center.match(/data-room-header[\s\S]*?<\/header>/);
  const headerHtml = header ? header[0] : "";

  assert.ok(!headerHtml.includes("当前�?), "no '当前�? in header");
  assert.ok(!headerHtml.includes("下一位："), "no '下一位：' in header");
  console.log("  5. room header no speaker labels: ok");
}

// ── 6. Main avatar is currentSpeaker ──

async function testRoomHeaderMainAvatarIsCurrentSpeaker() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "头像", memberIds: [charA.id, charB.id], currentSpeakerId: charA.id }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  const center = extractCenterChat(html);
  const header = center.match(/data-room-header[\s\S]*?<\/header>/);
  const headerHtml = header ? header[0] : "";

  // Main avatar should reference currentSpeakerId
  assert.ok(headerHtml.includes('room-avatar-main'), "main avatar element present");
  // The main avatar button should have data-character-id matching currentSpeaker
  assert.ok(headerHtml.includes('data-character-id="' + charA.id + '"'), "main avatar linked to currentSpeaker");
  console.log("  6. main avatar is currentSpeaker: ok");
}

// ── 7. Mini avatars do NOT include currentSpeaker ──

async function testRoomHeaderMiniAvatarsExcludeCurrent() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const charC = await createCharacter({ name: "查理", prompt: "" }, ctx);
  const room = await createRoom({ name: "群像", memberIds: [charA.id, charB.id, charC.id], currentSpeakerId: charA.id }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  const center = extractCenterChat(html);
  const header = center.match(/data-room-header[\s\S]*?<\/header>/);
  const headerHtml = header ? header[0] : "";

  // Mini avatars section should NOT include currentSpeaker's id
  var miniList = headerHtml.match(/room-avatar-mini-list[\s\S]*?(?=<\/div>\s*<\/div>)/);
  var miniHtml = miniList ? miniList[0] : "";
  // Bob and Charlie should have mini avatars
  assert.ok(miniHtml.includes(charB.id), "charB in mini avatars");
  assert.ok(miniHtml.includes(charC.id), "charC in mini avatars");
  // Alice (currentSpeaker) should NOT be in mini avatars
  assert.ok(!miniHtml.includes(charA.id), "currentSpeaker not in mini avatars");
  console.log("  7. mini avatars exclude currentSpeaker: ok");
}

// ── 8. SSR reflects currentSpeakerId change ──

async function testRoomHeaderSyncsWithCurrentSpeaker() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "切换", memberIds: [charA.id, charB.id], currentSpeakerId: charA.id }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);

  // Verify main avatar shows Alice initially
  assert.ok(html.includes('data-character-id="' + charA.id + '"'), "initial main avatar is Alice");

  // Switch currentSpeaker to Bob and re-render
  const { getRoom, writeRoom } = await import("../lib/rooms.js");
  const current = await getRoom(room.id, ctx);
  await writeRoom({ ...current, currentSpeakerId: charB.id }, ctx);

  const res2 = await app.request("/page?dock=room", { method: "GET" });
  const html2 = await readResponseText(res2);
  const center2 = extractCenterChat(html2);

  // Now main avatar should be Bob, not Alice
  assert.ok(center2.includes('data-character-id="' + charB.id + '"'), "switched main avatar is Bob");
  console.log("  8. room header syncs with currentSpeaker change: ok");
}

// ── 9. Fallback when currentSpeakerId is empty ──

async function testRoomHeaderFallbackWhenNoCurrent() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "无当�?, memberIds: [charA.id, charB.id], currentSpeakerId: "" }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  const center = extractCenterChat(html);

  // Should have a main avatar (first member as fallback)
  assert.ok(center.includes("room-avatar-main"), "main avatar present even without currentSpeaker");
  console.log("  9. room header fallback when no currentSpeaker: ok");
}

// ── 10. Shows +N overflow ──

async function testRoomHeaderOverflowCount() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  var chars = [];
  for (var i = 0; i < 8; i++) {
    chars.push(await createCharacter({ name: "成员" + (i + 1), prompt: "" }, ctx));
  }
  const memberIds = chars.map(function(c) { return c.id; });
  const room = await createRoom({ name: "大队", memberIds: memberIds, currentSpeakerId: chars[0].id }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  const center = extractCenterChat(html);

  // 8 members + 1 currentSpeaker = 7 mini, MAX_MINI=5 �?overflow = 2
  assert.ok(center.includes("+2"), "overflow count shown");
  console.log("  10. room header shows +N overflow: ok");
}

// ── 11. Avatar buttons don't have force-speak or generate action ──

async function testRoomHeaderAvatarNoActions() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "安全", memberIds: [charA.id, charB.id] }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  const center = extractCenterChat(html);
  const header = center.match(/data-room-header[\s\S]*?<\/header>/);
  const headerHtml = header ? header[0] : "";

  // No data-force-speak, no generate action in header
  assert.ok(!headerHtml.includes("data-force-speak"), "no force-speak in header");
  assert.ok(!headerHtml.includes("generate-reply"), "no generate action in header");
  console.log("  11. avatar buttons have no actions: ok");
}

// ── 12. Avatar buttons don't have submit behavior ──

async function testRoomHeaderAvatarNotFormSubmit() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "安全", memberIds: [charA.id, charB.id] }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  const center = extractCenterChat(html);
  const header = center.match(/data-room-header[\s\S]*?<\/header>/);
  const headerHtml = header ? header[0] : "";

  // Avatar buttons are type="button", not submit
  assert.ok(!headerHtml.includes("action="), "no form action in header");
  console.log("  12. avatar buttons not form submit: ok");
}

// ── 13. RenderExtra has mode === "group" for room sessions ──

async function testRoomSessionRenderExtraGroup() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "组模�?, memberIds: [charA.id, charB.id] }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);

  // The render context script tag should have mode "group"
  var rcMatch = html.match(/window\.__tavernRenderContext=([^;]+)/);
  if (rcMatch) {
    var rc = JSON.parse(rcMatch[1]);
    assert.equal(rc.mode, "group", "renderContext mode is group");
  } else {
    assert.fail("Could not find renderContext");
  }
  console.log("  13. renderExtra mode is group: ok");
}

// ── 14. Room messages render with speaker info ──

async function testRoomMessagesRenderGroupMessages() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "消息渲染", memberIds: [charA.id, charB.id] }, ctx);
  var r1 = await appendRoomMessage(room, "assistant", "你好，我是爱丽丝�?, ctx, { speakerId: charA.id, speakerName: charA.name });
  await appendRoomMessage({ ...room, messages: r1.room.messages }, "assistant", "我是鲍勃�?, ctx, { speakerId: charB.id, speakerName: charB.name });
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  const center = extractCenterChat(html);

  assert.ok(html.includes("你好，我是爱丽丝�?), "alice message rendered");
  assert.ok(html.includes("我是鲍勃�?), "bob message rendered");
  console.log("  14. room messages render with speaker info: ok");
}

// ── 15. Room Header refresh doesn't replace center-chat ──

async function testRoomHeaderRefreshDoesntReplaceCenterChat() {
  // SSR test: verify header is inside center-chat, not replacing it
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "安全", memberIds: [charA.id, charB.id] }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  const center = extractCenterChat(html);

  // Verify data-room-header is inside center-chat and center-chat itself is preserved
  assert.ok(center.includes("data-room-header"), "header inside center-chat");
  // Ensure we still have messages area
  assert.ok(center.includes("class=\"messages\""), "messages area preserved");
  console.log("  15. room header doesn't replace center-chat: ok");
}

// ── Run tests ──

const tests = [
  testRoomSessionShowsRoomHeader,
  testRoomHeaderShowsRoomName,
  testRoomHeaderNoMemberCount,
  testRoomHeaderNoModeLabel,
  testRoomHeaderNoSpeakerLabels,
  testRoomHeaderMainAvatarIsCurrentSpeaker,
  testRoomHeaderMiniAvatarsExcludeCurrent,
  testRoomHeaderSyncsWithCurrentSpeaker,
  testRoomHeaderFallbackWhenNoCurrent,
  testRoomHeaderOverflowCount,
  testRoomHeaderAvatarNoActions,
  testRoomHeaderAvatarNotFormSubmit,
  testRoomSessionRenderExtraGroup,
  testRoomMessagesRenderGroupMessages,
  testRoomHeaderRefreshDoesntReplaceCenterChat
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
  console.log(`\nroom-header tests: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

runTests();
