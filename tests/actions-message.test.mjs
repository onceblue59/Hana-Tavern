import assert from "node:assert/strict";
import { handleAction } from "../routes/actions/index.js";
import { createCharacter } from "../lib/characters.js";
import { createChat, getChat, writeChat } from "../lib/chats.js";
import { ensureStore, readSettings, readState, writeSettings, writeState } from "../lib/store.js";
import { createRoom, getRoom, appendRoomMessage } from "../lib/rooms.js";
import { createTestCtx } from "./helpers.mjs";

const ctx = await createTestCtx();
await ensureStore(ctx);

const character = await createCharacter({ name: "版本测试", prompt: "" }, ctx);
const chat = await createChat(character, ctx);
chat.messages.push({
  id: "assistant-versioned",
  role: "assistant",
  content: "第三版",
  allVersions: ["第一版", "第二版", "第三版"],
  currentVersion: 2,
  createdAt: new Date().toISOString()
});
await writeChat(chat, ctx);
await writeState({ activeCharacterId: character.id, activeChatId: chat.id }, ctx);

const result = await handleAction({
  action: "switch-version",
  ajax: "1",
  chatId: chat.id,
  messageId: "assistant-versioned",
  versionIdx: "1"
}, ctx);

assert.equal(result.type, "ajax-ok");
assert.equal(result.data.chatId, chat.id);
assert.equal(result.data.message.id, "assistant-versioned");
assert.equal(result.data.message.content, "第二版");
assert.equal(result.data.message.currentVersion, 1);
assert.equal(result.data.isLastAssistant, true);
assert.equal(result.data.renderContext.character.id, character.id);

const state = await readState(ctx);
assert.equal(state.activeChatId, chat.id);

{
  const settings = await readSettings(ctx);
  await writeSettings({
    ...settings,
    regexRules: [
      { id: "user-clean", name: "clean user", search: "敏感词", replace: "***", scope: "user", priority: 1, enabled: true }
    ]
  }, ctx);

  const sendResult = await handleAction({
    action: "send-message",
    ajax: "1",
    message: "这里有敏感词"
  }, ctx);
  assert.equal(sendResult.type, "ajax-ok");
  assert.equal(sendResult.data.message.content, "这里有***");

  const updatedChat = await getChat(chat.id, ctx);
  assert.equal(updatedChat.messages.at(-1).content, "这里有***");
}

{
  await handleAction({
    action: "add-dialogue-rule",
    ruleName: "防控偶",
    ruleContent: "严禁替玩家做决定。"
  }, ctx);
  let settings = await readSettings(ctx);
  assert.ok(settings.dialogueRules.some((rule) => rule.name === "防控偶" && rule.enabled === true));

  await handleAction({
    action: "import-dialogue-rules",
    rulesJson: JSON.stringify([{ name: "导入规则", content: "保持角色边界。" }])
  }, ctx);
  settings = await readSettings(ctx);
  assert.ok(settings.dialogueRules.some((rule) => rule.name === "导入规则" && rule.enabled === true));

  await handleAction({
    action: "add-regex-rule",
    regexName: "结尾截断",
    regexSearch: "未来.*$",
    regexReplace: "",
    regexScope: "ai",
    regexPriority: "1"
  }, ctx);
  settings = await readSettings(ctx);
  assert.ok(settings.regexRules.some((rule) => rule.name === "结尾截断" && rule.priority === 1));

  await assert.rejects(
    () => handleAction({
      action: "add-regex-rule",
      regexName: "坏正则",
      regexSearch: "("
    }, ctx),
    /Invalid regular expression/
  );
}

// ── delete-message: single chat path ──
{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const ch = await createCharacter({ name: "DelSingle", prompt: "" }, ctx);
  const chat = await createChat(ch, ctx);
  const chatWithMsg = await (await import("../lib/chats.js")).appendMessage(chat, "user", "要被删除的单聊消息", ctx);
  const msgs = chatWithMsg.messages;
  const userMsg = msgs[msgs.length - 1];
  assert.ok(userMsg, "user message exists");

  await writeState({ activeCharacterId: ch.id, activeChatId: chatWithMsg.id, activeMode: "single" }, ctx);

  const r = await handleAction({
    action: "delete-message",
    chatId: chatWithMsg.id,
    messageId: userMsg.id,
    ajax: "1"
  }, ctx);
  assert.equal(r, null, "single delete-message returns null");

  const updated = await getChat(chatWithMsg.id, ctx);
  assert.equal(updated.messages.length, msgs.length - 1, "single message removed");
  assert.ok(!updated.messages.some((m) => m.id === userMsg.id), "single message id gone");

  console.log("  delete-message single: ok");
}

