# V2 Beta 功能缺口表

基于 2026-06-15 V2 Alpha 代码基线评估。每项标注当前状态、缺口、验收方式。

---

## 一、必须补齐

### 1. 单聊发送 + 流式生成

| 维度 | 状态 |
|---|---|
| 后端 `send-message` action | 已实现，位于 `routes/actions/messages/send-actions.js` |
| 后端 `generate-reply` action | 已实现，调用 `reply-service.js` |
| SSE 流式路径 `generate-reply-stream` | 已在 page-routes 注册 |
| 前端 `composer` 提交 + 流式渲染 | 已实现 |
| 前端 spinner → 原位流式更新 | 已实现 |
| **缺口** | 已覆盖 |
| **验收方式** | 对 mock app 发起 action=send-message → action=generate-reply-stream，断言 SSE context/delta/final，消息追加 |
| **对应测试** | `page-single-flow.test.mjs` |

### 2. 单聊重新生成原位更新

| 维度 | 状态 |
|---|---|
| 后端 `regenerate-last` action | 已实现 |
| 前端重新生成按钮 + 原位 spinner | 已实现 |
| **缺口** | 已覆盖 |
| **验收方式** | 发起 regenerate-reply-stream，断言同一条 message 被原位替换、content 更新、allVersions 增长 |
| **对应测试** | `page-single-flow.test.mjs` |

### 3. 房间流式生成

| 维度 | 状态 |
|---|---|
| 后端 `send-room-message` action | 已实现 |
| 后端 `generate-room-reply` action | 已实现（含 round-robin 推进） |
| SSE 流式路径 `generate-room-reply-stream` | 已在 page-routes 注册 |
| 前端房间 composer + 流式渲染 | 已实现 |
| **缺口** | 已覆盖 |
| **验收方式** | 创建房间 → send-room-message → generate-room-reply-stream，断言 SSE context/delta/final，speakerId 匹配当前发言人 |
| **对应测试** | `page-room-flow.test.mjs` |

### 4. 房间重新生成原位更新

| 维度 | 状态 |
|---|---|
| 后端 `regenerate-room-reply` action | 已实现 |
| SSE 流式路径 `regenerate-room-reply-stream` | 已在 page-routes 注册 |
| 前端重新生成按钮 | 已实现 |
| **缺口** | 已覆盖 |
| **验收方式** | 指定 messageId → regenerate-room-reply-stream，断言同一条 message 被替换、room.messages.length 不变 |
| **对应测试** | `page-room-flow.test.mjs` |

### 5. 角色导入格式覆盖

| 维度 | 状态 |
|---|---|
| 后端 `import-character` action | 已实现 |
| 支持 `.json` / `.txt` / `.md` | 通过 `parseCharacterInput` |
| 支持 `.png` / `.jpg` / `.webp` | PNG 已实现，JPG/WebP 通过 fallback 路径创建无 avatar 角色 |
| 支持 `.png` PNG 角色卡 | 通过 `extractAvatarFromZip` |
| **缺口** | 已覆盖 |
| **验收方式** | JSON/TXT/MD：cardText 导入，断言 name/prompt 正确。PNG：构造含 tEXt chunk 的 PNG buffer，断言 avatarPath 被提取。JPG/WebP：验证不崩溃、无 avatar。空导入：返回 `{ ok: false }` |
| **对应测试** | `page-character-import-flow.test.mjs` |

### 6. 角色删除

| 维度 | 状态 |
|---|---|
| 后端 `delete-character` action | 已实现，清理 chat 文件和状态 |
| **缺口** | 无测试覆盖 |
| **验收方式** | 创建角色 → delete-character，断言角色文件被删除、chat 被清理、当前状态被清空或回退 |
| **对应测试** | 尚未覆盖 |

### 7. 设置保存 + boot data 回读

| 维度 | 状态 |
|---|---|
| `save-settings` action | 已实现，保留未提交字段 |
| `save-user-profile` action | 已实现 |
| `save-url-key` action | 已实现 |
| `test-model` / `refresh-models` action | 已实现（无测试，需 mock fetch） |
| **缺口** | 已覆盖（除 test-model/refresh-models） |
| **验收方式** | save-settings + save-user-profile → v2-state，断言 baseUrl/model/temperature/streamEnabled/userName/userPersona 均回读一致 |
| **对应测试** | `page-settings-rules-flow.test.mjs` |

### 8. 规则保存 + 回读

| 维度 | 状态 |
|---|---|
| 对话规则 CRUD（11 个 action） | 全部已实现 |
| 预设规则 `add-preset-rule` | 已实现 |
| 正则规则 CRUD + 导入 | 已实现 |
| **缺口** | 已覆盖 |
| **验收方式** | add-dialogue-rule → v2-state 回读 name/content/enabled；add-regex-rule → v2-state 回读 search/replace/scope/priority；非法正则返回 `{ ok: false }` 且不写入 |
| **对应测试** | `page-settings-rules-flow.test.mjs`（回读 + 非法正则负向）|

### 9. 房间创建 → 选择 → 发消息 → 流式生成 → 房间切换 全闭环

| 维度 | 状态 |
|---|---|
| 各环节 action | 全部已实现 |
| **缺口** | 没有一个测试串联完整用户路径：创建角色 A/B → 创建房间 → 选择房间 → 发消息 → 生成回复 → 切另一个房间 → 回来 |
| **验收方式** | 一条测试覆盖完整闭环 |
| **对应测试** | 尚未覆盖 |

---

## 二、已有但需验收

