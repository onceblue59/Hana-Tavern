// Regression tests for lib/message-renderer.js
// Covers: escapeHtml, renderContent, applyDialogueRules (dialogue/narration),
// messageBubble, renderMessages stability
import assert from "node:assert/strict";
import {
  escapeHtml,
  escapeAttr,
  renderContent,
  applyDialogueRules,
  getPresetDefs,
  createPresetRule,
  createCustomRule,
  messageBubble,
  renderMessages,
  avatarUrl,
  avatarImg
} from "../lib/message-renderer.js";

// ── escapeHtml ──

{
  const input = '<script>alert("xss")</script>';
  const out = escapeHtml(input);
  assert.ok(!out.includes("<script>"), "should strip <script>");
  assert.ok(out.includes("&lt;script&gt;"), "should encode < and >");
  assert.ok(out.includes("&quot;xss&quot;"), "should encode quotes");
}

{
  assert.equal(escapeHtml(null), "", "null → empty");
  assert.equal(escapeHtml(undefined), "", "undefined → empty");
  assert.equal(escapeHtml(0), "0", "0 → '0'");
}

// ── renderContent ──

{
  const text = "你好\n世界";
  const out = renderContent(text);
  assert.ok(out.includes("<br>"), "newlines → <br>");
  assert.ok(!out.includes("\n"), "raw newlines removed");
}

{
  const text = "\u200BRI\u200B\"对话内容\"\u200B/RI\u200B";
  const out = renderContent(text);
  assert.ok(out.includes('style="color:orange"'), "RI markers → orange span");
  assert.ok(!out.includes("\u200BRI"), "RI markers stripped");
}

// ── applyDialogueRules: quote wrapping ──

{
  // Japanese quotes 「」
  const input = "她说「你好，好久不见」然后笑了。";
  const out = applyDialogueRules([], input);
  assert.ok(out.includes("​RI​"), "japanese quotes wrapped with RI markers");
  assert.ok(!out.includes("「"), "original quotes stripped");
}

{
  // English quotes ""
  const input = '她说"你好"然后笑了。';
  const out = applyDialogueRules([], input);
  assert.ok(out.includes("​RI​"), "english quotes wrapped");
}

{
  // No quotes — should not add OR markers on narration
  const input = "她慢慢走到窗边，望着远方的天空，眼神有些落寞。";
  const out = applyDialogueRules([], input);
  // Should NOT have RI markers because it's all narration
  assert.ok(!out.includes("​RI​"), "pure narration should not get quote markers");
}

{
  // Mixed: dialogue line followed by narration
  const input = "「你来了。」她微微侧过头，声音里带着一丝笑意。";
  const out = applyDialogueRules([], input);
  // The unquoted part (narration after the speaker marker) should remain
  assert.ok(out.includes("侧过头"), "narration after quote preserved");
}

// ── applyDialogueRules: narration-control preset ──

{
  const rules = [createPresetRule("narration-control")];
  rules[0].params.density = 0; // remove ALL narration
  const input = "（她轻轻叹了口气）\n「你好。」";
  const out = applyDialogueRules(rules, input);
  // Bracket content removed
  assert.ok(!out.includes("轻轻叹"), "brackets stripped with density=0");
  // But dialogue should remain (note: RI markers will wrap it)
}

{
  const rules = [createPresetRule("narration-control")];
  rules[0].params.density = 1; // keep ALL narration
  const input = "（她轻轻叹了口气）\n「你好。」";
  const out = applyDialogueRules(rules, input);
  // Bracket content stripped (de-bracketing), content preserved
  assert.ok(out.includes("轻轻叹"), "de-bracketed content preserved with density=1");
}

// ── applyDialogueRules: blank-compress preset ──

{
  const rules = [createPresetRule("blank-compress")];
  rules[0].params.maxLines = 1;
  const input = "第一段\n\n\n\n第二段";
  const out = applyDialogueRules(rules, input);
  assert.ok(!out.includes("\n\n\n"), "multiple blank lines compressed");
  assert.equal((out.match(/\n/g) || []).length, 1, "single newline left");
}

// ── applyDialogueRules: custom find/replace ──

