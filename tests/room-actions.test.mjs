// room-actions.test.mjs — Room backend action coverage
import assert from "node:assert/strict";
import { createTestCtx, withMockFetch, withTempSettings } from "./helpers.mjs";
import { handleAction } from "../routes/actions/index.js";
import { buildRoomReplyMessages } from "../routes/actions/room-actions.js";
import { ensureStore, readState, writeState, writeSettings, readSettings, setSessionUpdate } from "../lib/store.js";
import { createCharacter } from "../lib/characters.js";
import { getRoom, appendRoomMessage, writeRoom } from "../lib/rooms.js";

async function setupRoom(ctx) {
  const charA = await createCharacter({ name: "爱丽丝", prompt: "爱丽丝" }, ctx);
  const charB = await createCharacter({ name: "鲍勃", prompt: "鲍勃" }, ctx);
  const charC = await createCharacter({ name: "查理", prompt: "查理" }, ctx);

  const result = await handleAction({ action: "create-room", memberIds: JSON.stringify([charA.id, charB.id, charC.id]), title: "测试房间", ajax: "1" }, ctx);
  assert.equal(result.type, "ajax-ok", "create-room should succeed");
  return { charA, charB, charC, room: result.data.room };
}

// ── rename-room ──

async function testRenameRoomUpdatesName() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room } = await setupRoom(ctx);

  const result = await handleAction({ action: "rename-room", roomId: room.id, name: "黑猫酒馆", ajax: "1" }, ctx);
  assert.equal(result.type, "ajax-ok");
  assert.equal(result.data.room.name, "黑猫酒馆");

  const updated = await getRoom(room.id, ctx);
  assert.equal(updated.name, "黑猫酒馆");
  assert.equal(updated.summary.name, "黑猫酒馆");
  console.log("  rename-room updates room name: ok");
}

// ── update-room-mode ──

async function testUpdateRoomModeFreeClearsNextSpeaker() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room } = await setupRoom(ctx);

  // Set a nextSpeakerId first
  await handleAction({ action: "set-room-next-speaker", roomId: room.id, speakerId: room.memberIds[0], ajax: "1" }, ctx);

  const result = await handleAction({ action: "update-room-mode", roomId: room.id, mode: "free", ajax: "1" }, ctx);
  assert.equal(result.type, "ajax-ok");
  const updated = await getRoom(room.id, ctx);
  assert.equal(updated.mode, "free");
  assert.equal(updated.nextSpeakerId, null);
  console.log("  update-room-mode free clears nextSpeakerId: ok");
}

async function testUpdateRoomModeCalledClearsNextSpeaker() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room } = await setupRoom(ctx);

  await handleAction({ action: "set-room-next-speaker", roomId: room.id, speakerId: room.memberIds[0], ajax: "1" }, ctx);

  const result = await handleAction({ action: "update-room-mode", roomId: room.id, mode: "called", ajax: "1" }, ctx);
  assert.equal(result.type, "ajax-ok");
  const updated = await getRoom(room.id, ctx);
  assert.equal(updated.mode, "called");
  assert.equal(updated.nextSpeakerId, null);
  console.log("  update-room-mode called clears nextSpeakerId: ok");
}

async function testUpdateRoomModeRoundRobinComputesNext() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room, charA, charB } = await setupRoom(ctx);

  // First set a current speaker
  await handleAction({ action: "set-room-current-speaker", roomId: room.id, speakerId: charA.id, ajax: "1" }, ctx);

  const result = await handleAction({ action: "update-room-mode", roomId: room.id, mode: "round_robin", ajax: "1" }, ctx);
  assert.equal(result.type, "ajax-ok");
  const updated = await getRoom(room.id, ctx);
  assert.equal(updated.mode, "round_robin");
  assert.equal(updated.nextSpeakerId, charB.id); // A → B
  console.log("  update-room-mode round_robin computes nextSpeakerId: ok");
}

async function testUpdateRoomModeRoundRobinWithoutCurrentSpeakerSetsFirstTwo() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room, charA, charB } = await setupRoom(ctx);

  // Clear current speaker
  await handleAction({ action: "set-room-current-speaker", roomId: room.id, speakerId: room.memberIds[0], ajax: "1" }, ctx);

  // Set mode with a non-round-robin first, then switch
  const result = await handleAction({ action: "update-room-mode", roomId: room.id, mode: "round_robin", ajax: "1" }, ctx);
  assert.equal(result.type, "ajax-ok");
  const updated = await getRoom(room.id, ctx);
  assert.equal(updated.mode, "round_robin");
  // Should have currentSpeakerId and nextSpeakerId set
  assert.ok(updated.currentSpeakerId, "currentSpeakerId should be set");
  assert.ok(updated.nextSpeakerId, "nextSpeakerId should be set");
  console.log("  update-room-mode round_robin sets first two when no current: ok");
}

// ── set-room-current-speaker ──

async function testSetCurrentSpeakerUpdates() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room, charA } = await setupRoom(ctx);

  const result = await handleAction({ action: "set-room-current-speaker", roomId: room.id, speakerId: charA.id, ajax: "1" }, ctx);
  assert.equal(result.type, "ajax-ok");
  const updated = await getRoom(room.id, ctx);
  assert.equal(updated.currentSpeakerId, charA.id);
  console.log("  set-room-current-speaker updates currentSpeakerId: ok");
}

async function testSetCurrentSpeakerRejectsNonMember() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room } = await setupRoom(ctx);

  try {
    await handleAction({ action: "set-room-current-speaker", roomId: room.id, speakerId: "nonexistent-id" }, ctx);
    assert.fail("Should have thrown");
  } catch (e) {
    assert.ok(e.message.includes("不属于房间成员"), e.message);
  }
  console.log("  set-room-current-speaker rejects non-member: ok");
}

// ── set-room-next-speaker ──

async function testSetNextSpeakerUpdates() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room, charA } = await setupRoom(ctx);

  const result = await handleAction({ action: "set-room-next-speaker", roomId: room.id, speakerId: charA.id, ajax: "1" }, ctx);
  assert.equal(result.type, "ajax-ok");
  const updated = await getRoom(room.id, ctx);
  assert.equal(updated.nextSpeakerId, charA.id);
  console.log("  set-room-next-speaker updates nextSpeakerId: ok");
}

async function testSetNextSpeakerAllowsClear() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room } = await setupRoom(ctx);

  // Set first
  await handleAction({ action: "set-room-next-speaker", roomId: room.id, speakerId: room.memberIds[0], ajax: "1" }, ctx);

  // Clear
  const result = await handleAction({ action: "set-room-next-speaker", roomId: room.id, speakerId: "", ajax: "1" }, ctx);
  assert.equal(result.type, "ajax-ok");
  const updated = await getRoom(room.id, ctx);
  assert.equal(updated.nextSpeakerId, null);
  console.log("  set-room-next-speaker allows clear: ok");
}

