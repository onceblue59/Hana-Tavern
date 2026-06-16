# Hana Tavern V1 前端遗留文件

## 用途

本目录存放 Hana Tavern V1 SSR + TavernModules 架构的前端 JS 文件。
V2 App Shell 架构（`assets/v2-app.js` + `assets/v2-style.css`）运行时**不允许引用**本目录的任何文件。

## 禁止规则

- V2 runtime 不得 import / load / execute 本目录中的任何文件
- `routes/page-routes.js` 的 `renderAppShell()` 只允许加载 `assets/v2-app.js` 和 `assets/v2-style.css`
- 任何对 `window.TavernModules` 的引用均已废弃

## 文件清单

| 文件 | 用途 | 备注 |
|------|------|------|
| tavern-api.js | V1 API 客户端 | 内含 `/api/*` fetch 调用，不可用于 V2 |
| tavern-shell.js | V1 布局状态机 | 已被 V2 v2-app.js 的 render/bind 替代 |
| tavern-state.js | V1 客户端状态管理 | 已被 V2 boot 数据流替代 |
| stream-ui.js | V1 流式 SSE UI | 已被 V2 v2-app.js 的 readSse/streamSingle 替代 |
| avatar-render.js | V1 头像渲染 | 已被 V2 v2-app.js 的 avatar/avatarUrl 替代 |
| message-render-ui.js | V1 消息渲染 | 已被 V2 v2-app.js 的 renderMessage 替代 |
| chat-ui.js | V1 聊天 UI | 已被 V2 v2-app.js 替代 |
| character-ui.js | V1 角色 UI | 已被 V2 v2-app.js 替代 |
| group-ui.js | V1 群聊 UI | 已被 V2 v2-app.js 替代 |
| message-ui.js | V1 消息交互 | 已被 V2 v2-app.js 替代 |
| room-ui.js | V1 房间 UI | 已被 V2 v2-app.js 替代 |
| settings-ui.js | V1 设置 UI | 已被 V2 v2-app.js 替代 |
| tavern-app.js | V1 主入口 | 已被 V2 v2-app.js 替代 |

## 删除前提条件

当满足以下所有条件时可物理删除本目录：

1. V2 UI-Lock 主要功能在生产环境稳定运行
2. npm test 覆盖了 POST /page 单聊、房间、SSE、数据迁移
3. 没有任何 import/require 指向本目录的文件
4. grep "/api/" 在 assets/ 和 routes/ 中仅出现在 docs/tests/legacy 下
5. 确认不需要从 V1 前端模块回退
