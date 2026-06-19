// V2 Alpha smoke tests: App Shell route, POST /page data action, no live /api dependency.

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Hono } from "hono";

import registerPageRoutes from "../routes/page-routes.js";
import registerAllRoutes from "../routes/page-entry.js";
import registerWidgetRoutes from "../routes/widget-routes.js";
import registerAssetRoutes from "../routes/asset-routes.js";
import { ensureStore, resetPaths, writeState, readState, paths, writeJson } from "../lib/store.js";
import { createCharacter } from "../lib/characters.js";
import { createChat, writeChat, listChatsForCharacter } from "../lib/chats.js";
import { createRoom, writeRoom } from "../lib/rooms.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pluginDir = path.resolve(__dirname, "..");

async function createCtx() {
  resetPaths();
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "hana-tavern-v2-test-"));
  return { dataDir, pluginDir, log: { info(){}, warn(){}, error(){} } };
}

async function createApp(ctx) {
  const app = new Hono();
  registerPageRoutes(app, ctx);
  registerWidgetRoutes(app, ctx);
  registerAssetRoutes(app, ctx);
  return app;
}

async function text(res) {
  return await res.text();
}

{
  const ctx = await createCtx();
  await ensureStore(ctx);
  const app = await createApp(ctx);
  const res = await app.request("http://localhost/page");
  assert.equal(res.status, 200);
  const html = await text(res);
  assert.ok(html.includes('postMessage({source:"hana-plugin",type:"ready"}'), "page sends early ready message");
  assert.ok(html.includes("window.__HANA_TAVERN_V2__"), "page injects boot payload");
  assert.ok(html.includes("V2 Alpha App Shell"), "page is V2 shell");
  console.log("  GET /page V2 shell: ok");
}

{
  const ctx = await createCtx();
  await ensureStore(ctx);
  const character = await createCharacter({ name: "Alpha", prompt: "test" }, ctx);
  const chat = await createChat(character, ctx);
  await writeState({ activeCharacterId: character.id, activeChatId: chat.id, activeMode: "single" }, ctx);
  const app = await createApp(ctx);
  const fd = new FormData();
  fd.set("action", "v2-state");
  fd.set("ajax", "1");
  const res = await app.request("http://localhost/page", { method: "POST", body: fd });
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.ok, true);
  assert.equal(json.data.activeCharacter.name, "Alpha");
  assert.equal(json.data.activeChat.id, chat.id);
  assert.equal(json.data.app.architecture, "v2-app-shell");
  console.log("  POST /page action=v2-state: ok");
}

{
  const ctx = await createCtx();
  await ensureStore(ctx);
  const a = await createCharacter({ name: "A", prompt: "A" }, ctx);
  const b = await createCharacter({ name: "B", prompt: "B" }, ctx);
  const room = await createRoom({ title: "Room Alpha", memberIds: [a.id, b.id] }, ctx);
  await writeState({ activeMode: "group", activeRoomId: room.id, currentSession: { type: "room", id: room.id } }, ctx);
  const app = await createApp(ctx);
  const fd = new FormData();
  fd.set("action", "v2-state");
  fd.set("ajax", "1");
  const res = await app.request("http://localhost/page", { method: "POST", body: fd });
  const json = await res.json();
  assert.equal(json.ok, true);
  assert.equal(json.data.session.type, "room");
  assert.equal(json.data.activeRoom.name, "Room Alpha");
  assert.equal(json.data.roomMembers.length, 2);
  console.log("  Room-First boot payload: ok");
}

{
  const ctx = await createCtx();
  await ensureStore(ctx);
  const app = await createApp(ctx);
  const res = await app.request("http://localhost/widget");
  assert.equal(res.status, 200);
  const html = await text(res);
  assert.ok(html.includes("window.__HANA_TAVERN_WIDGET__=true"), "widget boots compact app");
  assert.ok(html.includes('postMessage({source:"hana-plugin",type:"ready"}'), "widget sends early ready message");
  console.log("  GET /widget V2 shell: ok");
}