async function testSetNextSpeakerRejectsNonMember() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room } = await setupRoom(ctx);

  try {
    await handleAction({ action: "set-room-next-speaker", roomId: room.id, speakerId: "nonexistent-id" }, ctx);
    assert.fail("Should have thrown");
  } catch (e) {
    assert.ok(e.message.includes("不属于房间成员"), e.message);
  }
  console.log("  set-room-next-speaker rejects non-member: ok");
}


async function testToggleRoomMemberMutedExcludesFromRoundRobin() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room, charA, charB, charC } = await setupRoom(ctx);

  await handleAction({ action: "set-room-current-speaker", roomId: room.id, speakerId: charA.id, ajax: "1" }, ctx);
  await handleAction({ action: "update-room-mode", roomId: room.id, mode: "round_robin", ajax: "1" }, ctx);

  const result = await handleAction({ action: "toggle-room-member-muted", roomId: room.id, characterId: charB.id, ajax: "1" }, ctx);
  assert.equal(result.type, "ajax-ok");
  const updated = await getRoom(room.id, ctx);
  assert.deepEqual(updated.mutedMemberIds, [charB.id]);
  assert.equal(updated.currentSpeakerId, charA.id);
  assert.equal(updated.nextSpeakerId, charC.id, "muted member should be skipped as next speaker");
  console.log("  toggle-room-member-muted skips round_robin next: ok");
}

async function testSetCurrentSpeakerUnmutesForcedSpeaker() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room, charB } = await setupRoom(ctx);

  await handleAction({ action: "toggle-room-member-muted", roomId: room.id, characterId: charB.id, ajax: "1" }, ctx);
  await handleAction({ action: "set-room-current-speaker", roomId: room.id, speakerId: charB.id, ajax: "1" }, ctx);

  const updated = await getRoom(room.id, ctx);
  assert.equal(updated.currentSpeakerId, charB.id);
  assert.equal((updated.mutedMemberIds || []).includes(charB.id), false, "force/current selection should wake the speaker");
  console.log("  set-room-current-speaker wakes muted speaker: ok");
}

// ── send-room-message ──

async function testSendRoomMessageAppendsUserMessage() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room, charA } = await setupRoom(ctx);

  // Set currentSpeakerId
  await handleAction({ action: "set-room-current-speaker", roomId: room.id, speakerId: charA.id, ajax: "1" }, ctx);

  const result = await handleAction({ action: "send-room-message", message: "大家好", ajax: "1" }, ctx);
  assert.equal(result.type, "ajax-ok", "send-room-message should succeed");
  assert.ok(result.data.message, "should return a message");
  assert.equal(result.data.message.content, "大家好", "message content preserved");
  assert.equal(result.data.message.role, "user", "message role is user");
  assert.ok(result.data.renderContext, "should return renderContext");

  const updated = await getRoom(room.id, ctx);
  assert.equal(updated.messages.length, 1, "room should have 1 message");
  assert.equal(updated.messages[0].content, "大家好", "room stores message content");
  console.log("  send-room-message appends user message: ok");
}

async function testSendRoomMessageRejectsNoCurrentSpeaker() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room } = await setupRoom(ctx);

  // Explicitly clear currentSpeakerId
  await handleAction({ action: "set-room-current-speaker", roomId: room.id, speakerId: room.memberIds[0], ajax: "1" }, ctx);
  // Force clear by writing to store directly
  const { writeRoom } = await import("../lib/rooms.js");
  const cleared = await writeRoom({
    ...(await getRoom(room.id, ctx)),
    currentSpeakerId: "",
    activeSpeakerId: ""
  }, ctx);

  try {
    await handleAction({ action: "send-room-message", message: "hi", ajax: "1" }, ctx);
    assert.fail("Should have thrown");
  } catch (e) {
    assert.ok(e.message.includes("未选择当前发言人"), e.message);
  }
  console.log("  send-room-message rejects no currentSpeaker: ok");
}

async function testSendRoomMessageRejectsNonMemberSpeaker() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room } = await setupRoom(ctx);

  // Set currentSpeaker to non-member
  const { writeRoom } = await import("../lib/rooms.js");
  await writeRoom({
    ...(await getRoom(room.id, ctx)),
    currentSpeakerId: "bogus-id"
  }, ctx);

  try {
    await handleAction({ action: "send-room-message", message: "hi", ajax: "1" }, ctx);
    assert.fail("Should have thrown");
  } catch (e) {
    assert.ok(e.message.includes("当前发言人不是房间成员"), e.message);
  }
  console.log("  send-room-message rejects non-member speaker: ok");
}

// ── generate-room-reply uses currentSpeakerId ──

async function testGenerateRoomReplyUsesCurrentSpeaker() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room, charA } = await setupRoom(ctx);

  // Set currentSpeakerId
  await handleAction({ action: "set-room-current-speaker", roomId: room.id, speakerId: charA.id, ajax: "1" }, ctx);

  // Add a user message first
  await handleAction({ action: "send-room-message", message: "测试消息", ajax: "1" }, ctx);

  await withTempSettings(ctx, { baseUrl: "https://example.test/v1/", apiKey: "", model: "demo" }, async () => {
    await withMockFetch(async () => new Response(JSON.stringify({
      choices: [{ message: { content: "这是爱丽丝的回复。" } }]
    }), { status: 200, headers: { "content-type": "application/json" } }), async () => {
      const result = await handleAction({ action: "generate-room-reply", ajax: "1" }, ctx);
      assert.equal(result.type, "ajax-ok", "generate-room-reply should succeed");
      assert.ok(result.data.message, "should return a message");
      assert.equal(result.data.message.role, "assistant", "reply is assistant role");
      assert.equal(result.data.message.speakerId, charA.id, "reply speaker is currentSpeaker");
      assert.ok(result.data.renderContext, "should return renderContext");

      const updated = await getRoom(room.id, ctx);
      assert.equal(updated.messages.length, 2, "room has user + assistant");
    });
  });
  console.log("  generate-room-reply uses currentSpeakerId: ok");
}

async function testGenerateRoomReplyFallsBackWhenCurrentSpeakerMissing() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room, charA } = await setupRoom(ctx);

  // Add a user message first (needed to pass empty-room check)
  await handleAction({ action: "set-room-current-speaker", roomId: room.id, speakerId: room.memberIds[0], ajax: "1" }, ctx);
  await handleAction({ action: "send-room-message", message: "hi", ajax: "1" }, ctx);

  // Clear currentSpeakerId: P1.2 fallback should recover to a valid member.
  const { writeRoom } = await import("../lib/rooms.js");
  await writeRoom({
    ...(await getRoom(room.id, ctx)),
    currentSpeakerId: "",
    activeSpeakerId: ""
  }, ctx);

  await withTempSettings(ctx, { baseUrl: "https://example.test/v1/", apiKey: "", model: "demo-fallback" }, async () => {
    await withMockFetch(async () => new Response(JSON.stringify({
      choices: [{ message: { content: "fallback reply" } }]
    }), { status: 200, headers: { "content-type": "application/json" } }), async () => {
      const result = await handleAction({ action: "generate-room-reply", ajax: "1" }, ctx);
      assert.equal(result.type, "ajax-ok");
      assert.equal(result.data.message.speakerId, charA.id, "missing currentSpeaker falls back to first valid member");

      const updated = await getRoom(room.id, ctx);
      assert.equal(updated.currentSpeakerId, charA.id, "room currentSpeakerId is repaired");
    });
  });
  console.log("  generate-room-reply falls back when currentSpeaker missing: ok");
}

