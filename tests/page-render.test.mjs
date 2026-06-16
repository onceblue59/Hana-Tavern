// Render: SSR page output
// Covers: renderPage produces valid HTML shell with key landmarks

import assert from "node:assert/strict";
import { Hono } from "hono";
import { createTestCtx, withMockFetch, withTempSettings } from "./helpers.mjs";
import { ensureStore, writeState } from "../lib/store.js";
import { createCharacter } from "../lib/characters.js";
import { createChat, getChat, writeChat } from "../lib/chats.js";
import { createRenderContext } from "../lib/render-context.js";
import { scriptJson, chatFontStyle, lastLine } from "../routes/page-data.js";
import registerPageRoutes from "../routes/page-routes.js";
import { quickSettingsEditor } from "../routes/legacy-ui/settings.js";
import { rulesEditor } from "../routes/legacy-ui/rules.js";

async function readResponseText(res) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
  }
  text += decoder.decode();
  return text;
}

// ── scriptJson: safe JSON for <script> injection ──

{
  const out = scriptJson({ a: 1, b: "<script>" });
  assert.ok(!out.includes("<script>"), "should escape <");
  assert.ok(!out.includes("</script>"), "should escape </");
  assert.equal(JSON.parse(out).a, 1);
  assert.equal(JSON.parse(out).b, "<script>");

  console.log("  scriptJson: ok");
}

// ── chatFontStyle: generated CSS vars ──

{
  const style = chatFontStyle({ chatFontSize: "18", chatFontFamily: "serif" });
  assert.ok(style.includes("--chat-font-size:18px"));
  assert.ok(style.includes("Georgia"));

  const fallback = chatFontStyle({});
  assert.ok(fallback.includes("Inter"));

  console.log("  chatFontStyle: ok");
}

// ── lastLine: last message content ──

{
  assert.equal(lastLine(null), "");
  assert.equal(lastLine({}), "");
  assert.equal(lastLine({ messages: [{ content: "hi" }] }), "hi");
  assert.equal(lastLine({ messages: [{ content: "a" }, { content: "b" }] }), "b");

  console.log("  lastLine: ok");
}

// ── createRenderContext: shapes render data ──

{
  const ctx = await createTestCtx();
  await ensureStore(ctx);

  const character = await createCharacter({ name: "渲染测试", prompt: "" }, ctx);
  const chat = await createChat(character, ctx);
  await writeState({ activeCharacterId: character.id, activeChatId: chat.id }, ctx);

  const settings = (await import("../lib/store.js")).readSettings;
  const rc = createRenderContext(character, settings ? await settings(ctx) : {});

  assert.ok(rc.character, "renderContext should include character");
  assert.equal(rc.character.name, "渲染测试");
  assert.ok(rc.settings, "renderContext should include settings");

  console.log("  createRenderContext: ok");
}

// ── page-data helpers ──

{
  const ctx = await createTestCtx();
  await ensureStore(ctx);

  const { loadPageState, inlineAvatarDataUris } = await import("../routes/page-data.js");

  // Create a character + chat, set active
  const character = await createCharacter({ name: "SSR测试", prompt: "" }, ctx);
  const chat = await createChat(character, ctx);
  await writeState({ activeCharacterId: character.id, activeChatId: chat.id }, ctx);

  const loaded = await loadPageState(ctx);
  assert.equal(loaded.state.activeCharacterId, character.id);
  assert.equal(loaded.activeCharacter.name, "SSR测试");
  assert.ok(loaded.characters.length >= 1, "at least one character loaded");
  assert.equal(loaded.characters[loaded.characters.length - 1].name, "SSR测试", "last created character present");

  // inlineAvatarDataUris should not throw (no avatar files exist, just returns empty)
  await inlineAvatarDataUris(loaded.characters, loaded.activeCharacter, loaded.settings, ctx);
  assert.ok(!loaded.activeCharacter._avatarDataUri, "no avatar file → falsy");

  console.log("  page-data loadPageState/inlineAvatarDataUris: ok");
}