### 10. Edit/Delete 消息

| 维度 | 状态 |
|---|---|
| 后端 action | 已实现，走 `lib/message-target.js` |
| 前端按钮 + 编辑表单 | 已实现 |
| 测试覆盖 | `actions-message.test.mjs` 覆盖 single/room edit + delete |
| **验收** | 通过。确认单聊 + 房间编辑/删除在 POST /page 路径下正常工作 |

### 11. Room target 消息解析

| 维度 | 状态 |
|---|---|
| `lib/message-target.js` | 已实现，优先 roomId 降级 chatId |
| 测试覆盖 | 涵盖在 edit/delete 测试中 |
| **验收** | 通过 |

### 12. currentSession 状态同步

| 维度 | 状态 |
|---|---|
| `setSessionUpdate()` | 已实现 |
| 各 action 使用情况 | character-actions / chat-actions / room-actions / send-actions 均已使用 |
| 测试覆盖 | `session-state.test.mjs` 6 项全部通过 |
| **验收** | 通过 |

### 13. SSE stream action 注册

| 维度 | 状态 |
|---|---|
| 4 个 stream action | 已在 page-routes 注册 |
| 前端 readSse | 已实现 |
| **缺口** | 无 mock SSE 测试（需要 mock fetch ReadableStream） |
| **验收方式** | 可延期到 Beta 中期，当前确认注册路径正确即可 |

---

## 三、暂缓

| 项 | 原因 |
|---|---|
| Asset 拆分 (transport.js / messages.js) | 见 V2_CLEAN_RUNTIME.md 第 5 条，需要有构建脚本后再做 |
| UI 重设计 | V2 约束为 UI-Lock，不改布局/颜色/交互位置 |
| 非核心体验增强 | 不满足"用户路径闭环"的均延后 |
| Inspector / modal 对齐 V1 行为 | 当前功能可用即可，视觉迁移优先级低 |
| `test-model` / `refresh-models` mock 测试 | 涉及外部 HTTP，可延后 |
| SSE mock 测试 | 需要 mock ReadableStream，工具开销大，延后 |

---

## 四、Current Beta Test Baseline

`npm run test:v2` currently runs **15 test files with 0 failures**.

### POST /page high-risk flows covered (Step G)

- **Single chat flow**: `send-message` → `generate-reply-stream` (SSE context/delta/final) → `regenerate-reply-stream` (in-place replacement, version tracking) → `v2-state` session readback.
- **Room flow**: `create-room` (session switch to room) → `send-room-message` (user message in room.messages) → `generate-room-reply-stream` (SSE with speakerId) → `regenerate-room-reply-stream` (in-place, count unchanged) → `v2-state` room session readback.
- **Settings/rules readback**: `save-settings` + `save-user-profile` → `add-dialogue-rule` + `add-regex-rule` → `v2-state` readback (all settings, dialogue rules, regex rules). Invalid regex rejection (`{ ok: false }`, not persisted).
- **Character import**: JSON (`chara_card_v2`), TXT (YAML-like), MD (heading extraction), PNG (tEXt `chara` metadata + avatar extraction), JPG/WebP (fallback without avatar), empty import rejection.

### Constraint verification

Legacy `/api/*` remains outside `test:v2`. All POST /page flows use mock fetch instead of live API calls. No UI files were modified.

---

## 五、Next Beta Work

The next phase may begin functional Beta completion. Prefer adding or updating
POST /page tests before changing runtime behavior.

### Priority order

1. **Verify UI parity** against V1 UI-Lock for the already covered flows.
2. **Fix any Beta functionality gaps** exposed by manual use.
3. **Add focused tests** for each fixed gap.
4. **Defer client asset splitting** until a stable build/stitch step exists.

### Remaining gaps after Step G

- Character delete (`delete-character`): no POST /page test.
- Chat CRUD (`new-chat`, `select-chat`, `delete-chat`): no POST /page test.
- Room full loop: create → select → send → generate → **switch to another room** → back: no test.
- `test-model` / `refresh-models`: involve external HTTP, mock needed.
- SSE mock test: tooling overhead, deferred.

---

## 六、测试覆盖汇总

| 测试文件 | 断言数 | 缺口 |
|---|---|---|
| `v2-alpha.test.mjs` | 11 项 | 无（结构 + 边界断言） |
| `page-single-flow.test.mjs` | 6 项 | 无（G-1 新增） |
| `page-room-flow.test.mjs` | 6 项 | 无（G-2 新增） |
| `page-settings-rules-flow.test.mjs` | 8 项 | 无（G-3 新增） |
| `page-character-import-flow.test.mjs` | 9 项 | 无（G-4 新增） |
| `session-state.test.mjs` | 6 项 | 无 |
| `room-store.test.mjs` | 12 项 | 无 |
| `room-actions.test.mjs` | 39 项 | 已覆盖 handler 级，POST /page 路径由 `page-room-flow` 覆盖 |
| `reply-service.test.mjs` | 全通过 | 未覆盖 stream 分支（SSE mock 已延后） |
| `page-render.test.mjs` | 8 项 | 无 |
| `message-renderer.test.mjs` | 全通过 | 无 |
| `actions-character.test.mjs` | 3 项 | 缺 list/get/create/delete |
| `actions-message.test.mjs` | 8 项 | 缺 send/generate/regenerate（由 `page-single-flow` 覆盖） |
| `actions-settings.test.mjs` | 4 项 | 缺 test-model/refresh-models |
| `rule-test.mjs` | 5 项 | 缺规则 CRUD 全路径 |