async function testBuildRoomReplyMessagesUsesRoomContextAndRecentWindow() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room, charA, charB, charC } = await setupRoom(ctx);

  let current = await writeRoom({
    ...(await getRoom(room.id, ctx)),
    name: "黑猫酒馆",
    contextMemory: {
      storySummary: "旧房间概要：众人在酒馆发现密信。",
      characterMemories: {
        [charB.id]: "鲍勃已经答应替用户保守秘密。"
      }
    }
  }, ctx);

  for (let i = 1; i <= 8; i += 1) {
    current = (await appendRoomMessage(
      current,
      i % 2 ? "user" : "assistant",
      `房间窗口消息${i}`,
      ctx,
      i % 2
        ? { speakerId: "__user", speakerName: "星殇" }
        : { speakerId: charA.id, speakerName: charA.name }
    )).room;
  }

  const messages = buildRoomReplyMessages(current, charB, [charA, charB, charC], {
    recentMessageLimit: 4,
    memoryLength: 9999,
    globalMemory: "全局长效记忆：默认保持中文沉浸式叙事。"
  });

  const system = messages[0].content;
  const history = messages[1].content;

  assert.ok(system.includes("当前房间: 黑猫酒馆"), "room prompt should use the real room name");
  assert.ok(system.includes("当前发言人: 鲍勃"), "room prompt should explicitly name the current speaker");
  assert.ok(system.includes("其他成员") && system.includes("- 爱丽丝") && system.includes("- 查理"), "room prompt should list other members");
  assert.ok(system.includes("房间 contextMemory.storySummary") && system.includes("众人在酒馆发现密信"), "room storySummary should be injected");
  assert.ok(system.includes("默认保持中文沉浸式叙事"), "settings.globalMemory should be injected");
  assert.ok(system.includes("当前发言人的 characterMemory") && system.includes("鲍勃已经答应替用户保守秘密"), "room characterMemory for target speaker should be injected");
  assert.ok(system.includes("当前发言人的角色卡 / 行为设定"), "room prompt should label the target speaker card section");
  assert.ok(system.includes("不要替其他房间成员发言"), "room prompt should forbid simulating the whole room");
  assert.ok(history.includes("最近房间消息（格式：发言人"), "room history should document speakerName-preserving format");
  assert.ok(!history.includes("房间窗口消息1"), "old room messages should be cropped from prompt history");
  assert.ok(!history.includes("房间窗口消息4"), "messages before recentMessageLimit should be cropped");
  assert.ok(history.includes("房间窗口消息5"), "recent window should keep the oldest retained message");
  assert.ok(history.includes("房间窗口消息8"), "recent window should keep the latest message");
  console.log("  buildRoomReplyMessages uses room context + recent window: ok");
}

// ── Round-robin speaker advancement ──

async function testRRValidOldNextAdvances() {
  // 1. round_robin, oldNext合法 → currentSpeakerId推进为oldNext
  // 2. nextSpeakerId推进为新current的下一位
  // 9. ajax返回的room状态反映推进
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room, charA, charB } = await setupRoom(ctx);

  await handleAction({ action: "set-room-current-speaker", roomId: room.id, speakerId: charA.id, ajax: "1" }, ctx);
  await handleAction({ action: "update-room-mode", roomId: room.id, mode: "round_robin", ajax: "1" }, ctx);
  await handleAction({ action: "send-room-message", message: "测试", ajax: "1" }, ctx);

  const roomBefore = await getRoom(room.id, ctx);
  assert.equal(roomBefore.currentSpeakerId, charA.id, "current=A before generation");
  assert.equal(roomBefore.nextSpeakerId, charB.id, "next=B before generation");
  assert.equal(roomBefore.mode, "round_robin");

  await withTempSettings(ctx, { baseUrl: "https://example.test/v1/", apiKey: "", model: "demo-rr" }, async () => {
    await withMockFetch(async () => new Response(JSON.stringify({
      choices: [{ message: { content: "A的回复。" } }]
    }), { status: 200, headers: { "content-type": "application/json" } }), async () => {
      const result = await handleAction({ action: "generate-room-reply", ajax: "1" }, ctx);
      assert.equal(result.type, "ajax-ok");

      // 1. currentSpeakerId → oldNext (B)
      const roomAfter = await getRoom(room.id, ctx);
      assert.equal(roomAfter.currentSpeakerId, charB.id, "current advances to B (oldNext)");

      // 2. nextSpeakerId → member after B (C, index 2)
      assert.equal(roomAfter.nextSpeakerId, room.memberIds[2], "next advances to C (after new current)");

      // 9. ajax data中room状态反映推进
      const data = result.data;
      assert.equal(data.roomId, room.id);
      // renderContext的activeSpeakerId应为新current
      assert.ok(data.renderContext, "has renderContext");
      assert.equal(data.renderContext.activeSpeakerId, charB.id, "renderContext shows advanced speaker");
    });
  });
  console.log("  generate-room-reply round_robin advances current→oldNext: ok");
}

async function testRROldNextEmptyFallsBack() {
  // 3. round_robin, nextSpeakerId为空 → 用oldCurrent的下一位
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room, charA, charB } = await setupRoom(ctx);

  await handleAction({ action: "set-room-current-speaker", roomId: room.id, speakerId: charA.id, ajax: "1" }, ctx);
  await handleAction({ action: "update-room-mode", roomId: room.id, mode: "round_robin", ajax: "1" }, ctx);
  // Clear nextSpeakerId
  await handleAction({ action: "set-room-next-speaker", roomId: room.id, speakerId: "", ajax: "1" }, ctx);
  await handleAction({ action: "send-room-message", message: "测试", ajax: "1" }, ctx);

  const roomBefore = await getRoom(room.id, ctx);
  assert.equal(roomBefore.nextSpeakerId, null, "next is null before generation");

  await withTempSettings(ctx, { baseUrl: "https://example.test/v1/", apiKey: "", model: "demo-rr" }, async () => {
    await withMockFetch(async () => new Response(JSON.stringify({
      choices: [{ message: { content: "A的回复。" } }]
    }), { status: 200, headers: { "content-type": "application/json" } }), async () => {
      await handleAction({ action: "generate-room-reply", ajax: "1" }, ctx);

      const roomAfter = await getRoom(room.id, ctx);
      // oldNext为空 → fallback: oldCurrent(A)的下一位是B
      assert.equal(roomAfter.currentSpeakerId, charB.id, "current falls back to A's next (B)");
      assert.equal(roomAfter.nextSpeakerId, room.memberIds[2], "next is C");
    });
  });
  console.log("  generate-room-reply round_robin empty oldNext falls back: ok");
}

