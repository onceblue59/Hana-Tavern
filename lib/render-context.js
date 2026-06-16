function characterContext(character) {
  return character ? {
    id: character.id || "",
    name: character.name || "",
    avatarPath: character.avatarPath || "",
    avatarUpdatedAt: character.avatarUpdatedAt || "",
    updatedAt: character.updatedAt || "",
    _avatarDataUri: character._avatarDataUri || ""
  } : null;
}

/**
 * createRenderContext({ session, settings, character, room, members, ... })
 *
 * Session-based signature (new):
 *   createRenderContext({ session: { type: "single"|"room", id }, settings, ... })
 *
 * Legacy signature (still supported for backward compat):
 *   createRenderContext(character, settings, extra)
 */
export function createRenderContext(...args) {
  // Detect signature: object destructuring vs positional args
  if (args.length === 1 || (args.length > 1 && args[0] !== null && typeof args[0] === "object" && "session" in args[0])) {
    return buildFromOptions(args[0] || {});
  }
  // Legacy: createRenderContext(character, settings, extra)
  return buildFromOptions({
    character: args[0],
    settings: args[1],
    session: args[2]?.session || (args[2]?.mode === "group" || args[2]?.room ? { type: "room", id: args[2]?.room?.id || "" } : null),
    room: args[2]?.room,
    members: args[2]?.members,
    activeSpeakerId: args[2]?.activeSpeakerId,
    nextSpeakerId: args[2]?.nextSpeakerId
  });
}

function buildFromOptions(opts = {}) {
  const { session, settings = {}, character, room, members, activeSpeakerId, nextSpeakerId } = opts;

  const isRoom = session?.type === "room" || !!room;
  const displayCharacter = isRoom ? null : (character || null);

  return {
    mode: isRoom ? "group" : "single",
    session: session ? { type: session.type, id: session.id } : null,
    character: characterContext(displayCharacter),
    room: room ? {
      id: room.id || "",
      title: room.name || room.title || "",
      memberIds: Array.isArray(room.memberIds) ? room.memberIds : []
    } : null,
    members: Array.isArray(members) ? members.map(characterContext).filter(Boolean) : [],
    activeSpeakerId: activeSpeakerId || "",
    nextSpeakerId: nextSpeakerId || "",
    settings: {
      userName: settings.userName || "",
      userAvatarPath: settings.userAvatarPath || "",
      userAvatarUpdatedAt: settings.userAvatarUpdatedAt || "",
      streamEnabled: settings.streamEnabled !== false,
      chatFontSize: Number(settings.chatFontSize) || 16,
      chatFontFamily: settings.chatFontFamily === "serif" ? "serif" : "sans",
      _avatarDataUri: settings._avatarDataUri || "",
      uiDensity: settings.uiDensity || "auto"
    }
  };
}
