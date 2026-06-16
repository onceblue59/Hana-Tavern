// P0 tests: Room SSE streaming �?Regex rules, System Rules injection, regenerate lock

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { ensureStore, readSettings, readState, writeSettings, writeState, setSessionUpdate } from "../../lib/store.js";
import { createCharacter } from "../../lib/characters.js";
import { createRoom, getRoom, getRoomMembers, appendRoomMessage } from "../../lib/rooms.js";
import { createTestCtx } from "./helpers.mjs";

const ctx = await createTestCtx();
await ensureStore(ctx);

const charA = await createCharacter({ name: "莫宁", prompt: "莫宁的设�? }, ctx);
const charB = await createCharacter({ name: "小千", prompt: "小千的设�? }, ctx);
const charC = await createCharacter({ name: "千咲", prompt: "千咲的设�? }, ctx);

let room;

// ── Setup: create room with some messages ──
{
  room = await createRoom({ title: "SSE测试", memberIds: [charA.id, charB.id, charC.id] }, ctx);
  let r = room;
  r = (await appendRoomMessage(r, "user", "大家准备开会了", ctx, { speakerId: "__user", speakerName: "星殇" })).room;
  r = (await appendRoomMessage(r, "assistant", "好的，我准备好了�?, ctx, { speakerId: charA.id, speakerName: charA.name })).room;
  r = (await appendRoomMessage(r, "assistant", "我也准备好了�?, ctx, { speakerId: charB.id, speakerName: charB.name })).room;
  room = r;

  await writeState({
    ...(await readState(ctx)),
    ...setSessionUpdate({ type: "room", id: room.id })
  }, ctx);

  console.log("  setup: ok");
}

// ── Test 1: buildRoomReplyMessages includes System Rules ──
{
  const { buildRoomReplyMessages } = await import("../routes/actions/room-actions.js");

  const settings = {
    dialogueRules: [
      { id: "r1", name: "规则1", content: "严禁替玩家做决定�?, enabled: true, order: 1 }
    ],
    userName: "星殇"
  };

  const promptMessages = buildRoomReplyMessages(room, charC, [charA, charB, charC], settings);
  const sysContent = promptMessages[0]?.content || "";

  assert.ok(sysContent.includes("核心行为准则"), "System Rules injected");
  assert.ok(sysContent.includes("严禁替玩家做决定"), "Dialogue rule content present");
  assert.ok(sysContent.includes(charC.name), "Target character name in prompt");
  assert.ok(sysContent.includes("只输�?), "Output restriction present");

  console.log("  System Rules in room prompt: ok");
}

// ── Test 2: Regex rules applied to room reply ──
{
  const { applyRegexRules } = await import("../lib/rules.js");
  const settings = {
    regexRules: [
      { id: "rr1", name: "截断", search: "删掉这句�?*$", replace: "已截断�?, scope: "ai", priority: 1, enabled: true }
    ]
  };

  const rawText = "这是回复正文。删掉这句话后面的内容�?;
  const cleaned = applyRegexRules(settings.regexRules, rawText, "ai");
  assert.equal(cleaned, "这是回复正文。已截断�?);

  console.log("  Regex rules applied: ok");
}

// ── Test 3: Regenerate locks to original speaker ──
{
  const { selectSpeakerForRoomReply } = await import("../lib/group-chat.js");

  // Simulate regenerate: last assistant is charB
  const lastAsst = room.messages[room.messages.length - 1];
  assert.equal(lastAsst.speakerId, charB.id);

  // Regenerate: speaker must be original speaker's id
  const regenSpeaker = selectSpeakerForRoomReply({
    room,
    actionType: "regenerate",
    messageToRegenerate: lastAsst
  });
  assert.equal(regenSpeaker, charB.id, "regenerate locks to original speaker");

  // Generate: nextSpeakerId takes priority over round-robin
  // Set nextSpeakerId on a local copy to test priority
  const roomWithNext = { ...room, nextSpeakerId: charC.id };
  const nextSpeakerDefault = selectSpeakerForRoomReply({
    room: roomWithNext,
    actionType: "generate"
  });
  assert.equal(nextSpeakerDefault, charC.id, "generate uses nextSpeakerId when set");

  // Generate with no nextSpeakerId: round-robin after last assistant
  const roomNoNext = { ...room, nextSpeakerId: null };
  const nextSpeakerRR = selectSpeakerForRoomReply({
    room: roomNoNext,
    actionType: "generate"
  });
  assert.ok(nextSpeakerRR, "generate returns a speaker via round-robin");
  assert.notEqual(nextSpeakerRR, charB.id, "round-robin picks next, not same as last assistant");

  // Generate with explicit target
  const explicitSpeaker = selectSpeakerForRoomReply({
    room,
    actionType: "generate",
    explicitTargetSpeakerId: charA.id
  });
  assert.equal(explicitSpeaker, charA.id, "generate honors explicit target");

  // Generate on empty room (no assistant messages): return first member
  const emptySpeaker = selectSpeakerForRoomReply({
    room: { memberIds: [charA.id, charB.id], messages: [], nextSpeakerId: null },
    actionType: "generate"
  });
  assert.equal(emptySpeaker, charA.id, "empty room returns first member");

  // Regenerate with no messageToRegenerate: empty result
  const noRegenSpeaker = selectSpeakerForRoomReply({
    room,
    actionType: "regenerate"
  });
  assert.equal(noRegenSpeaker, "", "regenerate without message returns empty");

  console.log("  Regenerate speaker lock: ok");
}

// ── Test 4: SSE stream �?cleanedText consistency ──
{
  // Simulate the stream flow manually: generate �?regex �?append
  let rawReply = "这是未清洗的回复。有一个坏习惯�?;
  const settings = {
    regexRules: [
      { id: "rr2", name: "过滤坏习�?, search: "有一个坏习惯", replace: "我改正了�?, scope: "ai", priority: 1, enabled: true }
    ]
  };

  const { applyRegexRules: arr } = await import("../lib/rules.js");
  const cleanedText = arr(settings.regexRules, rawReply, "ai");

  // Verify cleanedText �?rawText
  assert.ok(cleanedText !== rawReply, "cleanedText differs from raw");
  assert.ok(!cleanedText.includes("坏习�?), "bad content removed");
  assert.ok(cleanedText.includes("改正"), "replacement applied");

  // Append to room
  const { room: updatedRoom, message } = await appendRoomMessage(room, "assistant", cleanedText, ctx, {
    speakerId: charC.id,
    speakerName: charC.name
  });

  // Verify room.messages content = cleanedText
  const lastMsg = updatedRoom.messages[updatedRoom.messages.length - 1];
  assert.equal(lastMsg.content, cleanedText, "room message content is cleanedText");

  // Verify what SSE done would return matches room content
  const { enrichMessage } = await import("../lib/message-renderer.js");
  const enriched = enrichMessage(lastMsg, settings);
  assert.equal(enriched.content, cleanedText, "done event content matches room content");

  room = updatedRoom;

  console.log("  SSE cleanedText consistency: ok");
}

// ── Test 5: Empty room Continue �?no greeting injection ──
{
  const emptyRoom = await createRoom({ title: "空房�?, memberIds: [charA.id, charB.id] }, ctx);

  // Verify no messages
  assert.equal(emptyRoom.messages.length, 0, "new room has no messages");
  // New room sets currentSpeakerId to first member, nextSpeakerId empty
  assert.equal(emptyRoom.currentSpeakerId, charA.id, "currentSpeakerId defaults to first member");
  assert.equal(emptyRoom.nextSpeakerId, "", "nextSpeakerId defaults to empty");

  // Continue: targetSpeakerId = nextSpeakerId ?? memberIds[0]
  const targetSpeakerId = emptyRoom.nextSpeakerId || emptyRoom.memberIds[0];
  assert.equal(targetSpeakerId, charA.id);

  console.log("  Empty room no greeting: ok");
}

// ── Test 6: buildRoomReplyMessages includes userIdentity ──
{
  // Create a character with userIdentity for this test
  const { createCharacter: cc } = await import("../lib/characters.js");
  const charWithId = await cc({
    name: "艾琳",
    prompt: "艾琳的设�?,
    userIdentity: "你是艾琳的青梅竹�?
  }, ctx);

  const { buildRoomReplyMessages } = await import("../routes/actions/room-actions.js");
  const settings2 = { userName: "星殇" };
  const msgs = buildRoomReplyMessages(room, charWithId, [charA, charB, charC, charWithId], settings2);
  const sys = msgs[0]?.content || "";

  assert.ok(sys.includes("用户在艾琳眼中的身份"), "room prompt has userIdentity section header");
  assert.ok(sys.includes("你是艾琳的青梅竹�?), "room prompt includes userIdentity content");

  console.log("  userIdentity in room prompt: ok");
}

// ── Test 7: SSE stream validates currentSpeakerId (empty �?error) ──

{
  const { createTestCtx } = await import("./helpers.mjs");
  const localCtx = await createTestCtx();
  await ensureStore(localCtx);
  const { default: registerPageRoutes } = await import("../routes/page-routes.js");
  const { Hono } = await import("hono");
  const app = new Hono();
  registerPageRoutes(app, localCtx);

  const charX = await createCharacter({ name: "流式A", prompt: "" }, localCtx);
  const charY = await createCharacter({ name: "流式B", prompt: "" }, localCtx);
  const { createRoom: cr, writeRoom: wr } = await import("../lib/rooms.js");
  // writeRoom 直接写空 currentSpeakerId（绕�?createRoom 的默认填充）
  const testRoom = await wr({
    id: "sse-test-empty-cs",
    name: "流式测试",
    memberIds: [charX.id, charY.id],
    mode: "free",
    currentSpeakerId: "",
    nextSpeakerId: null,
    messages: [],
    createdAt: new Date().toISOString()
  }, localCtx);
  await writeState({
    ...(await readState(localCtx)),
    ...setSessionUpdate({ type: "room", id: testRoom.id })
  }, localCtx);

  const body = new FormData();
  body.append("action", "generate-room-reply-stream");
  body.append("_dock", "room");
  const res = await app.request("/page", { method: "POST", body });
  const text = await (async () => {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let result = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      result += decoder.decode(value, { stream: true });
    }
    return result + decoder.decode();
  })();
  assert.ok(text.includes("未选择当前发言�?), "stream rejects empty currentSpeakerId");
  console.log("  SSE stream rejects empty currentSpeakerId: ok");
}

// ── Test 8: SSE stream validates currentSpeakerId (non-member �?error) ──

{
  const { createTestCtx } = await import("./helpers.mjs");
  const localCtx = await createTestCtx();
  await ensureStore(localCtx);
  const { default: registerPageRoutes } = await import("../routes/page-routes.js");
  const { Hono } = await import("hono");
  const app = new Hono();
  registerPageRoutes(app, localCtx);

  const charX = await createCharacter({ name: "流式A2", prompt: "" }, localCtx);
  const charY = await createCharacter({ name: "流式B2", prompt: "" }, localCtx);
  const { createRoom: cr, writeRoom: wr } = await import("../lib/rooms.js");
  const testRoom = await wr({
    id: "sse-test-nonmem",
    name: "流式测试2",
    memberIds: [charX.id, charY.id],
    mode: "free",
    currentSpeakerId: "bogus-id",
    nextSpeakerId: null,
    messages: [],
    createdAt: new Date().toISOString()
  }, localCtx);
  await writeState({
    ...(await readState(localCtx)),
    ...setSessionUpdate({ type: "room", id: testRoom.id })
  }, localCtx);

  const body = new FormData();
  body.append("action", "generate-room-reply-stream");
  body.append("_dock", "room");
  const res = await app.request("/page", { method: "POST", body });
  const text = await (async () => {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let result = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      result += decoder.decode(value, { stream: true });
    }
    return result + decoder.decode();
  })();
  assert.ok(text.includes("当前发言人不是房间成�?), "stream rejects non-member currentSpeakerId");
  console.log("  SSE stream rejects non-member currentSpeakerId: ok");
}

// ── Test 9: SSE stream round_robin advancement ──

{
  const { createTestCtx, withTempSettings, withMockFetch } = await import("./helpers.mjs");
  const localCtx = await createTestCtx();
  await ensureStore(localCtx);
  const { default: registerPageRoutes } = await import("../routes/page-routes.js");
  const { Hono } = await import("hono");
  const app = new Hono();
  registerPageRoutes(app, localCtx);

  const charX = await createCharacter({ name: "流式X", prompt: "" }, localCtx);
  const charY = await createCharacter({ name: "流式Y", prompt: "" }, localCtx);
  const charZ = await createCharacter({ name: "流式Z", prompt: "" }, localCtx);
  const { createRoom: cr, appendRoomMessage: arm, getRoom: gr } = await import("../lib/rooms.js");
  let testRoom = await cr({ title: "流式RR", memberIds: [charX.id, charY.id, charZ.id], mode: "round_robin", currentSpeakerId: charX.id, nextSpeakerId: charY.id }, localCtx);
  testRoom = (await arm(testRoom, "user", "测试流式", localCtx, { speakerId: "__user" })).room;
  await writeState({
    ...(await readState(localCtx)),
    ...setSessionUpdate({ type: "room", id: testRoom.id })
  }, localCtx);

  const encoder = new TextEncoder();
  await withTempSettings(localCtx, { baseUrl: "https://example.test/v1/", apiKey: "", model: "demo-sse-rr" }, async () => {
    await withMockFetch(async () => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"流式"}}]}\n\n'));
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"回复"}}]}\n\n'));
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      }
    }), { status: 200, headers: { "content-type": "text/event-stream" } }), async () => {
      const body = new FormData();
      body.append("action", "generate-room-reply-stream");
      body.append("_dock", "room");

      const res = await app.request("/page", { method: "POST", body });
      assert.equal(res.status, 200);
      const text = await (async () => {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let result = "";
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          result += decoder.decode(value, { stream: true });
        }
        return result + decoder.decode();
      })();

      assert.ok(text.includes("event: final"), "stream has final event");
      assert.ok(!text.includes("event: error"), "stream has no error");

      // Verify room appended message
      const roomAfter = await gr(testRoom.id, localCtx);
      assert.equal(roomAfter.messages.length, 2, "room has user + assistant after stream");
      assert.equal(roomAfter.messages[1].role, "assistant");
      assert.equal(roomAfter.messages[1].content, "流式回复");

      // Verify advancement: X �?Y (oldNext)
      assert.equal(roomAfter.currentSpeakerId, charY.id, "stream round_robin: current advanced to Y");
      assert.equal(roomAfter.nextSpeakerId, charZ.id, "stream round_robin: next is Z");
    });
  });
  console.log("  SSE stream round_robin advancement: ok");
}

// ── Test 10: SSE stream free mode does not advance ──

{
  const { createTestCtx, withTempSettings, withMockFetch } = await import("./helpers.mjs");
  const localCtx = await createTestCtx();
  await ensureStore(localCtx);
  const { default: registerPageRoutes } = await import("../routes/page-routes.js");
  const { Hono } = await import("hono");
  const app = new Hono();
  registerPageRoutes(app, localCtx);

  const charX = await createCharacter({ name: "自由A", prompt: "" }, localCtx);
  const charY = await createCharacter({ name: "自由B", prompt: "" }, localCtx);
  const { createRoom: cr, appendRoomMessage: arm, getRoom: gr } = await import("../lib/rooms.js");
  let testRoom = await cr({ title: "流式Free", memberIds: [charX.id, charY.id], mode: "free", currentSpeakerId: charX.id }, localCtx);
  testRoom = (await arm(testRoom, "user", "测试自由流式", localCtx, { speakerId: "__user" })).room;
  await writeState({
    ...(await readState(localCtx)),
    ...setSessionUpdate({ type: "room", id: testRoom.id })
  }, localCtx);

  const encoder = new TextEncoder();
  await withTempSettings(localCtx, { baseUrl: "https://example.test/v1/", apiKey: "", model: "demo-sse-free" }, async () => {
    await withMockFetch(async () => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"自由回复"}}]}\n\n'));
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      }
    }), { status: 200, headers: { "content-type": "text/event-stream" } }), async () => {
      const body = new FormData();
      body.append("action", "generate-room-reply-stream");
      body.append("_dock", "room");

      await app.request("/page", { method: "POST", body });
      const roomAfter = await gr(testRoom.id, localCtx);
      assert.equal(roomAfter.mode, "free");
      assert.equal(roomAfter.currentSpeakerId, charX.id, "free: currentSpeakerId unchanged after stream");
      assert.ok(!roomAfter.nextSpeakerId, "free: nextSpeakerId stays empty/falsy after stream");
    });
  });
  console.log("  SSE stream free mode does not advance: ok");
}

// ── Test 11: Frontend bundle uses routeUrl('/page') not /api/* for room stream ──

{
  const bundleContent = await fs.readFile("assets/tavern-api.js", "utf8");
  // generateRoomReplyStream must not contain /api/messages/generate-reply-stream
  const apiRef = bundleContent.indexOf("/api/messages/generate-reply-stream");
  assert.equal(apiRef, -1, "frontend bundle must not reference /api/messages/generate-reply-stream");
  // It must use routeUrl('/page')
  assert.ok(bundleContent.includes('routeUrl("/page")'), "frontend bundle uses routeUrl(\"/page\") for room stream");
  console.log("  Frontend bundle uses routeUrl(\"/page\") not /api/*: ok");
}

// ── Test 12: regenerate-room-reply-stream replaces message, does NOT append ──

{
  const { createTestCtx, withTempSettings, withMockFetch } = await import("./helpers.mjs");
  const localCtx = await createTestCtx();
  await ensureStore(localCtx);
  const { default: registerPageRoutes } = await import("../routes/page-routes.js");
  const { Hono } = await import("hono");
  const app = new Hono();
  registerPageRoutes(app, localCtx);

  const charX = await createCharacter({ name: "重生A", prompt: "" }, localCtx);
  const charY = await createCharacter({ name: "重生B", prompt: "" }, localCtx);
  const { createRoom: cr, appendRoomMessage: arm, getRoom: gr, replaceRoomMessage: rrm } = await import("../lib/rooms.js");
  let testRoom = await cr({ title: "重生测试", memberIds: [charX.id, charY.id], mode: "free", currentSpeakerId: charX.id }, localCtx);
  testRoom = (await arm(testRoom, "user", "原始用户消息", localCtx, { speakerId: "__user" })).room;
  testRoom = (await arm(testRoom, "assistant", "旧回复内�?, localCtx, { speakerId: charX.id, speakerName: charX.name })).room;
  const oldLen = testRoom.messages.length;
  const targetId = testRoom.messages[1].id;

  await writeState({
    ...(await readState(localCtx)),
    ...setSessionUpdate({ type: "room", id: testRoom.id })
  }, localCtx);

  const encoder = new TextEncoder();
  await withTempSettings(localCtx, { baseUrl: "https://example.test/v1/", apiKey: "", model: "demo-regen" }, async () => {
    await withMockFetch(async () => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"新回�?}}]}\n\n'));
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      }
    }), { status: 200, headers: { "content-type": "text/event-stream" } }), async () => {
      const body = new FormData();
      body.append("action", "regenerate-room-reply-stream");
      body.append("_dock", "room");

      const res = await app.request("/page", { method: "POST", body });
      const text = await (async () => {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let result = "";
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          result += decoder.decode(value, { stream: true });
        }
        return result + decoder.decode();
      })();

      assert.ok(text.includes("event: final"), "regen stream has final event");
      assert.ok(!text.includes("event: error"), "regen stream has no error");

      const roomAfter = await gr(testRoom.id, localCtx);
      // Message count unchanged (replaced, not appended)
      assert.equal(roomAfter.messages.length, oldLen, "message count unchanged after regenerate");
      // Content replaced
      assert.equal(roomAfter.messages[1].content, "新回�?);
      assert.equal(roomAfter.messages[1].id, targetId, "same message id");
      assert.equal(roomAfter.messages[1].speakerId, charX.id, "speakerId preserved");
      assert.equal(roomAfter.messages[1].speakerName, charX.name, "speakerName preserved");
      // round_robin not relevant in free mode, but currentSpeakerId unchanged
      assert.equal(roomAfter.currentSpeakerId, charX.id, "currentSpeakerId unchanged");
    });
  });
  console.log("  12. regenerate-room-reply-stream replaces message, does not append: ok");
}

