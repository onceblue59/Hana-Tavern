// room-composer.test.mjs �?Room composer speaker chip + send protection
import assert from "node:assert/strict";
import { Hono } from "hono";
import { createTestCtx, withMockFetch, withTempSettings } from "./helpers.mjs";
import { ensureStore, writeState } from "../../lib/store.js";
import { createCharacter } from "../../lib/characters.js";
import { createRoom, getRoom, writeRoom, appendRoomMessage } from "../../lib/rooms.js";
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

async function clearSpeaker(ctx, room) {
  const r = await getRoom(room.id, ctx);
  await writeRoom({ ...r, currentSpeakerId: null, nextSpeakerId: null }, ctx);
}

// ── 1. Room session with currentSpeaker shows composer speaker name ──

async function testComposerShowsSpeakerName() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "发言�?, memberIds: [charA.id, charB.id], currentSpeakerId: charA.id }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);

  assert.ok(html.includes("爱丽�?), "composer shows speaker name");
  console.log("  1. composer shows speaker name: ok");
}

// ── 2. Room session with currentSpeaker shows avatar element ──

async function testComposerShowsSpeakerAvatar() {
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

  assert.ok(html.includes("composer-speaker-avatar") || html.includes("avatar-xs"), "composer shows avatar element");
  console.log("  2. composer shows speaker avatar: ok");
}

// ── 3. Room session with no currentSpeaker shows "未选择发言�? ──

async function testComposerShowsNoSpeakerFallback() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "无发言�?, memberIds: [charA.id, charB.id] }, ctx);
  await clearSpeaker(ctx, room);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);

  assert.ok(html.includes("未选择发言�?), "composer shows fallback text");
  console.log("  3. composer shows '未选择发言�?: ok");
}

// ── 4. No currentSpeaker �?send button disabled ──

async function testComposerSendDisabledWhenNoSpeaker() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "阻止发�?, memberIds: [charA.id, charB.id] }, ctx);
  await clearSpeaker(ctx, room);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);

  // Check the full HTML for button state (search near send-message)
  var sendArea = html.substring(html.indexOf('send-message'), html.indexOf('send-message') + 500);
  assert.ok(sendArea.includes("disabled"), "send button disabled when no speaker");
  assert.ok(sendArea.includes("请先选择当前发言�?), "title prompts to select speaker: " + sendArea.substring(0, 200));
  console.log("  4. send button disabled when no speaker: ok");
}

// ── 5. Non-room session doesn't show composer speaker ──

async function testNonRoomSessionNoComposerSpeaker() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  await createRoom({ name: "房间", memberIds: [charA.id] }, ctx);
  await writeState({ activeCharacterId: charA.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);

  // data-composer-speaker only appears in the HTML element, not in CSS
  assert.ok(!html.includes("data-composer-speaker"), "no data-composer-speaker attr in single chat");
  console.log("  5. non-room session no composer speaker: ok");
}

// ── 6. Backend rejects generate-room-reply with no currentSpeaker ──

async function testBackendRejectsNoCurrentSpeaker() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "拒绝测试", memberIds: [charA.id, charB.id] }, ctx);
  const r = await getRoom(room.id, ctx);
  await writeRoom({ ...r, currentSpeakerId: "" }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const { handleAction } = await import("../routes/actions/index.js");
  try {
    await handleAction({ action: "generate-room-reply", roomId: room.id, ajax: "1" }, ctx);
    assert.fail("Should have thrown");
  } catch (e) {
    assert.ok(e.message.includes("未选择当前发言�?), e.message);
  }
  console.log("  6. backend rejects no currentSpeaker: ok");
}

// ── 7. Backend rejects generate-room-reply with invalid currentSpeaker ──

async function testBackendRejectsInvalidCurrentSpeaker() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "拒绝测试", memberIds: [charA.id, charB.id] }, ctx);
  const r = await getRoom(room.id, ctx);
  await writeRoom({ ...r, currentSpeakerId: "nonexistent" }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const { handleAction } = await import("../routes/actions/index.js");
  try {
    await handleAction({ action: "generate-room-reply", roomId: room.id, ajax: "1" }, ctx);
    assert.fail("Should have thrown");
  } catch (e) {
    assert.ok(e.message.includes("不是房间成员"), e.message);
  }
  console.log("  7. backend rejects invalid currentSpeaker: ok");
}

// ── 8. send-room-message still works ──