{
  const ctx = await createCtx();
  await ensureStore(ctx);
  const character = await createCharacter({ name: "导入角色", prompt: "test" }, ctx);
  const activeChat = await createChat(character, ctx);
  await writeState({ activeCharacterId: character.id, activeChatId: activeChat.id, activeMode: "single" }, ctx);
  const app = await createApp(ctx);
  const exported = {
    kind: "HanaChatExport",
    version: 1,
    chats: [
      {
        id: "old-chat-1",
        characterId: character.id,
        characterName: character.name,
        title: "旧记录一",
        messages: [{ id: "m-old-1", role: "user", content: "第一条导入记录", createdAt: "2026-06-19T00:00:00.000Z" }]
      },
      {
        id: "old-chat-empty",
        characterId: character.id,
        characterName: character.name,
        title: "空白旧记录",
        messages: []
      }
    ]
  };
  const fd = new FormData();
  fd.set("action", "import-chat");
  fd.set("ajax", "1");
  fd.set("chatJson", JSON.stringify(exported));
  const res = await app.request("http://localhost/page", { method: "POST", body: fd });
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.ok, true);
  assert.equal(json.data.actionData.importResult.count, 2);
  assert.equal(json.data.state.activeChat.id, activeChat.id, "import does not auto-switch away from current chat");
  const chats = await listChatsForCharacter(character.id, ctx);
  assert.equal(chats.length, 3, "active chat plus two imported records are visible");
  assert.equal((await readState(ctx)).activeChatId, activeChat.id, "import keeps current active chat state");
  console.log("  POST /page action=import-chat keeps modal-friendly state and imports all records: ok");
}

{
  const ctx = await createCtx();
  await ensureStore(ctx);
  const character = await createCharacter({ name: "导出角色", prompt: "test" }, ctx);
  const chat = await createChat(character, ctx);
  const savedChat = {
    ...chat,
    title: "导出聊天",
    messages: [{ id: "m1", role: "user", content: "聊天导出测试", createdAt: "2026-06-19T00:00:00.000Z" }]
  };
  await writeChat(savedChat, ctx);
  const app = await createApp(ctx);
  const res = await app.request("http://localhost/chat-export/save", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chatIds: [chat.id] })
  });
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.ok, true);
  assert.equal(json.count, 1);
  const exported = JSON.parse(await fs.readFile(json.path, "utf8"));
  assert.equal(exported.kind, "HanaChatExport");
  assert.equal(exported.chats[0].messages[0].content, "聊天导出测试");
  assert.ok(json.path.includes(path.join(paths(ctx).root, "exports")), "chat export is saved under data exports");
  console.log("  POST /chat-export/save direct file export: ok");
}

{
  const ctx = await createCtx();
  await ensureStore(ctx);
  const character = await createCharacter({ name: "房间成员", prompt: "test" }, ctx);
  const room = await createRoom({ name: "导出房间", memberIds: [character.id] }, ctx);
  const savedRoom = await writeRoom({
    ...room,
    messages: [{ id: "rm1", role: "user", speakerId: "__user", speakerName: "你", content: "房间导出测试", createdAt: "2026-06-19T00:00:00.000Z" }]
  }, ctx);
  const app = await createApp(ctx);
  const res = await app.request("http://localhost/room-export/save", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ roomId: savedRoom.id })
  });
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.ok, true);
  assert.equal(json.count, 1);
  const exported = JSON.parse(await fs.readFile(json.path, "utf8"));
  assert.equal(exported.kind, "HanaRoomMessagesExport");
  assert.equal(exported.messages[0].content, "房间导出测试");
  assert.ok(json.path.includes(path.join(paths(ctx).root, "exports")), "room export is saved under data exports");
  console.log("  POST /room-export/save direct file export: ok");
}