// ── quick settings summary: accordion chevron, not modal trigger ──

{
  const html = quickSettingsEditor({});
  const summary = html.match(/<summary class="quick-settings-summary">[\s\S]*?<\/summary>/)?.[0] || "";
  assert.ok(summary.includes("chevron"), "summary includes the expand chevron");
  assert.ok(!summary.includes("data-open-model-modal"), "quick settings summary must not open the model modal");
  assert.ok(!summary.includes("<button"), "quick settings summary should toggle as one clickable area");

  console.log("  quick-settings summary: ok");
}

// ── rules editor: responsive accordion structure ──

{
  const html = rulesEditor({
    dialogueRules: [{ id: "d1", name: "防控偶", content: "严禁替玩家做决定。", enabled: true }],
    regexRules: [{ id: "r1", name: "结尾截断", search: "未来.*$", replace: "", scope: "ai", priority: 1, enabled: true }]
  });
  assert.ok(html.includes("rules-stack"), "rules editor uses stacked layout");
  assert.ok(html.includes("rules-accordion-title"), "rules editor uses accordion summaries");
  assert.ok(html.includes("data-add-dialogue"), "dialogue add control present");
  assert.ok(html.includes("data-open-regex-modal"), "regex modal trigger present");
  assert.ok(html.includes("data-regex-preview"), "regex live preview present");

  console.log("  rules editor accordion: ok");
}

{
  const sidebarHtml = `
    <button>模型与API设置</button>
    ${quickSettingsEditor({})}
    ${rulesEditor({ dialogueRules: [], regexRules: [] })}
  `;
  const modelIdx = sidebarHtml.indexOf("模型与API设置");
  const generalIdx = sidebarHtml.indexOf("常规设置");
  const dialogueIdx = sidebarHtml.indexOf("对话规则");
  const regexIdx = sidebarHtml.indexOf("正则处理");
  assert.ok(modelIdx >= 0 && generalIdx > modelIdx, "常规设置 follows 模型与API设置");
  assert.ok(dialogueIdx > generalIdx, "对话规则 follows 常规设置");
  assert.ok(regexIdx > dialogueIdx, "正则处理 follows 对话规则");

  console.log("  sidebar order: ok");
}

// ── POST /page action=generate-reply-stream returns SSE ──

{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const app = new Hono();
  registerPageRoutes(app, ctx);

  const character = await createCharacter({ name: "PageStream", prompt: "" }, ctx);
  const chat = await createChat(character, ctx);
  chat.messages.push({
    id: "page-stream-user",
    role: "user",
    content: "please stream via page",
    createdAt: new Date().toISOString()
  });
  await writeChat(chat, ctx);
  await writeState({ activeCharacterId: character.id, activeChatId: chat.id }, ctx);

  const encoder = new TextEncoder();
  await withTempSettings(ctx, { baseUrl: "https://example.test/v1/", apiKey: "", model: "demo-stream" }, async () => {
    await withMockFetch(async () => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"Hello"}}]}\n\n'));
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":" page"}}]}\n\n'));
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      }
    }), { status: 200, headers: { "content-type": "text/event-stream" } }), async () => {
      const body = new FormData();
      body.append("action", "generate-reply-stream");
      body.append("chatId", chat.id);
      const res = await app.request("/page", { method: "POST", body });
      assert.equal(res.status, 200);
      assert.ok(res.headers.get("Content-Type").includes("text/event-stream"));

      const text = await readResponseText(res);
      assert.ok(text.includes("event: context"), "stream includes context event");
      assert.ok(text.includes("event: delta"), "stream includes delta event");
      assert.ok(text.includes("event: final"), "stream includes final event");

      const updated = await getChat(chat.id, ctx);
      assert.equal(updated.messages.at(-1).role, "assistant");
      assert.equal(updated.messages.at(-1).content, "Hello page");
    });
  });

  console.log("  POST /page generate-reply-stream: ok");
}

console.log("page-render tests ok");