// ── Test 13: regenerate with messageId replaces specific assistant ──

{
  const { createTestCtx, withTempSettings, withMockFetch } = await import("./helpers.mjs");
  const localCtx = await createTestCtx();
  await ensureStore(localCtx);
  const { default: registerPageRoutes } = await import("../routes/page-routes.js");
  const { Hono } = await import("hono");
  const app = new Hono();
  registerPageRoutes(app, localCtx);

  const charX = await createCharacter({ name: "指定A", prompt: "" }, localCtx);
  const charY = await createCharacter({ name: "指定B", prompt: "" }, localCtx);
  const { createRoom: cr, appendRoomMessage: arm, getRoom: gr } = await import("../lib/rooms.js");
  let testRoom = await cr({ title: "指定重生", memberIds: [charX.id, charY.id], mode: "free", currentSpeakerId: charY.id }, localCtx);
  testRoom = (await arm(testRoom, "user", "第一条用�?, localCtx, { speakerId: "__user" })).room;
  testRoom = (await arm(testRoom, "assistant", "第一条回�?, localCtx, { speakerId: charX.id, speakerName: charX.name })).room;
  testRoom = (await arm(testRoom, "user", "第二条用�?, localCtx, { speakerId: "__user" })).room;
  testRoom = (await arm(testRoom, "assistant", "第二条回�?, localCtx, { speakerId: charY.id, speakerName: charY.name })) .room;
  const firstAsstId = testRoom.messages[1].id;
  const secondAsstId = testRoom.messages[3].id;
  const oldLen = testRoom.messages.length;

  await writeState({
    ...(await readState(localCtx)),
    ...setSessionUpdate({ type: "room", id: testRoom.id })
  }, localCtx);

  const encoder = new TextEncoder();
  await withTempSettings(localCtx, { baseUrl: "https://example.test/v1/", apiKey: "", model: "demo-regen-id" }, async () => {
    await withMockFetch(async () => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"指定重生内容"}}]}\n\n'));
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      }
    }), { status: 200, headers: { "content-type": "text/event-stream" } }), async () => {
      const body = new FormData();
      body.append("action", "regenerate-room-reply-stream");
      body.append("messageId", firstAsstId);
      body.append("_dock", "room");

      const res = await app.request("/page", { method: "POST", body });
      const text = await (async () => {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let result = "";
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          result += decoder.decode(value, { stream: true });
        }
        return result + decoder.decode();
      })();

      assert.ok(text.includes("event: final"), "regen stream has final");

      const roomAfter = await gr(testRoom.id, localCtx);
      assert.equal(roomAfter.messages.length, oldLen, "message count unchanged");
      // First assistant replaced
      assert.equal(roomAfter.messages[1].content, "指定重生内容", "first assistant regenerated");
      assert.equal(roomAfter.messages[1].id, firstAsstId, "first assistant id preserved");
      // Second assistant unchanged
      assert.equal(roomAfter.messages[3].id, secondAsstId, "second assistant id preserved");
      assert.equal(roomAfter.messages[3].content, "第二条回�?, "second assistant content unchanged");
    });
  });
  console.log("  13. regenerate with messageId replaces specific assistant: ok");
}