async function testComposerDoesNotBreakSendMessage() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "发送测�?, memberIds: [charA.id, charB.id], currentSpeakerId: charA.id }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const { handleAction } = await import("../routes/actions/index.js");
  const result = await handleAction({ action: "send-room-message", message: "测试消息", ajax: "1" }, ctx);
  assert.equal(result.type, "ajax-ok", "send-room-message succeeds");
  console.log("  8. send-room-message still works: ok");
}

// ── 9. generate-room-reply uses currentSpeakerId ──

async function testBackendGenerateUsesCurrentSpeaker() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "爱丽丝的设定" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "鲍勃的设�? }, ctx);
  const room = await createRoom({ name: "发言测试", memberIds: [charA.id, charB.id], currentSpeakerId: charA.id }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  await appendRoomMessage(room, "user", "大家�?, ctx, { speakerId: "__user", speakerName: "�? });

  const { handleAction } = await import("../routes/actions/index.js");
  await withTempSettings(ctx, { baseUrl: "https://example.test/v1/", model: "demo-force" }, async () => {
    await withMockFetch(async () => new Response(JSON.stringify({
      choices: [{ message: { content: "爱丽丝的回复" } }]
    }), { status: 200, headers: { "content-type": "application/json" } }), async () => {
      const result = await handleAction({ action: "generate-room-reply", roomId: room.id, ajax: "1" }, ctx);
      assert.equal(result.type, "ajax-ok", "generate-room-reply succeeds");
    });
  });
  console.log("  9. generate-room-reply uses currentSpeaker: ok");
}

// ── 10. Room composer initial SSR has no aria-busy ──

async function testComposerNoAriaBusyOnLoad() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "禁用状�?, memberIds: [charA.id, charB.id], currentSpeakerId: charA.id }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);

  // aria-busy should not be present on the room-composer element on initial SSR
  assert.ok(html.includes('class="composer room-composer"'), "room composer class present");
  // Find the <form class="composer room-composer"> element and verify it has no aria-busy
  var formStart = html.indexOf('class="composer room-composer"');
  var formTag = html.substring(Math.max(0, formStart - 40), formStart + 80);
  assert.ok(!formTag.includes('aria-busy'), "room composer form has no aria-busy on initial load");
  console.log("  10. room composer no aria-busy on SSR: ok");
}

// ── 11. Frontend bundle contains disable/finally logic for room send ──

async function testComposerDisableLogicInBundle() {
  const fs = await import("node:fs");
  const bundle = fs.readFileSync("assets/message-ui.js", "utf8");

  // The room send branch should disable inputs before sending
  assert.ok(bundle.includes("taEl.disabled = true"), "bundle disables textarea before room send");
  assert.ok(bundle.includes("sendBtn.disabled = true"), "bundle disables send button before room send");
  assert.ok(bundle.includes("aria-busy"), "bundle sets aria-busy");
  assert.ok(bundle.includes(".finally("), "bundle uses finally to restore state");
  assert.ok(bundle.includes("currentSpeakerId") || bundle.includes("activeSpeakerId"), "bundle checks speaker state on restore");

  console.log("  11. frontend bundle has room composer disable logic: ok");
}

// ── 12. Single-chat composer not affected by room disable logic ──

async function testSingleChatComposerNoRoomDisableLogic() {
  const fs = await import("node:fs");
  const bundle = fs.readFileSync("assets/message-ui.js", "utf8");

  // Single-chat path should NOT contain the room disable patterns
  var singleChatSection = bundle.substring(
    bundle.indexOf("api.sendMessage(content)"),
    bundle.indexOf("return;", bundle.indexOf("api.sendMessage(content)"))
  );
  assert.ok(singleChatSection, "single chat path exists");
  assert.ok(!singleChatSection.includes("aria-busy"), "single chat path does not set aria-busy");
  assert.ok(!singleChatSection.includes("sendBtn.disabled"), "single chat path does not disable send button");

  console.log("  12. single-chat composer unaffected by room disable: ok");
}

// ── 13. Inspector shows add-member select ──

async function testInspectorShowsAddMemberSelect() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const charC = await createCharacter({ name: "查理", prompt: "" }, ctx);
  const room = await createRoom({ name: "添加测试", memberIds: [charA.id, charB.id], currentSpeakerId: charA.id }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);

  // Inspector area should contain data-add-member-select
  var inspectorContent = html.substring(html.indexOf('data-dock-content="room"'));
  assert.ok(inspectorContent.includes("data-add-member-select"), "inspector has add-member select");
  assert.ok(inspectorContent.includes("data-add-member"), "inspector has add-member button");
  console.log("  13. inspector shows add-member select: ok");
}

