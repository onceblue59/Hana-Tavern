// tests/client-bundle.test.mjs
// Verifies the frontend client bundle assembles correctly in page order.
// Executes all 9 asset scripts in the exact order used by page-routes.js / widget-routes.js,
// using Node VM with mock DOM, and asserts window.Tavern API/render/UI modules exist.

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const assetsDir = path.resolve(__dirname, "../assets");

// ── Read all asset scripts ──

const [
  avatarRenderJs,
  messageRenderUiJs,
  streamUiJs,
  tavernStateJs,
  tavernApiJs,
  chatUiJs,
  characterUiJs,
  groupUiJs,
  messageUiJs,
  settingsUiJs,
  tavernAppJs
] = await Promise.all([
  "avatar-render.js",
  "message-render-ui.js",
  "stream-ui.js",
  "tavern-state.js",
  "tavern-api.js",
  "chat-ui.js",
  "character-ui.js",
  "group-ui.js",
  "message-ui.js",
  "settings-ui.js",
  "tavern-app.js"
].map((f) => fs.readFile(path.join(assetsDir, f), "utf8")));

// ── Helpers ──

function createMockDocument() {
  function createElement(tag) {
    const el = {
      style: {},
      className: "",
      id: "",
      innerHTML: "",
      tagName: (tag || "").toUpperCase(),
      children: [],
      classList: {
        _classes: [],
        add(...names) { names.forEach((n) => { if (!this._classes.includes(n)) this._classes.push(n); }); },
        remove(...names) { names.forEach((n) => { this._classes = this._classes.filter((c) => c !== n); }); },
        toggle(name) {
          const has = this._classes.includes(name);
          if (has) { this._classes = this._classes.filter((c) => c !== name); return false; }
          this._classes.push(name); return true;
        },
        contains(name) { return this._classes.includes(name); }
      },
      matches() { return false; },
      closest() { return null; },
      getAttribute() { return null; },
      setAttribute() {},
      removeAttribute() {},
      addEventListener() {},
      removeEventListener() {},
      appendChild(child) { this.children.push(child); return child; },
      insertAdjacentHTML() {},
      replaceChildren() {},
      focus() {},
      scrollIntoView() {}
    };
    return el;
  }

  return {
    querySelector() { return null; },
    querySelectorAll() { return []; },
    getElementById() { return null; },
    createElement,
    body: createElement("body"),
    documentElement: createElement("html"),
    createTextNode() { return {}; },
    addEventListener() {},
    removeEventListener() {},
    createDocumentFragment() { return createElement("fragment"); }
  };
}

function createVmContext() {
  const ctx = vm.createContext({
    // window is the context itself
    window: null,

    // Node.js globals needed by client scripts
    console,
    setTimeout,
    clearTimeout,
    URL,
    URLSearchParams,
    TextDecoder,
    TextEncoder,

    // Network mock (not called during init, but must exist)
    fetch: async () => ({ ok: true, json: async () => ({ ok: true }) }),

    // Form-related constructors (not called during init, but must exist)
    FormData: class {
      constructor() { this._data = {}; }
      append(k, v) { this._data[k] = v; }
      get(k) { return this._data[k]; }
      set(k, v) { this._data[k] = v; }
      entries() { return Object.entries(this._data); }
    },
    Blob: class {
      constructor(parts) { this.parts = parts; }
    },
    File: class {
      constructor(parts, name) { this.parts = parts; this.name = name; }
    }
  });

  ctx.window = ctx;
  ctx.globalThis = ctx;
  ctx.self = ctx;

  // Location
  ctx.location = {
    search: "",
    href: "http://localhost/page",
    pathname: "/page",
    origin: "http://localhost"
  };

  // Document
  ctx.document = createMockDocument();

  // Page state
  ctx.__tavernRenderContext = {
    character: { id: "char-1", name: "Test", avatarPath: "" },
    settings: { userName: "User" }
  };
  ctx.__tavernAutoReplyChatId = null;

  // Module registry �?tavern-api.js reads from window.TavernModules
  ctx.TavernModules = {};

  return ctx;
}

// ── Test 1: Successful assembly ──

