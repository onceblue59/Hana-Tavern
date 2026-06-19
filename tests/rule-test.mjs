// quick test: automatic dialogue highlighting without legacy preset rules

import assert from "node:assert/strict";
import { applyDialogueRules, renderContent } from "../lib/message-renderer.js";

const testInputs = [
  '你好，"今天天气真好"，我们去散步吧。',
  '"我爱你"她轻声说。',
  '他说「你好」然后走开了。',
  '普通叙述文本没有引号。',
  '"第一句"然后是"第二句"。'
];

console.log("=== 台词格式化测试 ===\n");
for (const input of testInputs) {
  const raw = applyDialogueRules([], input);
  const rendered = renderContent(raw);
  console.log("输入:", input);
  console.log("规则后:", JSON.stringify(raw));
  console.log("渲染:", rendered);
  console.log("");
}

const quoted = applyDialogueRules([], '"测试一下"');
assert.ok(quoted.includes("\u200BRI\u200B"), "quoted dialogue gets RI marker");
assert.ok(quoted.includes("\u200B/RI\u200B"), "quoted dialogue gets closing RI marker");

const narration = applyDialogueRules([], "她慢慢走到窗边，望着远方的天空，眼神有些落寞。");
assert.ok(!narration.includes("\u200BRI\u200B"), "pure narration is not highlighted");

console.log("=== 标记检测 ===");
console.log("raw length:", quoted.length);
console.log("contains RI:", quoted.includes("\u200BRI\u200B"));
console.log("contains /RI:", quoted.includes("\u200B/RI\u200B"));
console.log(JSON.stringify(quoted));