// ── 14. Add-member select only lists available characters ──

async function testInspectorAddSelectOnlyAvailableChars() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const charC = await createCharacter({ name: "查理", prompt: "" }, ctx);
  const room = await createRoom({ name: "可用角色", memberIds: [charA.id, charB.id], currentSpeakerId: charA.id }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  var inspectorContent = html.substring(html.indexOf('data-dock-content="room"'));

  // charA and charB are in room, charC is not �?select should contain charC
  assert.ok(inspectorContent.includes("查理"), "available char visible in select");
  // The select options should NOT include room members
  var selectSection = inspectorContent.substring(
    inspectorContent.indexOf("data-add-member-select"),
    inspectorContent.indexOf("</div>", inspectorContent.indexOf("data-add-member-select"))
  );
  assert.ok(!selectSection.includes("鲍勃"), "room member not in select options");
  console.log("  14. add-member select only available chars: ok");
}

// ── 15. All characters in room �?add button disabled ──

async function testInspectorAddDisabledWhenAllInRoom() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "满员", memberIds: [charA.id, charB.id], currentSpeakerId: charA.id }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  var inspectorContent = html.substring(html.indexOf('data-dock-content="room"'));

  // Select should be disabled with "没有可添加角�?
  assert.ok(inspectorContent.includes("没有可添加角�?), "shows no available message when full");
  assert.ok(inspectorContent.includes('disabled>添加</button>'), "add button disabled when full");
  console.log("  15. add disabled when all in room: ok");
}

// ── 16. Each member row shows remove button ──

async function testInspectorShowsRemoveButton() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "移除测试", memberIds: [charA.id, charB.id], currentSpeakerId: charA.id }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  var inspectorContent = html.substring(html.indexOf('data-dock-content="room"'));

  // Each member row should have data-remove-member
  var memberAIndex = inspectorContent.indexOf('data-member-id="' + charA.id + '"');
  var memberARemove = inspectorContent.indexOf("data-remove-member");
  assert.ok(memberARemove >= 0, "has a remove button");
  // Verify the remove attribute references the member
  var removeForA = inspectorContent.indexOf('data-remove-member="' + charA.id + '"');
  assert.ok(removeForA >= 0, "charA has a remove button");

  console.log("  16. each member has remove button: ok");
}

// ── 17. Empty room still shows add control ──

async function testInspectorAddShownInEmptyRoom() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);

  const { writeRoom: wr } = await import("../lib/rooms.js");
  const emptyRoom = await wr({
    id: "inspector-empty",
    name: "空房�?,
    memberIds: [],
    mode: "free",
    currentSpeakerId: null,
    nextSpeakerId: null,
    messages: [],
    createdAt: new Date().toISOString()
  }, ctx);
  await writeState({ currentSession: { type: "room", id: emptyRoom.id }, activeRoomId: emptyRoom.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);
  var inspectorContent = html.substring(html.indexOf('data-dock-content="room"'));

  assert.ok(inspectorContent.includes("data-add-member-select"), "empty room has add-member select");
  assert.ok(inspectorContent.includes("暂无成员"), "empty room shows no members");
  console.log("  17. empty room shows add control: ok");
}

// ── 18. Remove button text is 移出房间 ──

async function testInspectorRemoveButtonTextIsRemove() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "移除", memberIds: [charA.id, charB.id], currentSpeakerId: charA.id }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);

  // The remove button should use �?with title="移出房间"
  assert.ok(html.includes('title="移出房间"'), "remove button says 移出房间");
  // Should NOT say 删除角色 (check within data-remove-member context, not full page)
  // Find a data-remove-member occurrence and check its surrounding context
  var rmIndex = html.indexOf('data-remove-member');
  assert.ok(rmIndex >= 0, "remove button present");
  // The button should have title=移出房间
  var rmSection = html.substring(rmIndex, rmIndex + 100);
  assert.ok(rmSection.includes('移出房间'), "remove button title is 移出房间");
  // The remove button should not say 删除
  assert.ok(!rmSection.includes('删除'), "remove button does not say 删除");
  console.log("  18. remove button text is 移出房间: ok");
}

