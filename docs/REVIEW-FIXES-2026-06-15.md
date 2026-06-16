# V2 Alpha UI-Lock Review Fixes — 2026-06-15

本次修复基于 `代码审查报告_2026-06-15.txt`，目标是处理平台约束、状态一致性、迁移兜底和小交互问题；不重做 UI，不改变 SSE 可靠入口。

## 已修复

1. **移除 V2 runtime 的 `/api/*` 注册**
   - `routes/page-entry.js` 不再 import/register `routes/api.js`。
   - `routes/api/*` 文件保留为 legacy/reference，但 V2 runtime 不暴露这些端点。

2. **删除重复入口**
   - 删除 `routes/page.js`，manifest 仍只使用 `routes/page-entry.js`。

3. **统一单聊 session 状态写入**
   - `setSessionUpdate(session, options)` 支持同步 `activeChatId`。
   - 单聊相关 action 统一写入 `currentSession`、`activeMode`、`activeCharacterId`、`activeChatId`、`activeRoomId`。

4. **V1 group chat 到 V2 room 的幂等迁移兜底**
   - `lib/rooms.js` 新增 `migrateLegacyGroupChats()`。
   - `listRooms()` 自动触发迁移。
   - 只迁移 `data/chats/*.json` 中 `mode:"group"` 的旧数据。
   - 已存在的 `data/rooms/*.json` 不覆盖。
   - `state.json` 写入 `migratedGroupChatIds` 标记。

5. **废弃 direct `force-room-speaker` 路径**
   - 后端 action 保留显式错误，避免和前端 `set-room-current-speaker` + room SSE 分步路径并存。

6. **补齐 UI 小交互**
   - 角色卡 `+` 菜单支持点击外部关闭。
   - 角色编辑器增加背景图上传与背景模糊度控件。
   - 对话规则增加“添加预设”和“导入规则”入口。
   - SSE pending 消息不再长期持有旧 DOM 引用，每个 delta 重新查询当前气泡节点。
   - 补充 `.message-footer-left` 和 range input CSS。

## 新增/更新测试

`tests/v2-alpha.test.mjs` 新增覆盖：

- V2 runtime 不注册 `/api/*`。
- `select-character` 会同步 `currentSession` 与 legacy fields。
- V1 `mode:"group"` chat 会迁移为 V2 room。

## 验证

```bash
npm test
```

通过：

```text
V2 Alpha smoke tests passed.
```