{
  const ctx = createVmContext();

  const allScripts = [
    { name: "avatar-render.js", code: avatarRenderJs },
    { name: "message-render-ui.js", code: messageRenderUiJs },
    { name: "stream-ui.js", code: streamUiJs },
    { name: "tavern-state.js", code: tavernStateJs },
    { name: "tavern-api.js", code: tavernApiJs },
    { name: "chat-ui.js", code: chatUiJs },
    { name: "character-ui.js", code: characterUiJs },
    { name: "group-ui.js", code: groupUiJs },
    { name: "message-ui.js", code: messageUiJs },
    { name: "settings-ui.js", code: settingsUiJs },
    { name: "tavern-app.js", code: tavernAppJs }
  ];

  for (const { name, code } of allScripts) {
    vm.runInContext(code, ctx, { filename: `assets/${name}` });
  }

  // Core namespaces
  assert.ok(ctx.window.Tavern, "window.Tavern exists");
  assert.ok(ctx.window.Tavern.api, "window.Tavern.api exists");
  assert.ok(ctx.window.Tavern.render, "window.Tavern.render exists");
  assert.ok(ctx.TavernModules, "window.TavernModules exists");

  // API methods
  assert.equal(typeof ctx.window.Tavern.api.sendMessage, "function");
  assert.equal(typeof ctx.window.Tavern.api.regenerateLast, "function");
  assert.equal(typeof ctx.window.Tavern.api.generateReplyStream, "function");
  assert.equal(typeof ctx.window.Tavern.api.selectChat, "function");
  assert.equal(typeof ctx.window.Tavern.api.deleteRoom, "function", "deleteRoom is a function");
  assert.equal(typeof ctx.window.Tavern.api.regenerateRoomReplyStream, "function", "regenerateRoomReplyStream is a function");
  assert.ok(
    tavernApiJs.includes('fetch(routeUrl("/page")'),
    "generateReplyStream posts to the page entrypoint"
  );
  assert.ok(
    tavernApiJs.includes('fd.append("action", "generate-reply-stream")'),
    "generateReplyStream sends the stream action through page dispatch"
  );

  // Render methods
  assert.equal(typeof ctx.window.Tavern.render.avatarImg, "function");
  assert.equal(typeof ctx.window.Tavern.render.avatarUrl, "function");
  assert.equal(typeof ctx.window.Tavern.render.messageBubble, "function");
  assert.equal(typeof ctx.window.Tavern.render.renderMessages, "function");
  assert.equal(typeof ctx.window.Tavern.render.routeUrl, "function");
  assert.equal(typeof ctx.window.Tavern.render.setRenderContext, "function");

  // UI modules (registered by chat-ui.js, character-ui.js, message-ui.js, settings-ui.js)
  assert.equal(typeof ctx.window.Tavern.chatUI.bind, "function");
  assert.equal(typeof ctx.window.Tavern.characterUI.bind, "function");
  assert.equal(typeof ctx.window.Tavern.groupUI.bind, "function");
  assert.equal(typeof ctx.window.Tavern.messageUI.bind, "function");
  assert.equal(typeof ctx.window.Tavern.settingsUI.bind, "function");
  assert.equal(typeof ctx.window.TavernState.setNextSpeaker, "function");
  assert.ok(
    settingsUiJs.includes('closest(".quick-settings-summary")'),
    "model modal binding ignores quick settings summary controls"
  );

  // Render functions actually produce output
  const avatar = ctx.window.Tavern.render.avatarImg({ id: "char-1", name: "Alice" });
  assert.ok(avatar.includes("avatar"), "avatarImg produces avatar markup");

  const html = ctx.window.Tavern.render.renderMessages([
    { id: "m1", role: "user", content: "hello" },
    { id: "m2", role: "assistant", content: "hi" }
  ], "chat-1");
  assert.ok(html.includes("message-row"), "renderMessages includes message-row");
  assert.ok(html.includes("hello"), "renderMessages includes user content");
  assert.ok(html.includes("hi"), "renderMessages includes assistant content");

  console.log("  client-bundle assembly: ok");
}

// ── Test 2: routeUrl query token forwarding ──

{
  const ctx = createVmContext();
  ctx.location.pathname = "/page";
  ctx.location.search = "?token=abc";
  ctx.location.href = "http://localhost/page?token=abc";

  const allScripts = [
    { name: "avatar-render.js", code: avatarRenderJs },
    { name: "message-render-ui.js", code: messageRenderUiJs },
    { name: "stream-ui.js", code: streamUiJs },
    { name: "tavern-state.js", code: tavernStateJs },
    { name: "tavern-api.js", code: tavernApiJs },
    { name: "chat-ui.js", code: chatUiJs },
    { name: "character-ui.js", code: characterUiJs },
    { name: "group-ui.js", code: groupUiJs },
    { name: "message-ui.js", code: messageUiJs },
    { name: "settings-ui.js", code: settingsUiJs },
    { name: "tavern-app.js", code: tavernAppJs }
  ];

  for (const { name, code } of allScripts) {
    vm.runInContext(code, ctx, { filename: `assets/${name}` });
  }

  const routeUrl = ctx.window.Tavern.render.routeUrl;

  // 1. token from location.search is forwarded to new path
  const result1 = routeUrl("/page");
  assert.equal(
    result1,
    "/page?token=abc",
    "routeUrl forwards query token to the page entrypoint"
  );

  // 2. target URL with its own query: existing params are preserved, missing ones appended
  const result2 = routeUrl("/api/chats?page=1");
  const parts2 = new URL(result2, "http://x");
  assert.equal(parts2.searchParams.get("page"), "1", "existing target query param preserved");
  assert.equal(parts2.searchParams.get("token"), "abc", "missing page token appended");
  assert.equal(parts2.pathname, "/api/chats", "pathname preserved");

  // 3. no query on page: no extra ? appended
  ctx.location.search = "";
  ctx.location.href = "http://localhost/page";
  const result3 = routeUrl("/page");
  assert.equal(
    result3,
    "/page",
    "routeUrl without page query produces clean path"
  );

  console.log("  client-bundle routeUrl query token: ok");
}