async function testRROldNextInvalidFallsBack() {
  // 4. round_robin, oldNext非成员 → 用oldCurrent的下一位
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room, charA, charB } = await setupRoom(ctx);

  await handleAction({ action: "set-room-current-speaker", roomId: room.id, speakerId: charA.id, ajax: "1" }, ctx);
  await handleAction({ action: "update-room-mode", roomId: room.id, mode: "round_robin", ajax: "1" }, ctx);
  // Set next to invalid id
  const { writeRoom } = await import("../lib/rooms.js");
  await writeRoom({
    ...(await getRoom(room.id, ctx)),
    nextSpeakerId: "bogus-id"
  }, ctx);
  await handleAction({ action: "send-room-message", message: "测试", ajax: "1" }, ctx);

  const roomBefore = await getRoom(room.id, ctx);
  assert.equal(roomBefore.nextSpeakerId, "bogus-id", "next is an invalid id");

  await withTempSettings(ctx, { baseUrl: "https://example.test/v1/", apiKey: "", model: "demo-rr" }, async () => {
    await withMockFetch(async () => new Response(JSON.stringify({
      choices: [{ message: { content: "A的回复。" } }]
    }), { status: 200, headers: { "content-type": "application/json" } }), async () => {
      await handleAction({ action: "generate-room-reply", ajax: "1" }, ctx);

      const roomAfter = await getRoom(room.id, ctx);
      // bogus-id不是成员 → fallback: oldCurrent(A)的下一位是B
      assert.equal(roomAfter.currentSpeakerId, charB.id, "current skips bogus id, falls to B");
      assert.equal(roomAfter.nextSpeakerId, room.memberIds[2], "next is C");
      // 确保bogus-id没有被写入
      assert.notEqual(roomAfter.currentSpeakerId, "bogus-id");
    });
  });
  console.log("  generate-room-reply round_robin invalid oldNext falls back: ok");
}

async function testRRFreeNoAdvance() {
  // 5. free模式下generate-room-reply不推进
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room, charA } = await setupRoom(ctx);

  await handleAction({ action: "set-room-current-speaker", roomId: room.id, speakerId: charA.id, ajax: "1" }, ctx);
  await handleAction({ action: "update-room-mode", roomId: room.id, mode: "free", ajax: "1" }, ctx);
  await handleAction({ action: "send-room-message", message: "测试", ajax: "1" }, ctx);

  await withTempSettings(ctx, { baseUrl: "https://example.test/v1/", apiKey: "", model: "demo-free" }, async () => {
    await withMockFetch(async () => new Response(JSON.stringify({
      choices: [{ message: { content: "A回复。" } }]
    }), { status: 200, headers: { "content-type": "application/json" } }), async () => {
      const roomBefore = await getRoom(room.id, ctx);
      const oldCurrent = roomBefore.currentSpeakerId;

      await handleAction({ action: "generate-room-reply", ajax: "1" }, ctx);

      const roomAfter = await getRoom(room.id, ctx);
      assert.equal(roomAfter.currentSpeakerId, oldCurrent, "free: currentSpeakerId unchanged");
      assert.equal(roomAfter.nextSpeakerId, null, "free: nextSpeakerId stays null");
    });
  });
  console.log("  generate-room-reply free mode does not advance: ok");
}

async function testRRCalledNoAdvance() {
  // 6. called模式下generate-room-reply不推进
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room, charA } = await setupRoom(ctx);

  await handleAction({ action: "set-room-current-speaker", roomId: room.id, speakerId: charA.id, ajax: "1" }, ctx);
  await handleAction({ action: "update-room-mode", roomId: room.id, mode: "called", ajax: "1" }, ctx);
  await handleAction({ action: "send-room-message", message: "测试", ajax: "1" }, ctx);

  await withTempSettings(ctx, { baseUrl: "https://example.test/v1/", apiKey: "", model: "demo-called" }, async () => {
    await withMockFetch(async () => new Response(JSON.stringify({
      choices: [{ message: { content: "A回复。" } }]
    }), { status: 200, headers: { "content-type": "application/json" } }), async () => {
      const roomBefore = await getRoom(room.id, ctx);
      const oldCurrent = roomBefore.currentSpeakerId;

      await handleAction({ action: "generate-room-reply", ajax: "1" }, ctx);

      const roomAfter = await getRoom(room.id, ctx);
      assert.equal(roomAfter.currentSpeakerId, oldCurrent, "called: currentSpeakerId unchanged");
      assert.equal(roomAfter.nextSpeakerId, null, "called: nextSpeakerId stays null");
    });
  });
  console.log("  generate-room-reply called mode does not advance: ok");
}

async function testRRFailureNoAdvance() {
  // 7. API失败时不推进
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room, charA } = await setupRoom(ctx);

  await handleAction({ action: "set-room-current-speaker", roomId: room.id, speakerId: charA.id, ajax: "1" }, ctx);
  await handleAction({ action: "update-room-mode", roomId: room.id, mode: "round_robin", ajax: "1" }, ctx);
  await handleAction({ action: "send-room-message", message: "测试", ajax: "1" }, ctx);

  const roomBefore = await getRoom(room.id, ctx);
  const oldCurrent = roomBefore.currentSpeakerId;
  const oldNext = roomBefore.nextSpeakerId;

  await withTempSettings(ctx, { baseUrl: "https://example.test/v1/", apiKey: "", model: "demo-fail" }, async () => {
    await withMockFetch(async () => {
      throw new Error("API connection failed");
    }, async () => {
      try {
        await handleAction({ action: "generate-room-reply", ajax: "1" }, ctx);
        assert.fail("Should have thrown on API failure");
      } catch (e) {
        assert.ok(e, "expected error");
      }
    });
  });

  const roomAfter = await getRoom(room.id, ctx);
  assert.equal(roomAfter.currentSpeakerId, oldCurrent, "failure: currentSpeakerId unchanged");
  assert.equal(roomAfter.nextSpeakerId, oldNext, "failure: nextSpeakerId unchanged");
  console.log("  generate-room-reply API failure does not advance: ok");
}

async function testRRSingleMemberRoom() {
  // 8. 单人房：getNextMemberId([A], A) → A
  // 通过 writeRoom 直接创建单人房（action 层限制最少 2 人）
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { writeRoom, getRoom } = await import("../lib/rooms.js");
  const charA = await createCharacter({ name: "单人", prompt: "一人" }, ctx);

  const room = await writeRoom({
    id: "single-room-test",
    name: "单人房",
    memberIds: [charA.id],
    mode: "round_robin",
    currentSpeakerId: charA.id,
    nextSpeakerId: charA.id,
    messages: [{ id: "m1", role: "user", content: "测试", speakerId: "__user" }],
    createdAt: new Date().toISOString()
  }, ctx);

  await handleAction({ action: "select-room", roomId: room.id, ajax: "1" }, ctx);

  await withTempSettings(ctx, { baseUrl: "https://example.test/v1/", apiKey: "", model: "demo-solo" }, async () => {
    await withMockFetch(async () => new Response(JSON.stringify({
      choices: [{ message: { content: "单人回复。" } }]
    }), { status: 200, headers: { "content-type": "application/json" } }), async () => {
      await handleAction({ action: "generate-room-reply", ajax: "1" }, ctx);

      const roomAfter = await getRoom(room.id, ctx);
      assert.equal(roomAfter.currentSpeakerId, charA.id, "single room: current stays A");
      // getNextMemberId([A], A) returns A（单人环绕自身）
      assert.equal(roomAfter.nextSpeakerId, charA.id, "single room: next is A (wraps to self)");
    });
  });
  console.log("  generate-room-reply round_robin single member: ok");
}