// ── 19. Single chat does not show add-member control ──

async function testSingleChatNoAddMemberControl() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  await writeState({ activeCharacterId: charA.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=single", { method: "GET" });
  const html = await readResponseText(res);

  // In single-chat mode, the room inspector should not have member controls
  // (The inspector shows "选择一个房�? placeholder)
  var firstRoomDock = html.indexOf('data-dock-content="room"');
  assert.ok(firstRoomDock >= 0, "room dock section exists");
  // The right-wing inspector section is after the right-inspector element
  var rightInspectorIdx = html.indexOf('class="right-inspector');
  if (rightInspectorIdx >= 0) {
    var rightSideSection = html.substring(rightInspectorIdx, rightInspectorIdx + 2000);
    assert.ok(!rightSideSection.includes("data-add-member-select"), "inspector no add-member select when single chat");
    assert.ok(!rightSideSection.includes("data-remove-member"), "inspector no remove-member when single chat");
  }
  console.log("  19. single chat no add/remove member controls: ok");
}

// ── 20. Bundle: addRoomMember uses action=add-room-member ──

async function testBundleAddMemberUsesPageAction() {
  const fs = await import("node:fs");
  const bundle = fs.readFileSync("assets/tavern-api.js", "utf8");

  assert.ok(bundle.includes('action: "add-room-member"') || bundle.includes('"add-room-member"'), "addRoomMember uses add-room-member action");
  assert.ok(bundle.includes('action: "remove-room-member"') || bundle.includes('"remove-room-member"'), "removeRoomMember uses remove-room-member action");
  // Uses POST /page via routeUrl
  assert.ok(bundle.includes("routeUrl(\"/page\")") || bundle.includes("pageUrl()"), "add/remove uses /page");
  // Does NOT use /api/
  assert.ok(!bundle.includes("/api/add-room-member"), "no /api/add-room-member");

  console.log("  20. bundle add/remove uses POST /page action: ok");
}

// ── 21. Bundle: add/remove member uses postRoomAction, no center-chat replacement ──

async function testBundleRemoveMemberUsesPageAction() {
  const fs = await import("node:fs");
  const bundle = fs.readFileSync("assets/tavern-api.js", "utf8");

  // postRoomAction does not replace center-chat or tavern-shell
  assert.ok(!bundle.includes("center-chat"), "bundle does not replace center-chat");
  assert.ok(!bundle.includes("tavern-shell"), "bundle does not replace tavern-shell");

  console.log("  21. bundle no center-chat/tavern-shell replacement: ok");
}

// ── 22. Bundle has setRoomGenerating function ──

async function testBundleHasSetRoomGenerating() {
  const fs = await import("node:fs");
  const bundle = fs.readFileSync("assets/room-ui.js", "utf8");

  assert.ok(bundle.includes("setRoomGenerating"), "room-ui.js exports setRoomGenerating");
  assert.ok(bundle.includes("isRoomGenerating"), "room-ui.js exports isRoomGenerating");
  assert.ok(bundle.includes("applyRoomBusyState"), "room-ui.js exports applyRoomBusyState");
  assert.ok(bundle.includes("_roomGenerating"), "room-ui.js has _roomGenerating state");

  console.log("  22. bundle has setRoomGenerating/isRoomGenerating: ok");
}

// ── 23. Bundle: generating disables inspector controls ──

async function testBundleGeneratingDisabledControls() {
  const fs = await import("node:fs");
  const bundle = fs.readFileSync("assets/room-ui.js", "utf8");

  // applyRoomBusyState should disable all dangerous controls
  assert.ok(bundle.includes("[data-add-member]"), "disables add-member");
  assert.ok(bundle.includes("[data-remove-member]"), "disables remove-member");
  assert.ok(bundle.includes("[data-add-member-select]"), "disables add-member select");
  assert.ok(bundle.includes(".mode-btn"), "disables mode buttons");
  assert.ok(bundle.includes("[data-set-current]"), "disables set-current");
  assert.ok(bundle.includes("[data-set-next]"), "disables set-next");
  assert.ok(bundle.includes("[data-force-speak]"), "disables force-speak");

  console.log("  23. bundle generating disables inspector controls: ok");
}

// ── 24. Bundle: generating blocks POST via preventDefault ──

async function testBundleGeneratingBlocksPost() {
  const fs = await import("node:fs");
  const bundle = fs.readFileSync("assets/room-ui.js", "utf8");

  // handleInspectorClick should check isRoomGenerating and prevent events
  assert.ok(bundle.includes("isRoomGenerating()"), "handleInspectorClick checks isRoomGenerating");
  assert.ok(bundle.includes("e.preventDefault()"), "prevents event when generating");
  assert.ok(bundle.includes("e.stopPropagation()"), "stops propagation when generating");

  console.log("  24. bundle generating blocks click POST: ok");
}

// ── 25. Bundle: message-ui.js calls setRoomGenerating(true/false) ──

async function testBundleMessageUISetsRoomGenerating() {
  const fs = await import("node:fs");
  const bundle = fs.readFileSync("assets/message-ui.js", "utf8");

  assert.ok(bundle.includes("setRoomGenerating(true)"), "message-ui sets generating=true before send");
  assert.ok(bundle.includes("setRoomGenerating(false)"), "message-ui sets generating=false in finally");

  console.log("  25. bundle message-ui calls setRoomGenerating: ok");
}

// ── 26. Single chat not affected by room busy state ──

async function testBundleSingleChatNotAffectedByBusy() {
  const fs = await import("node:fs");
  const bundle = fs.readFileSync("assets/room-ui.js", "utf8");

  // applyRoomBusyState limits scope to right-inspector
  assert.ok(bundle.includes(".right-inspector"), "busy state scoped to right-inspector");

  // message-ui.js single chat path should not call setRoomGenerating
  const msgBundle = fs.readFileSync("assets/message-ui.js", "utf8");
  var singleChatSection = msgBundle.substring(
    msgBundle.indexOf("api.sendMessage(content)"),
    msgBundle.indexOf("return;", msgBundle.indexOf("api.sendMessage(content)"))
  );
  assert.ok(!singleChatSection.includes("setRoomGenerating"), "single chat path does not set generating state");

  console.log("  26. single chat not affected by room busy state: ok");
}

// ── 27. Empty room with speaker shows continue button ──

async function testContinueShownInEmptyRoomWithSpeaker() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "继续", memberIds: [charA.id, charB.id], currentSpeakerId: charA.id }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);

  assert.ok(html.includes("data-room-continue"), "empty room shows continue button");
  console.log("  27. empty room with speaker shows continue button: ok");
}