{
  const ctx = await createCtx();
  await ensureStore(ctx);
  const app = new Hono();
  await registerAllRoutes(app, ctx);
  const res = await app.request("http://localhost/api/characters");
  assert.equal(res.status, 404, "V2 runtime must not register legacy /api/* routes");
  console.log("  V2 runtime /api boundary: ok");
}

{
  const ctx = await createCtx();
  await ensureStore(ctx);
  const character = await createCharacter({ name: "Session Alpha", prompt: "test" }, ctx);
  const app = await createApp(ctx);
  const fd = new FormData();
  fd.set("action", "select-character");
  fd.set("ajax", "1");
  fd.set("characterId", character.id);
  const res = await app.request("http://localhost/page", { method: "POST", body: fd });
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.ok, true);
  const state = await readState(ctx);
  assert.deepEqual(state.currentSession, { type: "single", id: character.id });
  assert.equal(state.activeMode, "single");
  assert.equal(state.activeRoomId, null);
  assert.equal(Boolean(state.activeChatId), true);
  console.log("  Single-session state sync: ok");
}

{
  const ctx = await createCtx();
  await ensureStore(ctx);
  const a = await createCharacter({ name: "Legacy A", prompt: "A" }, ctx);
  const b = await createCharacter({ name: "Legacy B", prompt: "B" }, ctx);
  const chat = {
    id: "legacy-group-chat",
    mode: "group",
    title: "旧房间 / 2026-06-15",
    memberIds: [a.id, b.id],
    messages: [
      { id: "m1", role: "assistant", speakerId: a.id, speakerName: a.name, content: "旧消息", createdAt: new Date().toISOString() }
    ],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  await writeJson(path.join(paths(ctx).chats, `${chat.id}.json`), chat);
  const app = await createApp(ctx);
  const fd = new FormData();
  fd.set("action", "v2-state");
  fd.set("ajax", "1");
  const res = await app.request("http://localhost/page", { method: "POST", body: fd });
  const json = await res.json();
  assert.equal(json.ok, true);
  const migrated = json.data.rooms.find((room) => room.id === "legacy-legacy-group-chat");
  assert.ok(migrated, "legacy group chat should be surfaced as a V2 room");
  assert.equal(migrated.name, "旧房间");
  console.log("  Legacy group chat migration: ok");
}

{
  const js = await fs.readFile(path.join(pluginDir, "assets", "v2-app.js"), "utf8");
  assert.ok(!js.includes('"/api/'), "client JS must not reference /api/* string literals");
  assert.ok(!js.includes("'/api/"), "client JS must not reference /api/* string literals");
  assert.ok(js.includes("POST /page") || js.includes("POST /widget") || js.includes("postPath"), "client uses page/widget transport");
  console.log("  Client transport boundary: ok");
}

{
  const js = await fs.readFile(path.join(pluginDir, "assets", "v2-app.js"), "utf8");
  const css = await fs.readFile(path.join(pluginDir, "assets", "v2-style.css"), "utf8");
  const roomListStart = js.indexOf("function renderRoomList()");
  const roomListEnd = js.indexOf("function renderRoomsLeft()");
  const roomListBlock = js.slice(roomListStart, roomListEnd);
  assert.ok(roomListStart >= 0 && roomListEnd > roomListStart, "room list render block is present");
  assert.ok(!roomListBlock.includes("data-delete-room="), "left room list does not render quick delete buttons");
  assert.ok(!roomListBlock.includes("room-x"), "left room list does not render x delete control");
  assert.ok(js.includes('data-delete-room-confirm="'), "room deletion remains in room management confirm flow");
  assert.ok(css.includes(".room-list-card { display: grid; grid-template-columns: minmax(0, 1fr);"), "room list card no longer reserves quick-delete column");
  assert.ok(css.includes(".composer-popup { position: absolute; left: 0; bottom: calc(100% + 8px); z-index: 30; width: 216px;"), "composer popup uses compact width");
  assert.ok(js.includes('ui.composerMenuOpen && !(target && target.closest && target.closest(".composer-tools"))'), "composer popup closes when clicking outside");
  console.log("  Room list and composer menu UX guard: ok");
}

{
  const js = await fs.readFile(path.join(pluginDir, "assets", "v2-app.js"), "utf8");
  const editStart = js.indexOf('var f = app.querySelector("[data-edit-message-form]")');
  const editEnd = js.indexOf('var f = app.querySelector("[data-save-settings]")');
  const editBlock = js.slice(editStart, editEnd);
  assert.ok(editStart >= 0 && editEnd > editStart, "edit-message submit handler is present");
  assert.match(
    editBlock,
    /e\.preventDefault\(\);\s*var fd = new FormData\(e\.currentTarget\);\s*run\(async function\(\)\{/s,
    "edit-message captures FormData before run() disables form controls"
  );
  assert.doesNotMatch(
    editBlock,
    /run\(async function\(\)\{\s*var fd = new FormData\(e\.currentTarget\)/s,
    "edit-message must not build FormData after setBusy(true)"
  );
  assert.ok(
    js.includes('<button type="button" class="msg-action-btn" data-edit-msg='),
    "message edit action button is not a submit button"
  );
  assert.ok(
    js.includes('<button type="button" class="msg-action-btn msg-action-btn-del"'),
    "message delete action button is not a submit button"
  );
  console.log("  Message edit/delete client binding guard: ok");
}

{
  const js = await fs.readFile(path.join(pluginDir, "assets", "v2-app.js"), "utf8");
  const modalStart = js.indexOf('} else if (modal.type === "new-act")');
  const modalEnd = js.indexOf('} else if (modal.type === "chat-history")');
  const modalBlock = js.slice(modalStart, modalEnd);
  assert.ok(modalStart >= 0 && modalEnd > modalStart, "new-act modal render block is present");
  assert.ok(modalBlock.includes("modal.status"), "new-act modal renders action status");
  assert.ok(modalBlock.includes("modal.error"), "new-act modal renders action errors");
  assert.ok(modalBlock.includes("正在总结并开启…"), "new-act modal has loading button text");

  const actStart = js.indexOf('var f = app.querySelector("[data-advance-act]")');
  const actEnd = js.indexOf('var f = app.querySelector("[data-save-context-memory]")');
  const actBlock = js.slice(actStart, actEnd);
  assert.ok(actStart >= 0 && actEnd > actStart, "advance-act submit handler is present");
  assert.ok(actBlock.includes('ui.modal = {'), "advance-act keeps modal state during submit");
  assert.ok(actBlock.includes('busy: true'), "advance-act sets modal loading state");
  assert.ok(actBlock.includes('正在压缩上一幕并写入篇章分割线，请等待结果返回。'), "advance-act shows in-modal progress text");
  assert.ok(actBlock.includes('catch (error)'), "advance-act catches action failures locally");
  assert.ok(actBlock.includes('error: error && (error.message || String(error))'), "advance-act writes errors back into the modal");
  assert.doesNotMatch(
    actBlock,
    /ui\.modal = null;\s*render\(\);\s*setTimeout/,
    "advance-act must not close the modal before the POST /page result"
  );
  console.log("  advance-act client feedback guard: ok");
}

{
  const js = await fs.readFile(path.join(pluginDir, "assets", "v2-app.js"), "utf8");
  const modalStart = js.indexOf('} else if (modal.type === "context-memory")');
  const modalEnd = js.indexOf('} else if (modal.type === "new-act")');
  const modalBlock = js.slice(modalStart, modalEnd);
  assert.ok(modalBlock.includes('name="summarizedMessageCount"'), "context memory modal carries the summary boundary hidden field");
  assert.ok(modalBlock.includes('summaryStatus.summarizedMessageCount'), "context memory modal initializes boundary from computed scoped summary status");
  assert.ok(modalBlock.includes('contextSummaryStatusMarkup(summaryStatus)'), "context memory modal renders summary status details");

  const handlerStart = js.indexOf('var summarizeBtn = app.querySelector("[data-summarize-context]")');
  const handlerEnd = js.indexOf('if (f) f.addEventListener("submit"', handlerStart);
  const handlerBlock = js.slice(handlerStart, handlerEnd);
  assert.ok(handlerBlock.includes('input[name="summarizedMessageCount"]'), "summarize-context handler finds the boundary field");
  assert.ok(handlerBlock.includes('payload.splitIndex'), "summarize-context handler stores returned splitIndex before save");
  assert.ok(js.includes('data-context-summary-meter'), "context memory modal exposes a replaceable summary meter");
  assert.ok(handlerBlock.includes('payload.summaryStatus'), "summarize-context handler reads returned summary status");
  assert.ok(handlerBlock.includes("contextSummaryStatusMarkup(payloadStatus)"), "summarize-context handler refreshes the status meter after generation");
  console.log("  context summary boundary handoff guard: ok");
}

{
  const js = await fs.readFile(path.join(pluginDir, "assets", "v2-app.js"), "utf8");
  assert.ok(js.includes("function contextSummaryStatus()"), "contextSummaryStatus() helper exists");
  assert.ok(js.includes("function summaryEntryLabel()"), "summaryEntryLabel() helper exists");
  assert.ok(js.includes('status.canSummarize ? " · 可更新"'), "composer context entry marks updateable summaries");
  assert.ok(js.includes("可更新进故事概要"), "context memory modal explains updateable old-message count");
  assert.ok(js.includes("updateMessageCount: candidateMessages.length"), "summary status counts updateable candidate messages");
  assert.ok(js.includes("最近窗口保留"), "summary status explains recent window retention");
  console.log("  context summary status prompt guard: ok");
}

{
  const js = await fs.readFile(path.join(pluginDir, "assets", "v2-app.js"), "utf8");
  const css = await fs.readFile(path.join(pluginDir, "assets", "v2-style.css"), "utf8");
  assert.ok(js.includes('title = "📖 故事概要"'), "context memory title keeps only scoped story summary");
  assert.ok(js.includes('context-memory-section story-summary-section'), "context memory modal groups story summary separately");
  assert.ok(!js.includes("🧠 全局长效记忆"), "context memory modal does not expose global long-term memory");
  assert.ok(js.includes("👤 角色专属记忆"), "context memory modal has a character memory section");
  assert.ok(js.includes("function contextActStatus()"), "new-act modal has a scoped status helper");
  assert.ok(js.includes("未纳入概要的消息合并进故事概要"), "new-act modal explains what will be summarized");
  assert.ok(js.includes("并发更新时会保留最新概要，只追加分割线"), "new-act modal explains concurrent update safety");
  assert.ok(css.includes(".context-memory-section"), "context memory sections have compact styling");
  assert.ok(css.includes(".context-act-meter"), "new-act status meter has compact styling");
  console.log("  context memory and new-act UX guard: ok");
}

{
  const js = await fs.readFile(path.join(pluginDir, "assets", "v2-app.js"), "utf8");

  // currentMessageTarget() must exist
  assert.ok(js.includes("function currentMessageTarget()"), "currentMessageTarget() exists");
  assert.ok(js.includes("return { type: \"room\", roomId:"), "currentMessageTarget returns room target");
  assert.ok(js.includes("return { type: \"single\", chatId:"), "currentMessageTarget returns single target");

  // renderMessages must call renderMessage with currentMessageTarget()
  const renderMsgsStart = js.indexOf("function renderMessages()");
  const renderMsgsEnd = js.indexOf("function roomCurrentSpeaker()");
  const renderMsgsBlock = js.slice(renderMsgsStart, renderMsgsEnd);
  assert.ok(
    /renderMessage\(m,\s*currentMessageTarget\(\)\)/.test(renderMsgsBlock) ||
    /renderMessage\(m,\s*target\)/.test(renderMsgsBlock),
    "renderMessages passes currentMessageTarget() to renderMessage"
  );

  // renderMessage body must not read boot.activeChat.id or boot.activeRoom.id directly
  const renderMsgStart = js.indexOf("function renderMessage(message, target");
  const renderMsgEnd = js.indexOf("function messagesForCurrent()");
  const renderMsgBlock = js.slice(renderMsgStart, renderMsgEnd);
  assert.ok(
    !renderMsgBlock.includes("boot.activeChat && boot.activeChat.id"),
    "renderMessage does not read chatId from boot"
  );
  assert.ok(
    !renderMsgBlock.includes("boot.activeRoom && boot.activeRoom.id"),
    "renderMessage does not read roomId from boot"
  );

  console.log("  renderMessage explicit target: ok");
}

{
  const entry = await fs.readFile(path.join(pluginDir, "routes", "page-entry.js"), "utf8");
  assert.ok(!entry.includes("legacy-api"), "V2 runtime must not import legacy-api");
  assert.ok(!entry.includes("./api"), "V2 runtime must not import legacy api entry");
  console.log("  V2 runtime legacy-api import boundary: ok");
}


{
  const js = await fs.readFile(path.join(pluginDir, "assets", "v2-app.js"), "utf8");
  assert.ok(js.includes("function roomSpeakableMembers()"), "room reply plan filters muted members on the client");
  assert.ok(js.includes("function roomReplyPlan(extra)"), "room reply plan exists");
  assert.ok(js.includes("return speakers.map(function(member){ return { targetSpeakerId: member.id }; });"), "free mode targets every unmuted member once");
  assert.ok(js.includes("return speakers.map(function(){ return {}; });"), "round_robin mode runs one generation per unmuted member");
  assert.ok(js.includes("await runRoomReplyPlan(false, speaker && speaker.id ? { targetSpeakerId: speaker.id } : {});"), "room composer targets one visible speaker after user send");
  assert.ok(js.includes("function roomGenerationLock()"), "room generation lock helper exists");
  assert.ok(js.includes("beginRoomGeneration(roomId, requestId"), "room generation starts an explicit UI lock");
  assert.ok(js.includes("clearRoomGeneration(roomId, requestId)"), "room generation clears UI lock by room/request");
  assert.ok(js.includes('data-room-generation="1"'), "room generation status is rendered in the room inspector");
  assert.ok(js.includes("roomGenerationLock() ? ' disabled' : ''"), "room regenerate buttons are disabled while room generation is active");
  assert.ok(js.includes("function roomGenerationSpeaker(extra, messageId)"), "room generation lock resolves the visible speaker name");
  console.log("  Room free/round reply loop guard: ok");
}

{
  const js = await fs.readFile(path.join(pluginDir, "assets", "v2-app.js"), "utf8");
  assert.ok(js.includes('var roomId = boot.activeRoom && boot.activeRoom.id;'), "mute handler captures active room id before async work");
  assert.ok(js.includes('var characterId = btn.dataset.toggleMuteMember;'), "mute handler captures character id before async work");
  assert.ok(js.includes('boot.activeRoom.mutedMemberIds = Array.from(muted);'), "mute handler applies immediate local muted UI state");
  assert.ok(js.includes('pageAction("toggle-room-member-muted"'), "mute handler still persists through POST /page action");
  console.log("  Room mute client handler guard: ok");
}

{
  const css = await fs.readFile(path.join(pluginDir, "assets", "v2-style.css"), "utf8");
  assert.ok(css.includes(".member-control-btn.mute.active .mic-icon::after"), "muted microphone icon uses CSS red slash overlay");
  assert.ok(css.includes(".mic-icon::after"), "mic-icon CSS class used for mute overlay");
  assert.ok(css.includes(".center-chat.single-chat, .center-chat.room-chat"), "room chat header uses single chat header row height");
  assert.ok(css.includes(".single-chat .chat-header, .room-chat .chat-header"), "room chat header element uses single chat header height");
  console.log("  Room composer mute icon CSS slash guard: ok");
}

console.log("V2 Alpha smoke tests passed.");