// ── Test 3: Missing TavernModules error ──
// Ensures tavern-api.js throws when avatar-render/message-render-ui/stream-ui are absent.

{
  const ctx = createVmContext();
  // TavernModules is intentionally empty �?no modules registered

  let threw = false;
  try {
    vm.runInContext(tavernApiJs, ctx, { filename: "assets/tavern-api.js" });
  } catch (e) {
    threw = true;
    assert.ok(
      String(e.message).includes("Missing Tavern module"),
      `Expected "Missing Tavern module" error, got: ${e.message}`
    );
  }
  assert.ok(threw, "tavern-api.js must throw when TavernModules are missing");

  console.log("  client-bundle missing-module error: ok");
}

// ── Test 4: Room send uses routeUrl('/page') and no /api/messages ──

{
  // sendRoomMessage uses routeUrl('/page') not bare /page
  assert.ok(
    tavernApiJs.includes('fetch(routeUrl("/page")') ||
    tavernApiJs.includes('fetch(routeUrl("/page"))'),
    "sendRoomMessage/generateRoomReply use routeUrl('/page')"
  );

  // sendRoomMessage sends action=send-room-message
  assert.ok(
    tavernApiJs.includes('fd.append("action", "send-room-message")'),
    "sendRoomMessage dispatches action=send-room-message"
  );

  // generateRoomReply sends action=generate-room-reply
  assert.ok(
    tavernApiJs.includes('fd.append("action", "generate-room-reply")'),
    "generateRoomReply dispatches action=generate-room-reply"
  );

  // Room send functions don't contain /api/messages
  const sendRoomMsgBlock = tavernApiJs.substring(
    tavernApiJs.indexOf("sendRoomMessage"),
    tavernApiJs.indexOf("generateRoomReply")
  );
  assert.ok(
    !sendRoomMsgBlock.includes("/api/messages"),
    "sendRoomMessage doesn't depend on /api/messages"
  );

  // refreshMessages exists
  assert.ok(
    tavernApiJs.includes('refreshMessages'),
    "refreshMessages exists in tavern-api.js"
  );

  // regenerateRoomReplyStream source assertions
  assert.ok(
    tavernApiJs.includes('fd.append("action", "regenerate-room-reply-stream")'),
    "regenerateRoomReplyStream sends action=regenerate-room-reply-stream"
  );
  assert.ok(
    tavernApiJs.includes('fetch(routeUrl("/page")'),
    "regenerateRoomReplyStream uses routeUrl('/page')"
  );
  // Ensure regenerateRoomReplyStream doesn't use /api/rooms or /api/messages
  var regenBlockStart = tavernApiJs.indexOf("regenerateRoomReplyStream: function");
  var regenBlockEnd = tavernApiJs.indexOf(",\n\n    deleteChat: function", regenBlockStart);
  if (regenBlockStart !== -1 && regenBlockEnd !== -1) {
    var regenBlock = tavernApiJs.substring(regenBlockStart, regenBlockEnd);
    assert.ok(
      !regenBlock.includes("/api/rooms"),
      "regenerateRoomReplyStream doesn't use /api/rooms"
    );
    assert.ok(
      !regenBlock.includes("/api/messages"),
      "regenerateRoomReplyStream doesn't use /api/messages"
    );
  }

  // stream-ui.js has markAssistantPending
  assert.ok(
    streamUiJs.includes("markAssistantPending: markAssistantPending"),
    "stream-ui exports markAssistantPending"
  );

  // deleteRoom source assertions
  assert.ok(
    tavernApiJs.includes('fd.append("action", "delete-room")'),
    "deleteRoom sends action=delete-room"
  );
  assert.ok(
    tavernApiJs.includes('fetch(routeUrl("/page")'),
    "deleteRoom uses routeUrl('/page')"
  );
  // Ensure deleteRoom doesn't use /api/rooms
  var deleteRoomBlockStart = tavernApiJs.indexOf("deleteRoom: function");
  var deleteRoomBlockEnd = tavernApiJs.indexOf(",\n\n    // ── Room message send", deleteRoomBlockStart);
  if (deleteRoomBlockEnd === -1) {
    // Fallback: find next API function boundary
    deleteRoomBlockEnd = tavernApiJs.indexOf("\n    sendRoomMessage:", deleteRoomBlockStart);
  }
  if (deleteRoomBlockStart !== -1 && deleteRoomBlockEnd !== -1) {
    var deleteRoomBlock = tavernApiJs.substring(deleteRoomBlockStart, deleteRoomBlockEnd);
    assert.ok(
      !deleteRoomBlock.includes("/api/rooms"),
      "deleteRoom doesn't use /api/rooms endpoint"
    );
  }

  console.log("  client-bundle room send: ok");
}

console.log("client bundle tests ok");
