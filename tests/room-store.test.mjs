// P0 tests: room-store — rooms hold messages directly

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {
  createRoom, getRoom, listRooms, deleteRoom, writeRoom,
  appendRoomMessage, replaceRoomMessage, findLastAssistantMessage,
  buildRoomSummary, listRoomSummaries, getRoomMembers, normalizeMemberIds,
  ROOM_UNKNOWN_ASSISTANT_SPEAKER_ID
} from "../lib/rooms.js";
import { createCharacter } from "../lib/characters.js";
import { ensureStore, readJson } from "../lib/store.js";

const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "hana-tavern-room-store-test-"));
const ctx = { dataDir };

await ensureStore(ctx);

// ── setup: create characters for membership tests ──

const charA = await createCharacter({ name: "成员A", prompt: "A 的设定" }, ctx);
const charB = await createCharacter({ name: "成员B", prompt: "B 的设定" }, ctx);

// ── createRoom ──
let room;
{
  room = await createRoom({ title: "测试房间", memberIds: [charA.id, charB.id] }, ctx);

  assert.ok(room.id, "room has id");
  assert.equal(room.name, "测试房间");
  assert.equal(room.currentSpeakerId, charA.id, "currentSpeakerId defaults to first member");
  assert.equal(room.nextSpeakerId, "", "nextSpeakerId defaults to empty until a speaker is called");
  assert.deepEqual(room.memberIds, [charA.id, charB.id]);
  assert.deepEqual(room.messages, [], "new room has empty messages");
  assert.ok(room.createdAt, "has createdAt");
  assert.ok(room.updatedAt, "has updatedAt");

  // summary should exist after writeRoom called by createRoom
  assert.ok(room.summary, "room has summary after create");
  assert.equal(room.summary.id, room.id);
  assert.equal(room.summary.name, "测试房间");
  assert.equal(room.summary.currentSpeakerId, charA.id);
  assert.equal(room.summary.nextSpeakerId, "");
  assert.equal(room.summary.lastMessagePreview, undefined, "empty room has no preview");

  console.log("  createRoom: ok");
}

// ── getRoom ──
{
  const fetched = await getRoom(room.id, ctx);
  assert.ok(fetched, "room fetched by id");
  assert.equal(fetched.id, room.id);
  assert.equal(fetched.name, "测试房间");
  assert.equal(fetched.currentSpeakerId, charA.id);
  assert.equal(fetched.nextSpeakerId, "");

  const missing = await getRoom("nonexistent", ctx);
  assert.equal(missing, null, "nonexistent room returns null");

  console.log("  getRoom: ok");
}

// ── appendRoomMessage ──
{
  const { room: updated, message: msg1 } = await appendRoomMessage(room, "user", "大家好", ctx, {
    speakerId: "__user",
    speakerName: "玩家"
  });

  assert.equal(updated.messages.length, 1);
  assert.equal(msg1.type, "message");
  assert.equal(msg1.role, "user");
  assert.equal(msg1.content, "大家好");
  assert.equal(msg1.speakerId, "__user");
  assert.equal(msg1.speakerName, "玩家");
  assert.ok(msg1.id, "message has id");

  // Second message: assistant
  const { room: updated2, message: msg2 } = await appendRoomMessage(updated, "assistant", "欢迎来到房间！", ctx, {
    speakerId: charA.id,
    speakerName: charA.name
  });

  assert.equal(updated2.messages.length, 2);
  assert.equal(msg2.type, "message");
  assert.equal(msg2.role, "assistant");
  assert.equal(msg2.speakerId, charA.id);
  assert.equal(msg2.speakerName, charA.name);
  assert.equal(msg2.content, "欢迎来到房间！");

  // Verify persisted
  const persisted = await getRoom(room.id, ctx);
  assert.equal(persisted.messages.length, 2);
  assert.equal(persisted.messages[1].content, "欢迎来到房间！");

  // Verify summary updated
  assert.ok(persisted.summary.lastMessagePreview, "summary has preview after messages");
  assert.ok(persisted.summary.lastMessagePreview.includes("欢迎来到房间！"), "preview shows last message");

  room = updated2;

  console.log("  appendRoomMessage: ok");
}

// ── replaceRoomMessage (regenerate) ──
{
  // Replace last assistant message
  const lastMsg = room.messages[room.messages.length - 1];
  assert.equal(lastMsg.role, "assistant");

  const updated = await replaceRoomMessage(room, lastMsg.id, { content: "（新版本）欢迎来到房间！" }, ctx);

  assert.equal(updated.messages.length, room.messages.length, "message count unchanged");
  const replaced = updated.messages[updated.messages.length - 1];
  assert.equal(replaced.type, "message");
  assert.equal(replaced.content, "（新版本）欢迎来到房间！");
  assert.equal(replaced.id, lastMsg.id, "same message id");
  assert.equal(replaced.speakerId, charA.id, "replace preserves explicit speakerId");
  assert.equal(replaced.speakerName, charA.name, "replace preserves explicit speakerName");
  assert.ok(Array.isArray(replaced.allVersions), "room assistant message has allVersions after replace");
  assert.ok(replaced.allVersions.length >= 2, "room assistant message keeps old and new versions");
  assert.equal(replaced.allVersions[replaced.allVersions.length - 1], replaced.content, "latest room version matches content");

  // Verify persisted
  const persisted = await getRoom(room.id, ctx);
  assert.equal(persisted.messages[persisted.messages.length - 1].content, "（新版本）欢迎来到房间！");

  room = updated;

  console.log("  replaceRoomMessage: ok");
}


