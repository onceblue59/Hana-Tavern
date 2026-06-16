import assert from "node:assert/strict";
import { applyDialogueRules } from "../lib/message-renderer.js";

const OPEN = "\u200BRI\u200B";
const CLOSE = "\u200B/RI\u200B";

function format(input) {
  return applyDialogueRules([], input);
}

function highlighted(input) {
  return format(input).includes(OPEN) && format(input).includes(CLOSE);
}

function highlightedText(input) {
  const output = format(input);
  const start = output.indexOf(OPEN);
  const end = output.indexOf(CLOSE);
  return start >= 0 && end > start
    ? output.slice(start + OPEN.length, end)
    : "";
}

assert.equal(highlighted("她微微一笑，抬头看向窗外。"), false);
assert.equal(highlighted("伊蕾娜看向窗外。"), false);
assert.equal(highlighted("我走到窗边。"), false);

assert.equal(highlighted("嗯，我知道了。"), true);
assert.equal(highlighted("你今天要去哪？"), true);
assert.equal(highlighted("好吧。"), true);

assert.equal(highlighted("（她抬起头）她看向窗外。"), false);
assert.equal(highlighted("（她抬起头）嗯，我知道了。"), true);
assert.equal(format("（她抬起头）嗯，我知道了。").startsWith("（她抬起头）"), true);

assert.equal(highlightedText("伊蕾娜: 今天要去哪？"), "\"今天要去哪？\"");

const quoted = format("她说「你好，旅行者。」然后离开。");
assert.equal(quoted.includes(`${OPEN}"你好，旅行者。"${CLOSE}`), true);
assert.equal(quoted.includes(`${OPEN}"她说`), false);

console.log("dialogue classifier ok");
