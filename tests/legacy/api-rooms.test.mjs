// API route tests �?group room state and targeted replies

import assert from "node:assert/strict";
import { getChat } from "../../lib/chats.js";
import { createTestApp, withMockFetch, withTempSettings } from "./helpers.mjs";

const { app, ctx } = await createTestApp();

async function createCharacter(name) {
  const res = await app.request("/api/characters", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ name, prompt: `${name} 的设定` }).toString()
  });
  const body = await res.json();
  assert.ok(body.ok);
  return body.data.character;
}

const alice = await createCharacter("爱丽�?);
const bob = await createCharacter("鲍勃");

// ── POST /api/rooms : create group room with member state ──

let roomData = null;
{
  const res = await app.request("/api/rooms", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      title: "夜谈房间",
      memberIds: JSON.stringify([alice.id, bob.id])
    }).toString()
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.ok);
  assert.equal(body.data.room.name, "夜谈房间");
  assert.deepEqual(body.data.room.memberIds, [alice.id, bob.id]);
  assert.equal(body.data.chat.mode, "group");
  assert.equal(body.data.renderContext.mode, "group");
  assert.equal(body.data.renderContext.members.length, 2);
  roomData = body.data;

  console.log("  POST /api/rooms: ok");
}

// ── group send + targeted generate formats history as Name: "content" ──

{
  const sendRes = await app.request("/api/messages", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ message: "大家准备好了吗？" }).toString()
  });
  assert.equal(sendRes.status, 200);
  const sendBody = await sendRes.json();
  assert.ok(sendBody.ok);
  assert.equal(sendBody.data.renderContext.mode, "group");
  assert.equal(sendBody.data.message.speakerName, "�?);

  let requestPayload = null;
  await withTempSettings(ctx, { baseUrl: "https://example.test/v1/", apiKey: "", model: "demo-room", userName: "星殇" }, async () => {
    await withMockFetch(async (_url, init) => {
      requestPayload = JSON.parse(init.body);
      return new Response(JSON.stringify({
        choices: [{ message: { content: "我准备好了�? } }]
      }), { status: 200, headers: { "content-type": "application/json" } });
    }, async () => {
      const res = await app.request("/api/messages/generate-reply", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ chatId: roomData.chatId, targetSpeakerId: bob.id }).toString()
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.ok(body.ok);
      assert.equal(body.data.message.speakerId, bob.id);
      assert.equal(body.data.message.speakerName, bob.name);
      assert.equal(body.data.renderContext.activeSpeakerId, bob.id);
    });
  });

  assert.ok(requestPayload, "model request captured");
  const historyPrompt = requestPayload.messages.find((message) => message.role === "user")?.content || "";
  assert.ok(historyPrompt.includes('�? "大家准备好了吗？"'), "history uses named plain text format");
  assert.ok(historyPrompt.endsWith(`${bob.name}:`), "prompt asks the targeted character to speak next");

  const updated = await getChat(roomData.chatId, ctx);
  assert.equal(updated.messages.at(-1).speakerId, bob.id);
  assert.equal(updated.messages.at(-1).content, "我准备好了�?);

  console.log("  group targeted reply: ok");
}

console.log("api-rooms tests ok");
