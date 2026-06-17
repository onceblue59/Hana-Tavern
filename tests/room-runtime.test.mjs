// room-runtime.test.mjs — deterministic RoomTurnEngine coverage
import assert from "node:assert/strict";

import {
  resolveRoomSpeaker,
  advanceRoomTurnAfterAssistant,
  setRoomModeTurnState,
  setRoomCurrentSpeakerTurnState,
  toggleRoomMemberMutedTurnState
} from "../lib/room-runtime.js";

const members = [
  { id: "A", name: "爱丽丝" },
  { id: "B", name: "鲍勃" },
  { id: "C", name: "查理" }
];

const baseRoom = {
  id: "room-runtime-test",
  memberIds: ["A", "B", "C"],
  mode: "free",
  currentSpeakerId: "A",
  nextSpeakerId: "B",
  messages: []
};

{
  assert.equal(
    resolveRoomSpeaker(baseRoom, { members, requestedSpeakerId: "C" }),
    "C",
    "free mode should prefer clicked/requested speaker"
  );
  assert.equal(
    resolveRoomSpeaker({ ...baseRoom, currentSpeakerId: "missing", nextSpeakerId: "B" }, { members }),
    "B",
    "free mode should fall back to valid nextSpeakerId"
  );
  assert.equal(
    resolveRoomSpeaker({ ...baseRoom, currentSpeakerId: "missing", nextSpeakerId: "missing" }, { members }),
    "A",
    "free mode should fall back to first valid member"
  );
  console.log("  room-runtime free speaker resolution: ok");
}

{
  const calledRoom = { ...baseRoom, mode: "called", currentSpeakerId: "A", nextSpeakerId: null };
  assert.equal(
    resolveRoomSpeaker(calledRoom, { members, requestedSpeakerId: "C" }),
    "C",
    "called mode should honor requested speaker"
  );
  assert.equal(
    resolveRoomSpeaker(calledRoom, { members, requestedSpeakerId: "missing" }),
    "A",
    "called mode invalid requested speaker should fall back to current"
  );
  console.log("  room-runtime called speaker resolution: ok");
}

{
  const rrRoom = setRoomModeTurnState(baseRoom, "round_robin", members);
  assert.equal(rrRoom.currentSpeakerId, "A");
  assert.equal(rrRoom.nextSpeakerId, "B");
  assert.equal(
    resolveRoomSpeaker(rrRoom, { members, requestedSpeakerId: "C" }),
    "A",
    "round_robin should keep deterministic current turn"
  );
  const advanced = advanceRoomTurnAfterAssistant(rrRoom, "A", members);
  assert.equal(advanced.currentSpeakerId, "B", "after A speaks, current becomes B");
  assert.equal(advanced.nextSpeakerId, "C", "after A speaks, next becomes C");
  console.log("  room-runtime round_robin resolution + advance: ok");
}

{
  const muted = toggleRoomMemberMutedTurnState({ ...baseRoom, mode: "round_robin", currentSpeakerId: "A" }, "B", members);
  assert.deepEqual(muted.mutedMemberIds, ["B"]);
  assert.equal(muted.currentSpeakerId, "A");
  assert.equal(muted.nextSpeakerId, "C", "muted member should be skipped in next turn");
  console.log("  room-runtime muted member turn state: ok");
}

{
  const missingOriginal = resolveRoomSpeaker({ ...baseRoom, currentSpeakerId: "", messages: [] }, {
    members,
    actionType: "regenerate",
    messageToRegenerate: { role: "assistant", speakerId: "deleted-character" }
  });
  assert.equal(missingOriginal, "A", "regenerate should fall back when original speaker is gone");

  const forced = setRoomCurrentSpeakerTurnState({ ...baseRoom, mutedMemberIds: ["B"] }, "B", members);
  assert.equal(forced.currentSpeakerId, "B");
  assert.deepEqual(forced.mutedMemberIds, [], "forced current speaker should be unmuted");
  console.log("  room-runtime invalid/deleted speaker fallback: ok");
}

console.log("room-runtime tests ok");