{
  const rules = [createCustomRule("test-rule")];
  rules[0].find = "敏感词";
  rules[0].replace = "***";
  const input = "这里包含敏感词，需要处理。";
  const out = applyDialogueRules(rules, input);
  assert.ok(!out.includes("敏感词"), "custom find/replace applied");
  assert.ok(out.includes("***"), "replacement text present");
}

{
  // Regex mode
  const rules = [createCustomRule("regex-rule")];
  rules[0].find = "[ABC]\\d+";
  rules[0].replace = "[已过滤]";
  rules[0].useRegex = true;
  const input = "型号A123和B456测试";
  const out = applyDialogueRules(rules, input);
  assert.ok(!out.includes("A123"), "regex A123 replaced");
  assert.ok(!out.includes("B456"), "regex B456 replaced");
  assert.ok(out.includes("[已过滤]"), "regex replacement present");
}

// ── messageBubble: stable HTML output ──

{
  const character = { id: "test-char", name: "测试角色" };
  const message = { id: "msg-1", role: "assistant", content: "你好，我是测试角色。" };
  const settings = { userName: "用户" };
  const html = messageBubble(message, character, settings, "chat-1", false);

  assert.ok(html.includes("message-row assistant"), "assistant class");
  assert.ok(!html.includes("message-meta"), "no sender label inside bubble");
  assert.ok(!html.includes(">测<"), "assistant fallback avatar initial is hidden in message rows");
  assert.ok(html.includes("data-msg-id=\"msg-1\""), "message id attr");
  assert.ok(html.includes("你好，我是测试角色。"), "message content");
  assert.ok(!html.includes("↻"), "no regen button when not last");
}

{
  const character = { id: "test-char", name: "测试角色" };
  const message = { id: "msg-2", role: "user", content: "你好" };
  const settings = { userName: "用户" };
  const html = messageBubble(message, character, settings, "chat-1", false);

  assert.ok(html.includes("message-row user"), "user class");
  assert.ok(!html.includes("message-meta"), "no sender label inside bubble");
  assert.ok(!html.includes(">用<"), "user fallback avatar initial is hidden in message rows");
  assert.ok(!html.includes("✎"), "no edit button for user messages");
}

{
  // Last assistant message shows regen button
  const character = { id: "test-char", name: "测试角色" };
  const message = { id: "msg-3", role: "assistant", content: "回复" };
  const html = messageBubble(message, character, {}, "chat-1", true);
  assert.ok(html.includes("↻"), "regen button on last assistant");
}

{
  // Error message shows regen (retry) button
  const character = { id: "test-char", name: "测试角色" };
  const message = { id: "msg-4", role: "assistant", content: "错误", error: true };
  const html = messageBubble(message, character, {}, "chat-1", false);
  assert.ok(html.includes("↻"), "regen/retry button on error message");
}

// ── renderMessages: output stability ──

{
  const chat = {
    id: "chat-1",
    messages: [
      { id: "m1", role: "assistant", content: "你好！" },
      { id: "m2", role: "user", content: "今天天气怎么样？" },
      { id: "m3", role: "assistant", content: "阳光很好呢。" }
    ]
  };
  const character = { id: "char-1", name: "天气播报员" };
  const settings = {};

  const html = renderMessages(chat, character, settings);
  assert.ok(html.includes("你好！"), "first message rendered");
  assert.ok(html.includes("今天天气怎么样？"), "second message rendered");
  assert.ok(html.includes("阳光很好呢。"), "third message rendered");
  // Last assistant should have regen
  assert.ok(html.includes("value=\"regenerate-last\""), "regen form on last assistant");
}

{
  // Empty chat
  const chat = { id: "chat-1", messages: [] };
  const character = { id: "char-1", name: "角色" };
  const html = renderMessages(chat, character, {});
  assert.ok(html.includes("empty large"), "empty chat placeholder");
  assert.ok(html.includes("这里会显示"), "empty chat text");
}

{
  // Dialogue rules applied during render
  const chat = {
    id: "chat-1",
    messages: [
      { id: "m1", role: "assistant", content: "「你好。」" }
    ]
  };
  const character = { id: "char-1", name: "角色" };
  const html = renderMessages(chat, character, {});
  // The RI markers should be rendered as orange spans via renderContent
  assert.ok(html.includes('style="color:orange"'), "dialogue rules applied in renderMessages");
}