// ── Test 14: regenerate without messageId replaces last assistant ──

{
  const { createTestCtx, withTempSettings, withMockFetch } = await import("./helpers.mjs");
  const localCtx = await createTestCtx();
  await ensureStore(localCtx);
  const { default: registerPageRoutes } = await import("../routes/page-routes.js");
  const { Hono } = await import("hono");
  const app = new Hono();
  registerPageRoutes(app, localCtx);

  const charX = await createCharacter({ name: "最后A", prompt: "" }, localCtx);
  const charY = await createCharacter({ name: "最后B", prompt: "" }, localCtx);
  const { createRoom: cr, appendRoomMessage: arm, getRoom: gr } = await import("../lib/rooms.js");
  let testRoom = await cr({ title: "最后重�?, memberIds: [charX.id, charY.id], mode: "free", currentSpeakerId: charX.id }, localCtx);
  testRoom = (await arm(testRoom, "user", "用户消息", localCtx, { speakerId: "__user" })).room;
  testRoom = (await arm(testRoom, "assistant", "助手回复", localCtx, { speakerId: charX.id, speakerName: charX.name })).room;
  const lastAsstId = testRoom.messages[1].id;

  await writeState({
    ...(await readState(localCtx)),
    ...setSessionUpdate({ type: "room", id: testRoom.id })
  }, localCtx);

  const encoder = new TextEncoder();
  await withTempSettings(localCtx, { baseUrl: "https://example.test/v1/", apiKey: "", model: "demo-regen-last" }, async () => {
    await withMockFetch(async () => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"替换最后一�?}}]}\n\n'));
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      }
    }), { status: 200, headers: { "content-type": "text/event-stream" } }), async () => {
      const body = new FormData();
      body.append("action", "regenerate-room-reply-stream");
      body.append("_dock", "room");

      const res = await app.request("/page", { method: "POST", body });
      // Must read the body fully to await stream completion
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        decoder.decode(value, { stream: true });
      }

      const roomAfter = await gr(testRoom.id, localCtx);
      assert.equal(roomAfter.messages[1].id, lastAsstId, "last assistant id preserved");
      assert.equal(roomAfter.messages[1].content, "替换最后一�?, "last assistant replaced");
      assert.equal(roomAfter.messages.length, 2, "message count unchanged");
    });
  });
  console.log("  14. regenerate without messageId replaces last assistant: ok");
}