// ── delete-message: room path ──
{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const chA = await createCharacter({ name: "DelRoomA", prompt: "" }, ctx);
  const chB = await createCharacter({ name: "DelRoomB", prompt: "" }, ctx);
  let room = await createRoom({ title: "删除测试", memberIds: [chA.id, chB.id] }, ctx);
  const result = await appendRoomMessage(room, "user", "房间消息要被删", ctx, { speakerId: "__user", speakerName: "你" });
  room = result.room;
  const userMsg = result.message;
  assert.ok(userMsg, "room user message exists");

  await writeState({
    ...(await readState(ctx)),
    currentSession: { type: "room", id: room.id },
    activeMode: "group",
    activeRoomId: room.id,
    activeChatId: null
  }, ctx);

  const r = await handleAction({
    action: "delete-message",
    roomId: room.id,
    messageId: userMsg.id,
    ajax: "1"
  }, ctx);
  assert.equal(r, null, "room delete-message returns null");

  const updated = await getRoom(room.id, ctx);
  assert.equal(updated.messages.length, 0, "room message removed");
  assert.ok(!updated.messages.some((m) => m.id === userMsg.id), "room message id gone");

  console.log("  delete-message room: ok");
}

// ── delete-message: room with both roomId + chatId (兼容性) ──
{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const chA = await createCharacter({ name: "CompatA", prompt: "" }, ctx);
  const chB = await createCharacter({ name: "CompatB", prompt: "" }, ctx);
  let room = await createRoom({ title: "兼容测试", memberIds: [chA.id, chB.id] }, ctx);
  const result = await appendRoomMessage(room, "user", "双字段消息", ctx, { speakerId: "__user", speakerName: "你" });
  room = result.room;
  const userMsg = result.message;

  await writeState({
    ...(await readState(ctx)),
    currentSession: { type: "room", id: room.id },
    activeMode: "group",
    activeRoomId: room.id
  }, ctx);

  // 同时传 roomId + chatId，应当仍按 room 路径执行
  const r = await handleAction({
    action: "delete-message",
    roomId: room.id,
    chatId: "bogus-chat-id",
    messageId: userMsg.id,
    ajax: "1"
  }, ctx);
  assert.equal(r, null, "compat delete-message returns null");

  const updated = await getRoom(room.id, ctx);
  assert.equal(updated.messages.length, 0, "compat room message removed despite chatId");

  console.log("  delete-message room with redundant chatId: ok");
}

// ── edit-message: single chat path ──
{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const ch = await createCharacter({ name: "EditSingle", prompt: "" }, ctx);
  const chat = await createChat(ch, ctx);
  const chatWithMsg = await (await import("../lib/chats.js")).appendMessage(chat, "user", "原单聊消息", ctx);
  const msgs = chatWithMsg.messages;
  const userMsg = msgs[msgs.length - 1];

  await writeState({ activeCharacterId: ch.id, activeChatId: chatWithMsg.id, activeMode: "single" }, ctx);

  const r = await handleAction({
    action: "edit-message",
    chatId: chatWithMsg.id,
    messageId: userMsg.id,
    content: "编辑后的单聊消息",
    ajax: "1"
  }, ctx);
  assert.equal(r, null, "single edit-message returns null");

  const updated = await getChat(chatWithMsg.id, ctx);
  const edited = updated.messages.find((m) => m.id === userMsg.id);
  assert.ok(edited, "edited message exists");
  assert.equal(edited.content, "编辑后的单聊消息", "single message content updated");

  console.log("  edit-message single: ok");
}

// ── edit-message: room path ──
{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const chA = await createCharacter({ name: "EditRoomA", prompt: "" }, ctx);
  const chB = await createCharacter({ name: "EditRoomB", prompt: "" }, ctx);
  let room = await createRoom({ title: "编辑测试", memberIds: [chA.id, chB.id] }, ctx);
  const result = await appendRoomMessage(room, "user", "原房间消息", ctx, { speakerId: "__user", speakerName: "你" });
  room = result.room;
  const userMsg = result.message;

  await writeState({
    ...(await readState(ctx)),
    currentSession: { type: "room", id: room.id },
    activeMode: "group",
    activeRoomId: room.id,
    activeChatId: null
  }, ctx);

  const r = await handleAction({
    action: "edit-message",
    roomId: room.id,
    messageId: userMsg.id,
    content: "编辑后的房间消息",
    ajax: "1"
  }, ctx);
  assert.equal(r, null, "room edit-message returns null");

  const updated = await getRoom(room.id, ctx);
  const edited = updated.messages.find((m) => m.id === userMsg.id);
  assert.ok(edited, "edited room message exists");
  assert.equal(edited.content, "编辑后的房间消息", "room message content updated");

  console.log("  edit-message room: ok");
}

console.log("actions-message tests ok");
