# Hana Tavern V2 开发约束

本文档是 Hana Tavern V2 开发的硬性约束集合。所有 V2 功能开发、Bug 修复、重构必须遵守。Codex 和其他开发者接手时以此为准。

---

## 一、总体架构约束

V2 采用：
- HTML 静态 App Shell
- 前端 JS 渲染
- `POST /page` / `POST /widget` action 传输

不再走 V1 的全量 SSR 页面重渲染。

**服务端职责：**
- 提供 App Shell
- 提供 boot data
- 处理 action
- 处理 SSE
- 读写数据

**前端职责：**
- UI 渲染
- 事件绑定
- 局部状态
- 消息流式显示
- modal / Inspector / 房间中控台交互

---

## 二、平台入口约束

当前可靠入口只有：

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | /page | 返回 V2 App Shell |
| POST | /page | 处理主要 action |
| GET | /widget | 返回 Widget Shell |
| POST | /widget | 处理 widget action |

不要新增新的前端运行入口。

---

## 三、`/api/*` 约束

V2 前端 live client 不允许依赖 `/api/*`。前端不能出现：

```js
fetch("/api/...")
```

`routes/api/*` 可以作为 legacy/test/archive 源码保留，但 V2 runtime **不应该注册 `/api/*`**。

---

## 四、SSE 约束

SSE 入口保持平台可靠方式，不要擅自改成 `/api/*`。

流式生成必须继续走：

```
POST /page action=generate-reply-stream
POST /page action=regenerate-reply-stream
POST /page action=generate-room-reply-stream
POST /page action=regenerate-room-reply-stream
```

不要改成：

```
/api/messages/generate-reply-stream
/api/stream
GET /sse
```

---

## 五、ready 消息约束

`GET /page` 和 `GET /widget` 必须尽早发送：

```js
window.parent.postMessage({ source: "hana-plugin", type: "ready" }, "*")
```

这条不能延后到数据加载完成后再发。

---

## 六、错误格式约束

所有 action 错误统一保持：

```json
{ "ok": false, "error": "错误信息" }
```

不要混用：

```json
{ "success": false }
{ "message": "error" }
```

也不要返回 HTML error page。

---

## 七、UI-Lock 约束

V2 不是重做 UI，而是 **V1 UI-Lock**。

目标是：用户视觉上感觉还是 V1，底层架构变成 V2。不能随意重设计布局、颜色、交互位置。

**主布局：**

```
[左侧主栏] [窄导航栏] [主聊天区] [右侧 Inspector]
```

**右侧 Inspector 用于：**
- 用户设定
- 角色卡
- 新建/编辑角色
- 房间中控台

**居中 modal 用于：**
- 模型与 API 配置
- 开房间
- 编辑规则
- 自定义正则

**特别注意：**
- 新建角色 → 右侧 Inspector
- 导入角色卡 → 系统文件选择器
- 开房间 → 居中 modal
- 用户设定 → 右侧 Inspector

---

## 八、角色导入约束

角色卡 + 菜单是：

```
新建角色
导入角色卡
```

- **新建角色** → 右侧 Inspector
- **导入角色卡** → 直接打开系统文件选择器

导入格式至少支持：

```
.json
.txt
.md
.png
.jpg
.jpeg
.webp
```

**不要把导入角色卡做成自定义 modal。**

---

## 九、状态模型约束

V2 目标是 **Session-First**。

```js
currentSession = {
  type: "single",
  id: characterId,
  chatId: chatId
}
```

或者：

```js
currentSession = {
  type: "room",
  id: roomId
}
```

Legacy 字段可以保留兼容：

```
activeCharacterId
activeChatId
activeRoomId
activeMode
```

但所有 action **不要手写这些字段**，必须统一走：

```js
setSessionUpdate({ type, id }, { chatId })
```

禁止各 action 自己散写：

