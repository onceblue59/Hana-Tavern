# Hana Tavern Plugin — Full Project Scan & Bug Fix Brief

> 目标：全量审查插件代码，发现并修复所有 Bug 与潜在问题，输出修改建议或直接生成修复后的文件。
> 项目说明给 GPT-5.5（或其他强模型）阅读。你将被交付整个项目源码，理解架构后进行系统性扫描。

---

## 项目概况

Hana Tavern 是一个运行在 HanaAgent 插件系统内的**文字角色扮演酒馆**插件，v0.5.0。纯 SSR + 内联 JS 架构，无 bundler、无框架、无 npm build 步骤。后端用 Hono 框架，前端是 Vanilla JS IIFE。

### 包结构

```
hana-tavern/
├── index.js              — 插件生命周期 onload/onunload
├── manifest.json         — 插件清单（trust=full-access, capabilities=[session, model.sample]）
├── package.json          — type=module, 依赖仅 hono
├── lib/                  — 后端核心逻辑（纯函数）
│   ├── store.js          — 文件路径、JSON 读写、状态机
│   ├── characters.js     — 角色 CRUD + 角色卡解析
│   ├── chats.js          — 单聊 CRUD + 消息追加
│   ├── rooms.js          — 房间 CRUD + 消息追加/替换（Room-First 存储）
│   ├── group-chat.js     — 群聊发言选择器、历史格式化
│   ├── llm.js            — System Prompt 构建
│   ├── reply-service.js  — 统一回复生成（HTTP/SSE）
│   ├── message-renderer.js — SSR 消息渲染、头像工具
│   ├── render-context.js  — window.__tavernRenderContext 构建
│   ├── rules.js          — 对话规则 + 正则规则引擎
│   └── ...
├── routes/
│   ├── page-routes.js    — GET/POST /page（核心 SSR + 动作分发）
│   ├── page-data.js      — 页面状态加载、头像内联
│   ├── room-stream-routes.js — 房间 SSE 流式回复
│   ├── stream-routes.js  — 单聊 SSE 流式回复
│   ├── asset-routes.js   — 静态资源（头像/图片）
│   ├── widget-routes.js  — /widget 小组件
│   ├── api.js            — JSON API 路由聚合（⚠️ 不可到达，仅保留为迁移目标）
│   ├── api/              — settings/characters/messages/chats/rooms API（不可到达）
│   ├── actions/          — 所有 POST /page 动作处理（当前唯一有效入口）
│   │   ├── index.js      — 动作调度
│   │   ├── room-actions.js     — 12 个房间动作
│   │   ├── character-actions.js
│   │   ├── chat-actions.js
│   │   ├── message-actions.js  → messages/{send,edit,version}-actions.js
│   │   ├── settings-actions.js
│   │   └── rule-actions.js     — 14 个规则动作
│   └── ui/               — SSR UI 组件（字符编辑、角色列表、设置、规则等）
├── assets/               — 客户端 JS（全部 IIFE，内联到 SSR 页面）
│   ├── tavern-api.js     — API 汇编层：所有客户端方法
│   ├── tavern-app.js     — 启动器
│   ├── tavern-shell.js   — 三栏布局状态机
│   ├── tavern-state.js   — 客户端响应式状态
│   ├── message-ui.js     — 消息交互（composer/编辑/删除/重新生成）
│   ├── room-ui.js        — 房间管理 UI
│   ├── chat-ui.js        — 单聊 UI
│   ├── group-ui.js       — 房间成员侧栏
│   ├── stream-ui.js      — SSE 流式气泡渲染
│   └── ...
├── tools/                — 6 个 HanaAgent 工具
├── extensions/           — Hana 主对话上下文注入
├── tests/                — 14 套测试 + 8 套房间专用测试
└── docs/                 — 架构文档
```

---

## ⚠️ 平台硬约束（开发/修复时必须遵守，不遵守一定报错）