async function testRRFullRotation() {
  // 轮转：A→B→C→A
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room, charA, charB, charC } = await setupRoom(ctx);

  await handleAction({ action: "set-room-current-speaker", roomId: room.id, speakerId: charA.id, ajax: "1" }, ctx);
  await handleAction({ action: "update-room-mode", roomId: room.id, mode: "round_robin", ajax: "1" }, ctx);
  await handleAction({ action: "send-room-message", message: "测试", ajax: "1" }, ctx);

  const mockReply = async (ctx) => {
    await withTempSettings(ctx, { baseUrl: "https://example.test/v1/", apiKey: "", model: "demo-rot" }, async () => {
      await withMockFetch(async () => new Response(JSON.stringify({
        choices: [{ message: { content: "回复。" } }]
      }), { status: 200, headers: { "content-type": "application/json" } }), async () => {
        await handleAction({ action: "generate-room-reply", ajax: "1" }, ctx);
      });
    });
  };

  // A speaks → B becomes current
  await mockReply(ctx);
  assert.equal((await getRoom(room.id, ctx)).currentSpeakerId, charB.id, "after A, current=B");

  // B speaks → C becomes current
  await mockReply(ctx);
  assert.equal((await getRoom(room.id, ctx)).currentSpeakerId, charC.id, "after B, current=C");

  // C speaks → A becomes current
  await mockReply(ctx);
  assert.equal((await getRoom(room.id, ctx)).currentSpeakerId, charA.id, "after C, current=A (wraps around)");

  console.log("  generate-room-reply round_robin full rotation A→B→C→A: ok");
}


// ── Room chat history windows ──

async function testNewRoomChatArchivesCurrentMessages() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room } = await setupRoom(ctx);

  await handleAction({ action: "send-room-message", message: "第一幕旧房间消息", ajax: "1" }, ctx);
  const before = await getRoom(room.id, ctx);
  await writeRoom({
    ...before,
    contextMemory: { storySummary: "第一幕概要" }
  }, ctx);

  const result = await handleAction({ action: "new-room-chat", roomId: room.id, ajax: "1" }, ctx);
  assert.equal(result.type, "ajax-ok");
  assert.ok(result.data.archivedRoomChat, "new-room-chat returns archived room chat");

  const updated = await getRoom(room.id, ctx);
  assert.equal(updated.messages.length, 0, "active room window starts empty");
  assert.equal(updated.contextMemory.storySummary, undefined, "active context memory is reset");
  assert.equal(updated.chatSessions.length, 1, "previous room window is archived");
  assert.equal(updated.chatSessions[0].messages[0].content, "第一幕旧房间消息");
  assert.equal(updated.chatSessions[0].contextMemory.storySummary, "第一幕概要");
  console.log("  new-room-chat archives current room messages: ok");
}

async function testSelectRoomChatRestoresArchivedWindow() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room } = await setupRoom(ctx);

  await handleAction({ action: "send-room-message", message: "第一幕旧房间消息", ajax: "1" }, ctx);
  await handleAction({ action: "new-room-chat", roomId: room.id, ajax: "1" }, ctx);
  await handleAction({ action: "send-room-message", message: "第二幕当前房间消息", ajax: "1" }, ctx);

  const withArchive = await getRoom(room.id, ctx);
  const archivedId = withArchive.chatSessions[0].id;
  const result = await handleAction({ action: "select-room-chat", roomId: room.id, roomChatId: archivedId, ajax: "1" }, ctx);
  assert.equal(result.type, "ajax-ok");

  const restored = await getRoom(room.id, ctx);
  assert.equal(restored.messages.length, 1);
  assert.equal(restored.messages[0].content, "第一幕旧房间消息");
  assert.equal(restored.chatSessions.length, 1, "current window is archived before restoring old one");
  assert.equal(restored.chatSessions[0].messages[0].content, "第二幕当前房间消息");
  const state = await readState(ctx);
  assert.equal(state.currentSession.type, "room");
  assert.equal(state.activeRoomId, room.id);
  console.log("  select-room-chat restores archived room window: ok");
}

// ── Member management tests ──

async function testRoomChatActionsUseCurrentSessionFallback() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room } = await setupRoom(ctx);

  await handleAction({ action: "send-room-message", message: "currentSession fallback old room message", ajax: "1" }, ctx);
  await writeState({ currentSession: { type: "room", id: room.id }, activeMode: "single", activeRoomId: null }, ctx);

  const archiveResult = await handleAction({ action: "new-room-chat", ajax: "1" }, ctx);
  assert.equal(archiveResult.type, "ajax-ok");
  const archivedRoom = await getRoom(room.id, ctx);
  assert.equal(archivedRoom.messages.length, 0);
  assert.equal(archivedRoom.chatSessions.length, 1);

  const archivedId = archivedRoom.chatSessions[0].id;
  await writeState({ currentSession: { type: "room", id: room.id }, activeMode: "single", activeRoomId: null }, ctx);
  const restoreResult = await handleAction({ action: "select-room-chat", roomChatId: archivedId, ajax: "1" }, ctx);
  assert.equal(restoreResult.type, "ajax-ok");
  const restored = await getRoom(room.id, ctx);
  assert.equal(restored.messages[0].content, "currentSession fallback old room message");
  const state = await readState(ctx);
  assert.equal(state.currentSession.type, "room");
  assert.equal(state.activeRoomId, room.id);
  console.log("  room chat actions use currentSession fallback: ok");
}

async function testAddMemberAppendsToMemberIds() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room, charA, charB } = await setupRoom(ctx);

  const charD = await createCharacter({ name: "戴安", prompt: "戴安" }, ctx);

  const result = await handleAction({ action: "add-room-member", roomId: room.id, characterId: charD.id, ajax: "1" }, ctx);
  assert.equal(result.type, "ajax-ok");

  const updated = await getRoom(room.id, ctx);
  assert.ok(updated.memberIds.includes(charD.id), "charD added to memberIds");
  assert.equal(updated.memberIds.length, 4, "now 4 members");
  assert.equal(updated.memberIds[3], charD.id, "charD at index 3");
  console.log("  add-room-member appends to memberIds: ok");
}

async function testAddMemberRejectsNonexistentCharacter() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room } = await setupRoom(ctx);

  try {
    await handleAction({ action: "add-room-member", roomId: room.id, characterId: "nonexistent-id" }, ctx);
    assert.fail("Should have thrown");
  } catch (e) {
    assert.ok(e.message.includes("角色不存在"), e.message);
  }
  console.log("  add-room-member rejects nonexistent character: ok");
}