// ── 28. Continue button text includes speaker name ──

async function testContinueButtonTextContainsSpeakerName() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "继续", memberIds: [charA.id, charB.id], currentSpeakerId: charA.id }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);

  // The button should say "�?爱丽�?开�?
  assert.ok(html.includes("�?爱丽�?开�?), "button text includes speaker name");
  console.log("  28. continue button text includes speaker name: ok");
}

// ── 29. No continue button when room has messages ──

async function testContinueHiddenWhenRoomHasMessages() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const { appendRoomMessage: arm } = await import("../lib/rooms.js");
  let room = await createRoom({ name: "有消�?, memberIds: [charA.id, charB.id], currentSpeakerId: charA.id }, ctx);
  room = (await arm(room, "user", "大家开�?, ctx, { speakerId: "__user", speakerName: "�? })).room;
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);

  // Search for the rendered button HTML pattern, not JS bundle or CSS
  var bodyContent = html.substring(html.indexOf("</nav>"), html.indexOf("</body>"));
  assert.ok(!bodyContent.includes('class="room-continue-btn"'), "no continue button when room has messages");
  console.log("  29. no continue button when room has messages: ok");
}

// ── 30. No continue button when no currentSpeakerId ──

async function testContinueHiddenWhenRoomHasNoSpeaker() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const { writeRoom: wr } = await import("../lib/rooms.js");
  const room = await wr({
    id: "no-speaker-cont",
    name: "无发言�?,
    memberIds: [charA.id, charB.id],
    mode: "free",
    currentSpeakerId: null,
    nextSpeakerId: null,
    messages: [],
    createdAt: new Date().toISOString()
  }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);

  // No button HTML rendered in body; hint text appears instead
  var bodyContent = html.substring(html.indexOf("</nav>"), html.indexOf("</body>"));
  assert.ok(!bodyContent.includes('class="room-continue-btn"'), "no continue button when no speaker");
  assert.ok(bodyContent.includes("请先选择当前发言�?), "shows hint to select speaker");
  console.log("  30. no continue button when no speaker: ok");
}

// ── 31. Continue button not shown in single chat ──

async function testContinueHiddenInSingleChat() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  await writeState({ activeCharacterId: charA.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=single", { method: "GET" });
  const html = await readResponseText(res);

  var bodyContent = html.substring(html.indexOf("</nav>"), html.indexOf("</body>"));
  assert.ok(!bodyContent.includes('class="room-continue-btn"'), "no continue button in single chat");
  console.log("  31. no continue button in single chat: ok");
}

// ── 32. Bundle: continue uses forceContinue param ──

async function testContinueUsesForceContinue() {
  const fs = await import("node:fs");
  const bundle = fs.readFileSync("assets/message-ui.js", "utf8");

  // The continue handler calls generateRoomReplyStream with forceContinue
  assert.ok(bundle.includes("forceContinue"), "bundle uses forceContinue param");
  // It should use generateRoomReplyStream (streaming), not generateRoomReply
  var continueSection = bundle.substring(
    bundle.indexOf("data-room-continue"),
    bundle.indexOf("data-room-continue") + 500
  );
  assert.ok(continueSection.includes("generateRoomReplyStream"), "continue uses stream API");

  // No /api/ reference in the continue handler
  assert.ok(!bundle.includes("/api/"), "continue handler does not use /api/");

  console.log("  32. continue uses forceContinue param: ok");
}

// ── 33. Continue button not in Room Header ──

async function testButtonNotInHeader() {
  const ctx = await createTestCtx();
  ctx.pluginDir = process.cwd();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "爱丽�?, prompt: "" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "" }, ctx);
  const room = await createRoom({ name: "继续", memberIds: [charA.id, charB.id], currentSpeakerId: charA.id }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeRoomId: room.id }, ctx);

  const app = new Hono();
  registerPageRoutes(app, ctx);
  const res = await app.request("/page?dock=room", { method: "GET" });
  const html = await readResponseText(res);

  // Continue button must be in messages area, not inside the header element
  var headerElStart = html.indexOf('<header class="room-chat-header"');
  assert.ok(headerElStart >= 0, "room header exists");
  var headerElEnd = html.indexOf("</header>", headerElStart);
  assert.ok(headerElEnd > headerElStart, "room header closure found");
  var headerContent = html.substring(headerElStart, headerElEnd);
  // Header should NOT contain the continue button
  assert.ok(!headerContent.includes('room-continue-btn'), "continue button not inside room header element");
  // Button should be after the header (in messages area)
  var afterHeader = html.substring(headerElEnd);
  assert.ok(afterHeader.includes('room-continue-btn'), "continue button found after header (in messages)");

  console.log("  33. continue button not in room header: ok");
}

// ── Run tests ──

const tests = [
  testComposerShowsSpeakerName,
  testComposerShowsSpeakerAvatar,
  testComposerShowsNoSpeakerFallback,
  testComposerSendDisabledWhenNoSpeaker,
  testNonRoomSessionNoComposerSpeaker,
  testBackendRejectsNoCurrentSpeaker,
  testBackendRejectsInvalidCurrentSpeaker,
  testComposerDoesNotBreakSendMessage,
  testBackendGenerateUsesCurrentSpeaker,
  testComposerNoAriaBusyOnLoad,
  testComposerDisableLogicInBundle,
  testSingleChatComposerNoRoomDisableLogic,
  testInspectorShowsAddMemberSelect,
  testInspectorAddSelectOnlyAvailableChars,
  testInspectorAddDisabledWhenAllInRoom,
  testInspectorShowsRemoveButton,
  testInspectorAddShownInEmptyRoom,
  testInspectorRemoveButtonTextIsRemove,
  testSingleChatNoAddMemberControl,
  testBundleAddMemberUsesPageAction,
  testBundleRemoveMemberUsesPageAction,
  testBundleHasSetRoomGenerating,
  testBundleGeneratingDisabledControls,
  testBundleGeneratingBlocksPost,
  testBundleMessageUISetsRoomGenerating,
  testBundleSingleChatNotAffectedByBusy,
  testContinueShownInEmptyRoomWithSpeaker,
  testContinueButtonTextContainsSpeakerName,
  testContinueHiddenWhenRoomHasMessages,
  testContinueHiddenWhenRoomHasNoSpeaker,
  testContinueHiddenInSingleChat,
  testContinueUsesForceContinue,
  testButtonNotInHeader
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
  console.log(`\nroom-composer tests: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

runTests();