// ── getPresetDefs ──

{
  const defs = getPresetDefs();
  assert.ok(defs["narration-control"], "narration-control preset exists");
  assert.ok(defs["blank-compress"], "blank-compress preset exists");
}

// ── avatar helpers ──

{
  const entity = { id: "char-abc", avatarPath: "avatar.png", avatarUpdatedAt: "2026-01-01" };
  const url = avatarUrl(entity);
  assert.ok(url.includes("char-abc"), "avatar url includes char id");
  assert.ok(url.includes("2026"), "avatar url includes cache buster");
}

{
  const entity = { _avatarDataUri: "data:image/png;base64,AAAA" };
  const url = avatarUrl(entity);
  assert.equal(url, "data:image/png;base64,AAAA", "data URI passed through");
}

{
  const entity = { userName: "测试用户", userAvatarPath: "user/avatar.png", userAvatarUpdatedAt: "2026" };
  const url = avatarUrl(entity, "user");
  assert.ok(url.includes("avatar/user"), "user avatar url correct");
}

{
  const html = avatarImg({ userName: "星殇" }, { kind: "user" });
  assert.ok(html.includes("星") || html.includes("initial"), "user avatar fallback to initial");
}

// ── Room / group message rendering ──

{
  // Room assistant message shows speaker name when mode === "group"
  const members = [
    { id: "char-a", name: "爱丽丝" },
    { id: "char-b", name: "鲍勃" }
  ];
  const message = { id: "rm1", role: "assistant", speakerId: "char-a", speakerName: "爱丽丝", content: "大家好，我是爱丽丝。" };
  const character = members[0];
  const settings = { userName: "星殇" };
  const options = { mode: "group", members };
  const html = messageBubble(message, character, settings, "room-1", false, options);

  assert.ok(html.includes("爱丽丝"), "room assistant shows speaker name");
  assert.ok(html.includes("message-speaker"), "room assistant has .message-speaker element");
  assert.ok(html.includes("大家好，我是爱丽丝。"), "message content rendered");
}

{
  // Room user message does not show speaker name (only avatar on right)
  const members = [
    { id: "char-a", name: "爱丽丝" },
    { id: "char-b", name: "鲍勃" }
  ];
  const userMsg = { id: "rm2", role: "user", speakerId: "__user", speakerName: "星殇", content: "你们好" };
  const character = members[0];
  const settings = { userName: "星殇" };
  const options = { mode: "group", members };
  const html = messageBubble(userMsg, character, settings, "room-1", false, options);

  assert.ok(html.includes("你们好"), "room user message content rendered");
  assert.ok(!html.includes("message-speaker"), "room user has no speaker name label");
  assert.ok(html.includes("message-row user"), "room user has user class");
}

{
  // Single chat messages unaffected by group options
  const character = { id: "single-char", name: "单聊角色" };
  const msg = { id: "sm1", role: "assistant", content: "单聊回复" };
  const html = messageBubble(msg, character, {}, "chat-1", true);

  assert.ok(html.includes("单聊回复"), "single chat content rendered");
  assert.ok(!html.includes("message-speaker"), "single chat no speaker label");
  assert.ok(html.includes("↻"), "single chat assistant has regen");
}

{
  // renderMessages with group options passes them through
  const members = [
    { id: "char-a", name: "爱丽丝" },
    { id: "char-b", name: "鲍勃" }
  ];
  const roomChat = {
    id: "room-1",
    mode: "group",
    messages: [
      { id: "r1", role: "user", speakerId: "__user", speakerName: "星殇", content: "hello" },
      { id: "r2", role: "assistant", speakerId: "char-a", speakerName: "爱丽丝", content: "hello!" }
    ]
  };
  const character = members[0];
  const html = renderMessages(roomChat, character, {}, { mode: "group", members });

  assert.ok(html.includes("hello"), "room user message rendered via renderMessages");
  assert.ok(html.includes("hello!"), "room assistant message rendered via renderMessages");
  assert.ok(html.includes("message-speaker"), "speaker label rendered via renderMessages");
}

console.log("message-renderer tests ok");