async function testAddMemberIdempotentNoDuplicate() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room, charA } = await setupRoom(ctx);
  const originalCount = (await getRoom(room.id, ctx)).memberIds.length;

  const result = await handleAction({ action: "add-room-member", roomId: room.id, characterId: charA.id, ajax: "1" }, ctx);
  assert.equal(result.type, "ajax-ok");

  const updated = await getRoom(room.id, ctx);
  assert.equal(updated.memberIds.length, originalCount, "no duplicate member added");
  const uniqueIds = [...new Set(updated.memberIds)];
  assert.equal(uniqueIds.length, updated.memberIds.length, "memberIds has no duplicates");
  console.log("  add-room-member idempotent no duplicate: ok");
}

async function testAddFirstMemberSetsCurrentSpeaker() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "开荒角色", prompt: "" }, ctx);

  const { writeRoom: wr, getRoom: gr } = await import("../lib/rooms.js");
  const emptyRoom = await wr({
    id: "empty-member-test",
    name: "空房间",
    memberIds: [],
    mode: "free",
    currentSpeakerId: null,
    nextSpeakerId: null,
    messages: [],
    createdAt: new Date().toISOString()
  }, ctx);
  await writeState({
    ...(await readState(ctx)),
    ...setSessionUpdate({ type: "room", id: emptyRoom.id })
  }, ctx);

  const result = await handleAction({ action: "add-room-member", roomId: emptyRoom.id, characterId: charA.id, ajax: "1" }, ctx);
  assert.equal(result.type, "ajax-ok");

  const updated = await gr(emptyRoom.id, ctx);
  assert.equal(updated.memberIds.length, 1);
  assert.equal(updated.currentSpeakerId, charA.id, "first member becomes currentSpeaker");
  assert.equal(updated.nextSpeakerId, null, "free mode: nextSpeakerId is null");
  console.log("  add-room-member first member sets currentSpeaker: ok");
}

async function testAddFirstMemberRoundRobinSetsNext() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "单轮角色", prompt: "" }, ctx);

  const { writeRoom: wr, getRoom: gr } = await import("../lib/rooms.js");
  const emptyRoom = await wr({
    id: "empty-rr-test",
    name: "空RR",
    memberIds: [],
    mode: "round_robin",
    currentSpeakerId: null,
    nextSpeakerId: null,
    messages: [],
    createdAt: new Date().toISOString()
  }, ctx);
  await writeState({
    ...(await readState(ctx)),
    ...setSessionUpdate({ type: "room", id: emptyRoom.id })
  }, ctx);

  const result = await handleAction({ action: "add-room-member", roomId: emptyRoom.id, characterId: charA.id, ajax: "1" }, ctx);
  assert.equal(result.type, "ajax-ok");

  const updated = await gr(emptyRoom.id, ctx);
  assert.equal(updated.memberIds.length, 1);
  assert.equal(updated.currentSpeakerId, charA.id, "first member is current");
  assert.equal(updated.nextSpeakerId, charA.id, "round_robin single: next = self (wraps)");
  console.log("  add-room-member round_robin first member next=current: ok");
}

async function testAddToNonEmptyDoesNotChangeCurrent() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room, charA } = await setupRoom(ctx);

  await handleAction({ action: "set-room-current-speaker", roomId: room.id, speakerId: charA.id, ajax: "1" }, ctx);

  const charD = await createCharacter({ name: "新成员", prompt: "" }, ctx);
  await handleAction({ action: "add-room-member", roomId: room.id, characterId: charD.id, ajax: "1" }, ctx);

  const updated = await getRoom(room.id, ctx);
  assert.equal(updated.currentSpeakerId, charA.id, "currentSpeakerId unchanged");
  console.log("  add-room-member non-empty does not change currentSpeaker: ok");
}

async function testAddToRoundRobinFixesInvalidNext() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room, charA } = await setupRoom(ctx);

  await handleAction({ action: "set-room-current-speaker", roomId: room.id, speakerId: charA.id, ajax: "1" }, ctx);
  await handleAction({ action: "update-room-mode", roomId: room.id, mode: "round_robin", ajax: "1" }, ctx);
  await handleAction({ action: "set-room-next-speaker", roomId: room.id, speakerId: "", ajax: "1" }, ctx);

  const charD = await createCharacter({ name: "新角色", prompt: "" }, ctx);
  await handleAction({ action: "add-room-member", roomId: room.id, characterId: charD.id, ajax: "1" }, ctx);

  const updated = await getRoom(room.id, ctx);
  assert.ok(updated.nextSpeakerId, "nextSpeakerId recalculated after add");
  assert.ok(updated.memberIds.includes(updated.nextSpeakerId), "nextSpeakerId is a member");
  console.log("  add-room-member round_robin fixes invalid nextSpeakerId: ok");
}

async function testRemoveMemberRemovesFromMemberIds() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room, charA } = await setupRoom(ctx);
  const before = await getRoom(room.id, ctx);
  const count = before.memberIds.length;

  const result = await handleAction({ action: "remove-room-member", roomId: room.id, characterId: charA.id, ajax: "1" }, ctx);
  assert.equal(result.type, "ajax-ok");

  const updated = await getRoom(room.id, ctx);
  assert.ok(!updated.memberIds.includes(charA.id), "charA removed from memberIds");
  assert.equal(updated.memberIds.length, count - 1, "member count reduced");
  console.log("  remove-room-member removes from memberIds: ok");
}

async function testRemoveMemberIdempotentForNonMember() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room } = await setupRoom(ctx);
  const before = await getRoom(room.id, ctx);

  const result = await handleAction({ action: "remove-room-member", roomId: room.id, characterId: "nonexistent", ajax: "1" }, ctx);
  assert.equal(result.type, "ajax-ok");

  const updated = await getRoom(room.id, ctx);
  assert.equal(updated.memberIds.length, before.memberIds.length, "member count unchanged");
  assert.equal(updated.currentSpeakerId, before.currentSpeakerId, "currentSpeakerId unchanged");
  assert.equal(updated.nextSpeakerId, before.nextSpeakerId, "nextSpeakerId unchanged");
  console.log("  remove-room-member idempotent for non-member: ok");
}

async function testRemoveCurrentSpeakerFallsBack() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room, charA, charB } = await setupRoom(ctx);

  await handleAction({ action: "set-room-current-speaker", roomId: room.id, speakerId: charA.id, ajax: "1" }, ctx);
  await handleAction({ action: "remove-room-member", roomId: room.id, characterId: charA.id, ajax: "1" }, ctx);

  const updated = await getRoom(room.id, ctx);
  assert.notEqual(updated.currentSpeakerId, charA.id, "current not pointing to removed member");
  assert.ok(updated.memberIds.includes(updated.currentSpeakerId), "current falls back to valid member");
  console.log("  remove-room-member currentSpeaker falls back: ok");
}