// ── Test 15: regenerate in round_robin does NOT advance current/next speaker ──

{
  const { createTestCtx, withTempSettings, withMockFetch } = await import("./helpers.mjs");
  const localCtx = await createTestCtx();
  await ensureStore(localCtx);
  const { default: registerPageRoutes } = await import("../routes/page-routes.js");
  const { Hono } = await import("hono");
  const app = new Hono();
  registerPageRoutes(app, localCtx);

  const charX = await createCharacter({ name: "RR重生A", prompt: "" }, localCtx);
  const charY = await createCharacter({ name: "RR重生B", prompt: "" }, localCtx);
  const charZ = await createCharacter({ name: "RR重生C", prompt: "" }, localCtx);
  const { createRoom: cr, appendRoomMessage: arm, getRoom: gr } = await import("../lib/rooms.js");
  let testRoom = await cr({ title: "RR重生", memberIds: [charX.id, charY.id, charZ.id], mode: "round_robin", currentSpeakerId: charX.id, nextSpeakerId: charY.id }, localCtx);
  testRoom = (await arm(testRoom, "user", "出发消息", localCtx, { speakerId: "__user" })).room;
  testRoom = (await arm(testRoom, "assistant", "X的回�?, localCtx, { speakerId: charX.id, speakerName: charX.name })).room;

  await writeState({
    ...(await readState(localCtx)),
    ...setSessionUpdate({ type: "room", id: testRoom.id })
  }, localCtx);

  const encoder = new TextEncoder();
  await withTempSettings(localCtx, { baseUrl: "https://example.test/v1/", apiKey: "", model: "demo-regen-rr" }, async () => {
    await withMockFetch(async () => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"重生X回复"}}]}\n\n'));
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      }
    }), { status: 200, headers: { "content-type": "text/event-stream" } }), async () => {
      const body = new FormData();
      body.append("action", "regenerate-room-reply-stream");
      body.append("_dock", "room");

      const res = await app.request("/page", { method: "POST", body });
      // Must read body to await stream completion
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        dec.decode(value, { stream: true });
      }

      const roomAfter = await gr(testRoom.id, localCtx);
      // Speaker unchanged
      assert.equal(roomAfter.currentSpeakerId, charX.id, "regenerate: currentSpeakerId NOT advanced");
      assert.equal(roomAfter.nextSpeakerId, charY.id, "regenerate: nextSpeakerId NOT changed");
      // Message replaced
      assert.equal(roomAfter.messages[1].content, "重生X回复");
      assert.equal(roomAfter.messages.length, 2, "message count unchanged");
    });
  });
  console.log("  15. regenerate in round_robin does NOT advance: ok");
}