### 路由约束
1. **Hana 当前只转发 POST /page 和 POST /widget 到插件 handler。** `/api/*` 路径当前无法到达插件，`routes/api/*` 只保留为未来迁移目标。
2. **不要新增 `/api/*` 端点并期望它工作。** 加了也是死路。
3. **所有 tavern action 必须统一走 `POST /page` + action 分发。**
4. **流式与非流式动作共用 `POST /page`，通过 action 区分。** 例如 `generate-reply-stream` / `generate-reply` 同入口。
5. **`routes/actions/*` 是当前架构下唯一有效 action 入口。** 新增功能时，把 handler 加到 `routes/actions/*`，并在 `actions/index.js` 注册。
6. **缓存 key 需要同步 bump：`page-entry.js`、`page-routes.js`、`actions/index.js`** 三者中的 `ROUTE_REV` 或 `UI_REV` 常量。

### 客户端请求约束
7. **不准裸写 `/page`。** 必须用 `window.Tavern.render.routeUrl('/page')` 或封装好的 `pageUrl()`。
8. **不准用 `location.href` 刷新结果。** 必须通过局部 fetch + DOM 替换。
9. **不准替换 `.tavern-shell` 或 `.center-chat` 整体。** 只能局部替换目标片段（如 `.messages`、`.chat-header`、`#settings-content`）。
10. **全局事件委托必须幂等，不能重复绑定。** `bind()` 前检查 `_bound` 标志。

### UI 布局约束（Winged Layout）
11. **`center-chat` 必须始终保持屏幕中轴，左/右展开不能推偏聊天区。**
12. **窄屏 <1100px 时左右栏降级为浮层覆盖。** 不推偏，不换行。
13. **`activeDock` 是 UI 状态**（`settings` / `single` / `room`），控制左右栏显示。
14. **`currentSession` / `activeCharacterId` / `activeChatId` / `activeRoomId` 是业务状态，不能和 `activeDock` 混用。**
15. **worldbook 是 overlay，不是 dock。** 关闭后恢复原 dock。
16. **不要用 CSS 隐藏旧 DOM 当修复。** 重复弹窗/重复 id 要从源头删除。

### 设置区约束
17. **设置区操作必须走 `POST /page` AJAX + 局部刷新，不能整页 POST。**
18. **设置区操作前后 `.center-chat` DOM 节点必须保持不变。** 只替换 `#settings-content` 内部。

### 联系人/角色约束
19. **左侧 single dock 显示"联系人列表"**，不是聊天记录列表。
20. **联系人列表只显示已有单聊 chat 的角色。**
21. **中间聊天头部下拉才显示该角色的多条聊天记录。**
22. **右侧角色库是完整角色管理，不拆。**
23. **左侧联系人点击与右侧角色库点击必须同步 `activeCharacterId` / `activeChatId`，并同步高亮。**
24. **角色切换也走 `POST /page` action，不依赖 `/api/characters/*`。**

---

## 架构核心设计

### 双渲染路径

插件只有**一个**主页面 `GET /page`，通过条件分支（`isRoomSession`）渲染：

```
isRoomSession = state.currentSession?.type === "room" && !!activeRoom
```

- **单聊模式**：`isRoomSession=false` → `renderRoomHeader()` 不渲染，显示单聊 header + composer
- **房间模式**：`isRoomSession=true` → 显示 `renderRoomHeader()`（房间名 + 成员头像栈）+ 房间 composer（含发言人选择）

### 客户端模块化

所有客户端 JS 是 IIFE（立即执行函数），通过 `window.Tavern` 命名空间暴露。`tavern-app.js` 逐个 bind：

```js
window.Tavern.init = function() {
  if (window.TavernShell) window.TavernShell.bind();
  if (window.Tavern.chatUI) window.Tavern.chatUI.bind();     // 单聊
  if (window.Tavern.characterUI) window.Tavern.characterUI.bind();
  if (window.Tavern.groupUI) window.Tavern.groupUI.bind();   // 房间成员
  if (window.Tavern.messageUI) window.Tavern.messageUI.bind(); // 消息交互
  if (window.Tavern.roomUI) window.Tavern.roomUI.bind();     // 房间管理
  if (window.Tavern.settingsUI) window.Tavern.settingsUI.bind();
};
```