async function testRemoveNextSpeakerCorrected() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room, charA, charB, charC } = await setupRoom(ctx);

  await handleAction({ action: "set-room-current-speaker", roomId: room.id, speakerId: charA.id, ajax: "1" }, ctx);
  await handleAction({ action: "update-room-mode", roomId: room.id, mode: "round_robin", ajax: "1" }, ctx);

  await handleAction({ action: "remove-room-member", roomId: room.id, characterId: charB.id, ajax: "1" }, ctx);

  const updated = await getRoom(room.id, ctx);
  assert.notEqual(updated.nextSpeakerId, charB.id, "next not pointing to removed member");
  assert.ok(updated.memberIds.includes(updated.nextSpeakerId), "next is a valid member");
  console.log("  remove-room-member nextSpeaker corrected: ok");
}

async function testRemoveLastMemberDeletesRoom() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);

  const { writeRoom: wr, getRoom: gr } = await import("../lib/rooms.js");
  const charA = await createCharacter({ name: "单人成员", prompt: "" }, ctx);
  const singleRoom = await wr({
    id: "single-member-room",
    name: "单人成员房",
    memberIds: [charA.id],
    mode: "free",
    currentSpeakerId: charA.id,
    nextSpeakerId: null,
    messages: [],
    createdAt: new Date().toISOString()
  }, ctx);
  await handleAction({ action: "select-room", roomId: singleRoom.id, ajax: "1" }, ctx);

  const result = await handleAction({ action: "remove-room-member", roomId: singleRoom.id, characterId: charA.id, ajax: "1" }, ctx);

  // Room should be auto-deleted
  const deleted = await gr(singleRoom.id, ctx);
  assert.equal(deleted, null, "room auto-deleted after last member removed");
  assert.equal(result.data.autoDeleted, true, "response indicates auto-delete");

  console.log("  remove-room-member last member auto-deletes room: ok");
}

async function testRemoveFreeCalledClearsNext() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room, charA, charB } = await setupRoom(ctx);

  await handleAction({ action: "update-room-mode", roomId: room.id, mode: "free", ajax: "1" }, ctx);
  await handleAction({ action: "set-room-next-speaker", roomId: room.id, speakerId: charB.id, ajax: "1" }, ctx);
  await handleAction({ action: "remove-room-member", roomId: room.id, characterId: charB.id, ajax: "1" }, ctx);

  const updated = await getRoom(room.id, ctx);
  assert.equal(updated.nextSpeakerId, null, "free mode: nextSpeakerId cleared on remove");
  console.log("  remove-room-member free/called clears nextSpeaker: ok");
}

async function testRemoveRoundRobinRecalculatesNext() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room, charA, charB, charC } = await setupRoom(ctx);

  await handleAction({ action: "set-room-current-speaker", roomId: room.id, speakerId: charA.id, ajax: "1" }, ctx);
  await handleAction({ action: "update-room-mode", roomId: room.id, mode: "round_robin", ajax: "1" }, ctx);

  await handleAction({ action: "remove-room-member", roomId: room.id, characterId: charC.id, ajax: "1" }, ctx);

  const updated = await getRoom(room.id, ctx);
  assert.equal(updated.memberIds.length, 2);
  assert.equal(updated.currentSpeakerId, charA.id, "current still A");
  assert.equal(updated.nextSpeakerId, charB.id, "round_robin next still B after removing C");
  console.log("  remove-room-member round_robin recalculates next: ok");
}

async function testAddRemoveReturnsRenderContext() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room, charA } = await setupRoom(ctx);
  const charD = await createCharacter({ name: "渲染检查", prompt: "" }, ctx);

  const result = await handleAction({ action: "add-room-member", roomId: room.id, characterId: charD.id, ajax: "1" }, ctx);
  assert.equal(result.type, "ajax-ok");
  assert.ok(result.data.room, "add response includes room");
  assert.ok(result.data.renderContext, "add response includes renderContext");
  assert.equal(result.data.renderContext.mode, "group");
  assert.ok(result.data.renderContext.room.memberIds.includes(charD.id), "renderContext room has charD");

  const removeResult = await handleAction({ action: "remove-room-member", roomId: room.id, characterId: charD.id, ajax: "1" }, ctx);
  assert.equal(removeResult.type, "ajax-ok");
  assert.ok(removeResult.data.room, "remove response includes room");
  assert.ok(removeResult.data.renderContext, "remove response includes renderContext");
  assert.ok(!removeResult.data.renderContext.room.memberIds.includes(charD.id), "renderContext room no longer has charD");

  console.log("  add/remove-room-member returns renderContext: ok");
}

// ── delete-room ──

async function testDeleteActiveRoomClearsSession() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room } = await setupRoom(ctx);

  // Select the room first
  await handleAction({ action: "select-room", roomId: room.id, ajax: "1" }, ctx);

  const result = await handleAction({ action: "delete-room", roomId: room.id, ajax: "1" }, ctx);
  assert.equal(result.type, "ajax-ok");
  assert.equal(result.data.wasActive, true, "wasActive is true");
  assert.equal(result.data.deletedRoomId, room.id);

  // Room file should be gone
  const deleted = await getRoom(room.id, ctx);
  assert.equal(deleted, null, "room file deleted");

  // Session should be cleared
  const state = await readState(ctx);
  assert.equal(state.currentSession, null, "currentSession is null");
  assert.equal(state.activeRoomId, null, "activeRoomId is null");
  assert.equal(state.activeMode, "single", "activeMode is single");

  console.log("  delete-room active clears session: ok");
}

async function testDeleteInactiveRoomPreservesActiveSession() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room: room1 } = await setupRoom(ctx);

  // Create a second room
  const charD = await createCharacter({ name: "测试D", prompt: "" }, ctx);
  const charE = await createCharacter({ name: "测试E", prompt: "" }, ctx);
  const room2Result = await handleAction({ action: "create-room", memberIds: JSON.stringify([charD.id, charE.id]), title: "房间2", ajax: "1" }, ctx);
  const room2 = room2Result.data.room;

  // Select room1 as active
  await handleAction({ action: "select-room", roomId: room1.id, ajax: "1" }, ctx);

  // Delete room2 (inactive)
  const result = await handleAction({ action: "delete-room", roomId: room2.id, ajax: "1" }, ctx);
  assert.equal(result.type, "ajax-ok");
  assert.equal(result.data.wasActive, false, "wasActive is false");

  // room2 should be deleted
  const deleted = await getRoom(room2.id, ctx);
  assert.equal(deleted, null, "room2 deleted");

  // Active session should be preserved
  const state = await readState(ctx);
  assert.equal(state.currentSession.type, "room");
  assert.equal(state.currentSession.id, room1.id);
  assert.equal(state.activeRoomId, room1.id);
  assert.equal(state.activeMode, "group");

  console.log("  delete-room inactive preserves active session: ok");
}


// ── Room runtime target hardening / generation lock ──

async function testSendRoomMessageUsesExplicitRoomIdOverActiveRoom() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room: roomA } = await setupRoom(ctx);
  const { room: roomB } = await setupRoom(ctx);

  await handleAction({ action: "select-room", roomId: roomA.id, ajax: "1" }, ctx);

  const result = await handleAction({ action: "send-room-message", roomId: roomB.id, message: "写入B房间", ajax: "1" }, ctx);
  assert.equal(result.type, "ajax-ok");
  assert.equal(result.data.roomId, roomB.id);

  const updatedA = await getRoom(roomA.id, ctx);
  const updatedB = await getRoom(roomB.id, ctx);
  assert.equal((updatedA.messages || []).length, 0, "active room A should not receive explicit B message");
  assert.equal((updatedB.messages || []).length, 1, "explicit room B receives the message");
  assert.equal(updatedB.messages[0].content, "写入B房间");
  console.log("  send-room-message explicit roomId beats stale activeRoomId: ok");
}