```js
// ❌ 禁止
activeCharacterId: someId
activeChatId: someChatId
activeRoomId: someRoomId
activeMode: "single"
```

---

## 十、消息 target 约束

单聊消息和房间消息必须明确区分 target。

- **单聊消息：** `chatId` + `messageId`
- **房间消息：** `roomId` + `messageId`

前端 `renderMessage()` 不要靠 `boot.activeChat` / `boot.activeRoom` 猜上下文。应该显式传：

```js
renderMessage(message, { type: "single", chatId })
renderMessage(message, { type: "room", roomId })
```

消息编辑、删除、刷新都必须同时支持 single 和 room 两套 target。

---

## 十一、消息气泡约束

**AI 消息：**
- 左侧头像
- 深色气泡
- 气泡内 spinner 等待态
- 流式输出时原位更新同一个气泡
- 左下角版本切换 `< 1/2 >`
- 右下角刷新 / 编辑 / 删除

**用户消息：**
- 右侧紫色气泡

**刷新消息时**不能在下面新增临时气泡。应该在原消息气泡内变 spinner，然后原位流式更新。

---

## 十二、房间功能约束

房间数据使用：

```
data/rooms/*.json
room.messages[]
```

房间核心功能必须保留：
- 房间列表
- 创建房间
- 成员管理
- 当前发言人
- 下一位发言人
- 自由 / 轮流 / 点名模式
- 指定成员发言
- 房间消息流式输出
- 房间消息重新生成

房间消息不应该再写回单聊 chat，除非是 legacy migration。

---

## 十三、V1 legacy 处理约束

V2 可以沿用 V1 的数据层和成熟业务逻辑，但**不允许继续沿用 V1 的混乱运行路径**。

应该清理/隔离：

| 项目 | 处理方式 |
|---|---|
| `/api/*` runtime 注册 | 不注册，已归档 `routes/legacy-api/` |
| V1 assets TavernModules | 已移至 `assets/legacy/v1/` |
| `routes/ui` SSR 组件 | 已移至 `routes/legacy-ui/` |
| ESM import query cache-busting | 禁止使用 |
| 重复 action 路径 | 清理到唯一路径 |
| 手写 `activeXXX` 状态 | 统一走 `setSessionUpdate()` |

不要让 V2 runtime 引用这些隔离后的路径。

---

## 十四、ESM import 约束

V2 不再使用手写 cache-busting query。

**禁止：**

```js
await import("./xxx.js?winged-v5-20260615")
await import("./xxx.js?hana-v2-alpha")
```

**改成：**

```js
await import("./xxx.js")
```

或者静态 import。以后修改代码后通过重启插件 / Node 进程加载新代码。

---

## 十五、测试约束

每次改动后至少运行：

```sh
npm test
```

关键功能要补 `POST /page` action 测试，而不是只测 `/api/*`。

**重点测试：**
- 单聊发送
- 单聊编辑
- 单聊删除
- 单聊重新生成
- 房间创建
- 房间选择
- 房间编辑消息
- 房间删除消息
- 房间流式生成
- 房间重新生成
- 角色保存
- 角色删除
- 角色导入
- 状态 `currentSession` 同步

---

## 十六、禁止事项总表

- ❌ 不要重做 UI
- ❌ 不要改 SSE 入口
- ❌ 不要让前端依赖 `/api/*`
- ❌ 不要新增 legacy endpoint
- ❌ 不要把新建角色改成 modal
- ❌ 不要把导入角色卡改成 modal
- ❌ 不要让 action 手写 `activeXXX` 状态
- ❌ 不要让 `renderMessage` 靠全局状态猜 single/room
- ❌ 不要保留两套功能路径同时可用
- ❌ 不要为了修 bug 顺手重构无关模块

---

## 一句话版

V2 允许复用 V1 的数据和成熟业务能力，但**不允许复用 V1 的多入口、多状态、多渲染路径、多前端模块的混乱结构。**