`message-ui.js` 的 `isRoomSession()` 检查 `window.__tavernRenderContext.mode === "group"` 来分流房间/单聊行为。

### 房间消息收发流程

```
用户输入 → Enter
  ├─ isRoomSession()=true →
  │   ├─ setRoomGenerating(true)  [锁定 Inspector 控件]
  │   ├─ api.sendRoomMessage(content)  [POST /page → 存消息 → appendMessage DOM]
  │   ├─ refreshMessages()              [⚠️ 全量 fetch /page 可能拿到单聊内容]
  │   └─ api.generateRoomReplyStream()  [POST /page → SSE → 流式回复]
  │
  └─ isRoomSession()=false →
      └─ api.sendMessage(content) → POST /api/messages [⚠️ 不可到达，实际走别的路径]
          └─ replyMethod()(chatId) → generateReply / generateReplyStream
```

### 状态管理

- **服务端**：`data/state.json` 存储 `currentSession`（`{ type: "single"|"room", id }`）、`activeCharacterId`、`activeChatId`、`activeRoomId`、`nextSpeakerId`
- **客户端**：`window.__tavernRenderContext` 是 SSR 注入的单向数据快照，`TavernState` 维护响应式副本，`setRenderContext()` 更新两者

### 头像加载

```
两种路径:

路径 A — SSR 渲染的 <img> 标签:
  _pageQs = "?token=xxx&agentId=xxx"  // 从请求 URL 提取
  _avatar(entity) → avatarImg(entity, { _pageQs }) → avatarUrl(entity, kind, pageQs)
  → src="./avatar/{id}?v=...&token=xxx&agentId=xxx"  ✅

路径 B — --chat-bg CSS 背景（聊天背景图）:
  inlineAvatarDataUris() 先尝试从文件读取为 data URI
  → 成功: avatarUrl 返回 "data:image/png;base64,..." 不走网络
  → 失败: fallthrough 到 "./avatar/{id}?v=..." 无 token → 403
  依赖 inlineAvatarDataUris 正常读文件; 文件不存在时背景空白
```

---

## 当前已知问题（需特别关注）

### P0：头像 403
- 已修复（`_pageQs` 参数链），但需要验证最终效果
- 检查所有 `<img>` 的 `src` 是否包含 `?token=xxx`
- 检查 `--chat-bg:url()` 在 `inlineAvatarDataUris` 失败时的降级行为

### P1：房间发消息后跳单聊
- **表现**：房间中发送消息后，消息区显示单聊内容
- **疑似根因**：`message-ui.js` 的 `bindComposerForms` 中 room 分支调用了 `refreshMessages()`（不带 `?dock=room` 的 `GET /page`）。如果此时 `state.json` 的 `currentSession` 因并发写入被覆盖，返回单聊内容
- **需重点审查**：并发写 `state.json` 的安全性问题、`refreshMessages` 在 room 模式下的行为

### P1：角色删除后房间成员列表未刷新
- 删除角色动作不遍历清理关联房间的 `memberIds`

### P2：删除消息按钮重复点击（无防抖）

---

## 扫描要求

1. **系统性地阅读每个文件**，理解数据流后标注可疑点
2. **特别关注**：
   - 异步竞态条件（`state.json` 读写时序）
   - 服务端 action 和客户端 API 的调用路径一致性
   - 房间/单聊的 session 状态切换边界
   - 头像加载路径（SSR + 客户端 `avatar-render.js`）
   - SSE 流式回复的异常处理
3. **输出格式**：每个问题标注 [P0/P1/P2] + 文件路径 + 问题描述 + 修复建议
4. 尽可能给出修复后的代码片段或 diff