// ── writeRoom normalizes legacy room messages ──
{
  const legacyRoom = await createRoom({ title: "旧消息规范化", memberIds: [charA.id, charB.id] }, ctx);
  const normalized = await writeRoom({
    ...legacyRoom,
    messages: [
      { id: "legacy-user", role: "user", content: "旧用户消息" },
      { id: "legacy-ai", role: "assistant", content: "旧 AI 消息", speakerName: "历史角色名" }
    ],
    chatSessions: [{
      id: "archived",
      title: "归档",
      messages: [{ id: "archived-ai", role: "assistant", content: "归档 AI" }]
    }]
  }, ctx);

  assert.equal(normalized.messages[0].type, "message");
  assert.equal(normalized.messages[0].speakerId, "__user");
  assert.equal(normalized.messages[0].speakerName, "你");
  assert.equal(normalized.messages[1].type, "message");
  assert.equal(normalized.messages[1].speakerId, ROOM_UNKNOWN_ASSISTANT_SPEAKER_ID);
  assert.equal(normalized.messages[1].speakerName, "历史角色名", "speakerName is preserved but never reverse-mapped to a member id");
  assert.equal(normalized.chatSessions[0].messages[0].speakerId, ROOM_UNKNOWN_ASSISTANT_SPEAKER_ID);
  assert.equal(normalized.chatSessions[0].messages[0].speakerName, "未知角色");

  console.log("  writeRoom message normalization: ok");
}

// ── findLastAssistantMessage ──
{
  const found = findLastAssistantMessage(room);
  assert.ok(found);
  assert.equal(found.index, 1);
  assert.equal(found.message.content, "（新版本）欢迎来到房间！");

  // Before index
  const foundBefore = findLastAssistantMessage(room, 1);
  assert.ok(!foundBefore, "no assistant before index 1 (only user message)");

  // Empty messages
  const emptyRoom = await createRoom({ title: "空房", memberIds: [charA.id] }, ctx);
  const foundEmpty = findLastAssistantMessage(emptyRoom);
  assert.equal(foundEmpty, null, "no assistant in empty room");

  console.log("  findLastAssistantMessage: ok");
}

// ── buildRoomSummary ──
{
  const summary = buildRoomSummary(room);
  assert.equal(summary.id, room.id);
  assert.equal(summary.name, room.name);
  assert.equal(summary.currentSpeakerId, room.currentSpeakerId);
  assert.equal(summary.nextSpeakerId, room.nextSpeakerId);
  assert.deepEqual(summary.memberIds, room.memberIds);
  assert.ok(summary.lastMessagePreview);

  const emptySummary = buildRoomSummary({ id: "x", name: "空", memberIds: [], messages: [], createdAt: "", updatedAt: "" });
  assert.equal(emptySummary.lastMessagePreview, undefined, "empty preview for no messages");

  const legacySummary = buildRoomSummary({
    id: "legacy",
    title: "旧房间",
    memberIds: [charA.id],
    activeSpeakerId: charA.id,
    nextSpeakerId: charB.id,
    messages: [],
    createdAt: "",
    updatedAt: ""
  });
  assert.equal(legacySummary.name, "旧房间", "legacy title maps to summary.name");
  assert.equal(legacySummary.currentSpeakerId, charA.id, "legacy activeSpeakerId maps to currentSpeakerId");
  assert.equal(legacySummary.nextSpeakerId, charB.id);

  console.log("  buildRoomSummary: ok");
}

// ── listRoomSummaries ──
{
  const summaries = await listRoomSummaries(ctx);
  assert.ok(Array.isArray(summaries));
  assert.ok(summaries.length >= 2, "at least 2 rooms exist");

  const found = summaries.find((s) => s.id === room.id);
  assert.ok(found, "room found in summaries");
  assert.ok(found.lastMessagePreview, "summary has preview");

  console.log("  listRoomSummaries: ok");
}

// ── listRooms ──
{
  const rooms = await listRooms(ctx);
  assert.ok(rooms.length >= 2);

  // Rooms sorted by updatedAt descending
  for (let i = 1; i < rooms.length; i++) {
    const prev = rooms[i - 1].updatedAt || "";
    const curr = rooms[i].updatedAt || "";
    assert.ok(prev >= curr || prev === curr, "rooms sorted by updatedAt descending");
  }

  console.log("  listRooms: ok");
}

// ── deleteRoom ──
{
  const temp = await createRoom({ title: "临时", memberIds: [charA.id] }, ctx);
  assert.ok(await getRoom(temp.id, ctx), "temp room exists");

  const deleted = await deleteRoom(temp.id, ctx);
  assert.equal(deleted, true);
  assert.equal(await getRoom(temp.id, ctx), null, "temp room deleted");

  const deleteMissing = await deleteRoom("nonexistent", ctx);
  assert.equal(deleteMissing, false);

  console.log("  deleteRoom: ok");
}

// ── normalizeMemberIds ──
{
  assert.deepEqual(normalizeMemberIds(["a", "b", "a"]), ["a", "b"]);
  assert.deepEqual(normalizeMemberIds("a,b,c"), ["a", "b", "c"]);
  assert.deepEqual(normalizeMemberIds(""), []);
  assert.deepEqual(normalizeMemberIds([]), []);

  console.log("  normalizeMemberIds: ok");
}

// ── getRoomMembers ──
{
  const members = await getRoomMembers(room, ctx);
  assert.equal(members.length, 2);
  assert.ok(members.some((m) => m.id === charA.id));
  assert.ok(members.some((m) => m.id === charB.id));

  console.log("  getRoomMembers: ok");
}

// ── createRoom min member validation ──
{
  try {
    await createRoom({ title: "单人房", memberIds: [] }, ctx);
    assert.fail("should throw for < 1 member");
  } catch (e) {
    assert.ok(e.message.includes("至少需要 1 个成员"));
  }

  console.log("  createRoom validation: ok");
}

console.log("\nroom-store tests ok");