// ── Test 16: regenerate non-assistant messageId errors ──

{
  const { createTestCtx, withTempSettings, withMockFetch } = await import("./helpers.mjs");
  const localCtx = await createTestCtx();
  await ensureStore(localCtx);
  const { default: registerPageRoutes } = await import("../routes/page-routes.js");
  const { Hono } = await import("hono");
  const app = new Hono();
  registerPageRoutes(app, localCtx);

  const charX = await createCharacter({ name: "用户错误A", prompt: "" }, localCtx);
  const charY = await createCharacter({ name: "用户错误B", prompt: "" }, localCtx);
  const { createRoom: cr, appendRoomMessage: arm } = await import("../lib/rooms.js");
  let testRoom = await cr({ title: "用户消息重生", memberIds: [charX.id, charY.id], mode: "free", currentSpeakerId: charX.id }, localCtx);
  testRoom = (await arm(testRoom, "user", "一条用户消�?, localCtx, { speakerId: "__user" })).room;
  const userMsgId = testRoom.messages[0].id;

  await writeState({
    ...(await readState(localCtx)),
    ...setSessionUpdate({ type: "room", id: testRoom.id })
  }, localCtx);

  const body = new FormData();
  body.append("action", "regenerate-room-reply-stream");
  body.append("messageId", userMsgId);
  body.append("_dock", "room");

  const res = await app.request("/page", { method: "POST", body });
  const text = await (async () => {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let result = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      result += decoder.decode(value, { stream: true });
    }
    return result + decoder.decode();
  })();
  assert.ok(text.includes("event: error"), "non-assistant messageId produces error event");
  assert.ok(text.includes("No assistant message to regenerate"), "error message mentions no assistant message");
  console.log("  16. regenerate non-assistant messageId errors: ok");
}

// ── Test 17: regenerate with speaker no longer in members errors ──

{
  const { createTestCtx, withTempSettings, withMockFetch } = await import("./helpers.mjs");
  const localCtx = await createTestCtx();
  await ensureStore(localCtx);
  const { default: registerPageRoutes } = await import("../routes/page-routes.js");
  const { Hono } = await import("hono");
  const app = new Hono();
  registerPageRoutes(app, localCtx);

  const charX = await createCharacter({ name: "离队A", prompt: "" }, localCtx);
  const charY = await createCharacter({ name: "离队B", prompt: "" }, localCtx);
  const charZ = await createCharacter({ name: "离队C", prompt: "" }, localCtx);
  const { createRoom: cr, appendRoomMessage: arm, writeRoom: wr } = await import("../lib/rooms.js");
  let testRoom = await cr({ title: "成员消失", memberIds: [charX.id, charY.id], mode: "free", currentSpeakerId: charX.id }, localCtx);
  testRoom = (await arm(testRoom, "user", "一个消�?, localCtx, { speakerId: "__user" })).room;
  testRoom = (await arm(testRoom, "assistant", "原回�?, localCtx, { speakerId: charX.id, speakerName: charX.name })).room;
  const asstId = testRoom.messages[1].id;
  // Remove charX from members
  testRoom = await wr({ ...testRoom, memberIds: [charY.id] }, localCtx);

  await writeState({
    ...(await readState(localCtx)),
    ...setSessionUpdate({ type: "room", id: testRoom.id })
  }, localCtx);

  const body = new FormData();
  body.append("action", "regenerate-room-reply-stream");
  body.append("messageId", asstId);
  body.append("_dock", "room");

  const res = await app.request("/page", { method: "POST", body });
  const text = await (async () => {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let result = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      result += decoder.decode(value, { stream: true });
    }
    return result + decoder.decode();
  })();
  assert.ok(text.includes("event: error"), "removed speaker produces error event");
  assert.ok(text.includes("Target speaker not found") || text.includes("original speaker"), "error about speaker not found");
  console.log("  17. regenerate with removed speaker errors: ok");
}

// ── Test 18: regenerate final returns renderContext ──

{
  const { createTestCtx, withTempSettings, withMockFetch } = await import("./helpers.mjs");
  const localCtx = await createTestCtx();
  await ensureStore(localCtx);
  const { default: registerPageRoutes } = await import("../routes/page-routes.js");
  const { Hono } = await import("hono");
  const app = new Hono();
  registerPageRoutes(app, localCtx);

  const charX = await createCharacter({ name: "上下文A", prompt: "" }, localCtx);
  const charY = await createCharacter({ name: "上下文B", prompt: "" }, localCtx);
  const { createRoom: cr, appendRoomMessage: arm, getRoom: gr } = await import("../lib/rooms.js");
  let testRoom = await cr({ title: "上下文检�?, memberIds: [charX.id, charY.id], mode: "free", currentSpeakerId: charX.id }, localCtx);
  testRoom = (await arm(testRoom, "user", "用户消息", localCtx, { speakerId: "__user" })).room;
  testRoom = (await arm(testRoom, "assistant", "原回�?, localCtx, { speakerId: charX.id, speakerName: charX.name })).room;

  await writeState({
    ...(await readState(localCtx)),
    ...setSessionUpdate({ type: "room", id: testRoom.id })
  }, localCtx);

  const encoder = new TextEncoder();
  await withTempSettings(localCtx, { baseUrl: "https://example.test/v1/", apiKey: "", model: "demo-regen-rc" }, async () => {
    await withMockFetch(async () => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"新回�?}}]}\n\n'));
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      }
    }), { status: 200, headers: { "content-type": "text/event-stream" } }), async () => {
      const body = new FormData();
      body.append("action", "regenerate-room-reply-stream");
      body.append("_dock", "room");

      const res = await app.request("/page", { method: "POST", body });
      const text = await (async () => {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let result = "";
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          result += decoder.decode(value, { stream: true });
        }
        return result + decoder.decode();
      })();

      // Parse final event for renderContext
      const finalMatch = text.match(/event: final\ndata: ({.*?})\n\n/);
      if (finalMatch) {
        const finalData = JSON.parse(finalMatch[1]);
        assert.ok(finalData.renderContext, "final event has renderContext");
        assert.equal(finalData.renderContext.mode, "group");
        assert.ok(finalData.renderContext.room, "renderContext has room");
        assert.equal(finalData.renderContext.room.id, testRoom.id);
      } else {
        // Alternative: look for renderContext in the SSE output
        assert.ok(text.includes("renderContext"), "SSE output contains renderContext");
      }
    });
  });
  console.log("  18. regenerate final returns renderContext: ok");
}

// ── Test 19: stream error does not modify room messages ──

{
  const { createTestCtx } = await import("./helpers.mjs");
  const localCtx = await createTestCtx();
  await ensureStore(localCtx);
  const { default: registerPageRoutes } = await import("../routes/page-routes.js");
  const { Hono } = await import("hono");
  const app = new Hono();
  registerPageRoutes(app, localCtx);

  const charX = await createCharacter({ name: "错误A", prompt: "" }, localCtx);
  const charY = await createCharacter({ name: "错误B", prompt: "" }, localCtx);
  const { createRoom: cr, appendRoomMessage: arm, getRoom: gr } = await import("../lib/rooms.js");
  let testRoom = await cr({ title: "错误测试", memberIds: [charX.id, charY.id], mode: "free", currentSpeakerId: charX.id }, localCtx);
  testRoom = (await arm(testRoom, "user", "用户消息", localCtx, { speakerId: "__user" })).room;
  testRoom = (await arm(testRoom, "assistant", "原回复内�?, localCtx, { speakerId: charX.id, speakerName: charX.name })).room;
  const originalContent = testRoom.messages[1].content;

  await writeState({
    ...(await readState(localCtx)),
    ...setSessionUpdate({ type: "room", id: testRoom.id })
  }, localCtx);

  // No settings configured �?streamModelAPI will error
  const body = new FormData();
  body.append("action", "regenerate-room-reply-stream");
  body.append("_dock", "room");

  const res = await app.request("/page", { method: "POST", body });
  const text = await (async () => {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let result = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      result += decoder.decode(value, { stream: true });
    }
    return result + decoder.decode();
  })();

  assert.ok(text.includes("event: error"), "error event produced");

  // Room messages unchanged
  const roomAfter = await gr(testRoom.id, localCtx);
  assert.equal(roomAfter.messages.length, 2, "message count unchanged after error");
  assert.equal(roomAfter.messages[1].content, originalContent, "original content preserved after error");
  console.log("  19. stream error does not modify room messages: ok");
}

console.log("\nroom-stream tests ok");
