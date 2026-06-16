// P0 tests: currentSession state model — backward-compatible session resolution

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {
  ensureStore, readState, writeState,
  resolveSession, setSessionUpdate,
  defaultState
} from "../lib/store.js";

const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "hana-tavern-session-test-"));
const ctx = { dataDir };

await ensureStore(ctx);

// ── resolveSession: currentSession takes priority ──

{
  // Room session via currentSession
  const session = resolveSession({ currentSession: { type: "room", id: "room-abc" } });
  assert.deepEqual(session, { type: "room", id: "room-abc" });

  // Single session via currentSession
  const session2 = resolveSession({ currentSession: { type: "single", id: "char-xyz" } });
  assert.deepEqual(session2, { type: "single", id: "char-xyz" });

  console.log("  resolveSession with currentSession: ok");
}

// ── resolveSession: legacy fallback ──

{
  // Legacy group mode
  const session = resolveSession({ activeMode: "group", activeRoomId: "room-old", activeCharacterId: "char-a" });
  assert.deepEqual(session, { type: "room", id: "room-old" });

  // Legacy single mode
  const session2 = resolveSession({ activeMode: "single", activeCharacterId: "char-a" });
  assert.deepEqual(session2, { type: "single", id: "char-a" });

  // No session at all
  const session3 = resolveSession({});
  assert.equal(session3, null);

  // Null input
  const session4 = resolveSession(null);
  assert.equal(session4, null);

  console.log("  resolveSession legacy fallback: ok");
}

// ── setSessionUpdate: maps session → state update ──

{
  const roomUpdate = setSessionUpdate({ type: "room", id: "room-1" });
  assert.deepEqual(roomUpdate.currentSession, { type: "room", id: "room-1" });
  assert.equal(roomUpdate.activeMode, "group");
  assert.equal(roomUpdate.activeRoomId, "room-1");
  // activeCharacterId should NOT be set by room update
  assert.equal(roomUpdate.activeCharacterId, undefined);

  const singleUpdate = setSessionUpdate({ type: "single", id: "char-1" });
  assert.deepEqual(singleUpdate.currentSession, { type: "single", id: "char-1" });
  assert.equal(singleUpdate.activeMode, "single");
  assert.equal(singleUpdate.activeRoomId, null);
  assert.equal(singleUpdate.activeCharacterId, "char-1");
  assert.equal(singleUpdate.nextSpeakerId, null);

  const nullUpdate = setSessionUpdate(null);
  assert.equal(nullUpdate.currentSession, null);
  assert.equal(nullUpdate.activeMode, "single");
  assert.equal(nullUpdate.activeCharacterId, null);

  console.log("  setSessionUpdate: ok");
}

// ── Round-trip: write then read state with currentSession ──

{
  const state = { ...defaultState, currentSession: { type: "room", id: "room-rt" }, activeChatId: "chat-rt" };
  await writeState(state, ctx);

  const read = await readState(ctx);
  assert.deepEqual(read.currentSession, { type: "room", id: "room-rt" });
  assert.equal(read.activeChatId, "chat-rt");

  // resolveSession uses currentSession, not the legacy activeMode field
  const session = resolveSession(read);
  assert.deepEqual(session, { type: "room", id: "room-rt" });

  console.log("  round-trip with currentSession: ok");
}

// ── Round-trip: legacy state without currentSession ──

{
  const legacyState = {
    ...defaultState,
    activeMode: "group",
    activeRoomId: "room-legacy",
    activeCharacterId: "char-legacy",
    activeChatId: "chat-legacy"
  };
  // Ensure currentSession is null
  legacyState.currentSession = null;
  await writeState(legacyState, ctx);

  const read = await readState(ctx);
  const session = resolveSession(read);
  assert.deepEqual(session, { type: "room", id: "room-legacy" }, "legacy state resolved correctly");

  console.log("  legacy state round-trip: ok");
}

// ── writeState with setSessionUpdate ──

{
  const state = await readState(ctx);
  const updated = { ...state, ...setSessionUpdate({ type: "single", id: "char-new" }) };
  await writeState(updated, ctx);

  const read = await readState(ctx);
  assert.deepEqual(read.currentSession, { type: "single", id: "char-new" });
  assert.equal(resolveSession(read)?.type, "single");

  console.log("  writeState with setSessionUpdate: ok");
}

console.log("\nsession state tests ok");