async function testGenerateRoomReplyUsesExplicitRoomIdOverActiveRoom() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room: roomA } = await setupRoom(ctx);
  const { room: roomB } = await setupRoom(ctx);

  await handleAction({ action: "select-room", roomId: roomA.id, ajax: "1" }, ctx);
  await appendRoomMessage(roomB, "user", "B房间请求", ctx, { speakerId: "__user", speakerName: "用户" });

  await withTempSettings(ctx, { baseUrl: "https://example.test/v1/", apiKey: "", model: "demo-explicit-room" }, async () => {
    await withMockFetch(async () => new Response(JSON.stringify({
      choices: [{ message: { content: "B房间回复。" } }]
    }), { status: 200, headers: { "content-type": "application/json" } }), async () => {
      const result = await handleAction({ action: "generate-room-reply", roomId: roomB.id, requestId: "req-explicit-room", ajax: "1" }, ctx);
      assert.equal(result.type, "ajax-ok");
      assert.equal(result.data.roomId, roomB.id);
    });
  });

  const updatedA = await getRoom(roomA.id, ctx);
  const updatedB = await getRoom(roomB.id, ctx);
  assert.equal((updatedA.messages || []).filter((m) => m.role === "assistant").length, 0, "active room A should not receive explicit B reply");
  assert.equal((updatedB.messages || []).filter((m) => m.role === "assistant").length, 1, "explicit room B receives assistant reply");
  assert.equal(updatedB.runtime?.generating, undefined, "generation lock should be released after success");
  console.log("  generate-room-reply explicit roomId beats stale activeRoomId: ok");
}

async function testGenerateRoomReplyRejectsActiveGenerationLock() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room } = await setupRoom(ctx);
  const withMessage = (await appendRoomMessage(room, "user", "测试锁", ctx, { speakerId: "__user", speakerName: "用户" })).room;
  await writeRoom({
    ...withMessage,
    runtime: {
      generating: true,
      generationRequestId: "other-request",
      generatingSpeakerId: withMessage.currentSpeakerId,
      generationStartedAt: new Date().toISOString()
    }
  }, ctx);

  try {
    await handleAction({ action: "generate-room-reply", roomId: room.id, requestId: "new-request", ajax: "1" }, ctx);
    assert.fail("generate should reject active generation lock");
  } catch (error) {
    assert.ok(String(error.message || error).includes("正在生成"), error.message);
  }
  console.log("  generate-room-reply rejects active room generation lock: ok");
}

async function testGenerateRoomReplyClearsGenerationLockOnFailure() {
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const { room } = await setupRoom(ctx);
  await appendRoomMessage(room, "user", "测试失败清锁", ctx, { speakerId: "__user", speakerName: "用户" });

  await withTempSettings(ctx, { baseUrl: "https://example.test/v1/", apiKey: "", model: "demo-lock-fail" }, async () => {
    await withMockFetch(async () => {
      throw new Error("API failed");
    }, async () => {
      try {
        await handleAction({ action: "generate-room-reply", roomId: room.id, requestId: "req-fail-lock", ajax: "1" }, ctx);
        assert.fail("Should have thrown");
      } catch (error) {
        assert.ok(error, "expected API failure");
      }
    });
  });

  const updated = await getRoom(room.id, ctx);
  assert.equal(updated.runtime?.generating, undefined, "generation lock should be cleared after failure");
  console.log("  generate-room-reply clears generation lock on failure: ok");
}

// ── Run tests ──

const tests = [
  testRenameRoomUpdatesName,
  testUpdateRoomModeFreeClearsNextSpeaker,
  testUpdateRoomModeCalledClearsNextSpeaker,
  testUpdateRoomModeRoundRobinComputesNext,
  testUpdateRoomModeRoundRobinWithoutCurrentSpeakerSetsFirstTwo,
  testSetCurrentSpeakerUpdates,
  testSetCurrentSpeakerRejectsNonMember,
  testSetNextSpeakerUpdates,
  testSetNextSpeakerAllowsClear,
  testSetNextSpeakerRejectsNonMember,
  testToggleRoomMemberMutedExcludesFromRoundRobin,
  testSetCurrentSpeakerUnmutesForcedSpeaker,
  testSendRoomMessageAppendsUserMessage,
  testSendRoomMessageRejectsNoCurrentSpeaker,
  testSendRoomMessageRejectsNonMemberSpeaker,
  testGenerateRoomReplyUsesCurrentSpeaker,
  testGenerateRoomReplyFallsBackWhenCurrentSpeakerMissing,
  testBuildRoomReplyMessagesUsesRoomContextAndRecentWindow,
  testRRValidOldNextAdvances,
  testRROldNextEmptyFallsBack,
  testRROldNextInvalidFallsBack,
  testRRFreeNoAdvance,
  testRRCalledNoAdvance,
  testRRFailureNoAdvance,
  testRRSingleMemberRoom,
  testRRFullRotation,
  // ── Room chat history windows ──
  testNewRoomChatArchivesCurrentMessages,
  testSelectRoomChatRestoresArchivedWindow,
  testRoomChatActionsUseCurrentSessionFallback,
  // ── Room runtime hardening ──
  testSendRoomMessageUsesExplicitRoomIdOverActiveRoom,
  testGenerateRoomReplyUsesExplicitRoomIdOverActiveRoom,
  testGenerateRoomReplyRejectsActiveGenerationLock,
  testGenerateRoomReplyClearsGenerationLockOnFailure,
  // ── Member management ──
  testAddMemberAppendsToMemberIds,
  testAddMemberRejectsNonexistentCharacter,
  testAddMemberIdempotentNoDuplicate,
  testAddFirstMemberSetsCurrentSpeaker,
  testAddFirstMemberRoundRobinSetsNext,
  testAddToNonEmptyDoesNotChangeCurrent,
  testAddToRoundRobinFixesInvalidNext,
  testRemoveMemberRemovesFromMemberIds,
  testRemoveMemberIdempotentForNonMember,
  testRemoveCurrentSpeakerFallsBack,
  testRemoveNextSpeakerCorrected,
  testRemoveLastMemberDeletesRoom,
  testRemoveFreeCalledClearsNext,
  testRemoveRoundRobinRecalculatesNext,
  testAddRemoveReturnsRenderContext,
  // ── delete-room ──
  testDeleteActiveRoomClearsSession,
  testDeleteInactiveRoomPreservesActiveSession
];

async function runTests() {
  let passed = 0;
  let failed = 0;
  for (const test of tests) {
    try {
      await test();
      passed++;
    } catch (e) {
      console.log(`  ${test.name}: FAIL — ${e.message || e}`);
      failed++;
    }
  }
  console.log(`\nroom-actions tests: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

runTests();
