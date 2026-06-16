# Hana Tavern V2 Alpha UI-Lock Report

本轮修改目标：在不改变 V2 App Shell 架构和平台硬约束的前提下，把 V2 Alpha 的 UI 重新拉回 V1 风格，避免“架构重写导致视觉重做”。

## 已完成

- 保持 GET `/page` / `/widget` 早期 ready postMessage。
- 保持 live client 仅使用 POST `/page` / POST `/widget`。
- 保持 SSE 现有可靠 action 入口。
- 将 V2 前端重构为 V1 风格四区布局：左侧面板 + 窄导航栏 + 主聊天区 + 右侧 Inspector。
- 补齐 V1 UI-Lock 细节：
  - Hana Tavern 品牌卡。
  - 纵向导航栏：设置 / 单聊 / 房间 / 世界书。
  - 角色卡 `+` 下拉菜单：新建角色 / 导入角色卡。
  - 新建角色在右侧 Inspector 内完成。
  - 用户设定在右侧 Inspector 内完成。
  - 模型与 API 配置为中央 modal。
  - 开房间为中央 modal。
  - 对话规则与正则处理保留左侧设置面板入口。
  - 编辑规则 / 自定义正则为中央 modal。
  - AI 消息气泡左下角版本切换 `< 1/2 >`。
  - AI 消息气泡右下角操作按钮：重新生成 / 编辑 / 删除。
  - 流式等待态在消息气泡内部显示 spinner。
  - 房间中控台保留当前发言人、下一位、成员控制、点名发言。
  - 房间输入栏保留成员头像堆叠。
- 新增 `docs/V2-UI-LOCK-SPEC.md` 作为后续开发约束。

## 验证

```bash
npm test
```

结果：通过 V2 Alpha smoke tests。

## 仍属于 Alpha 的内容

- UI 已按截图方向大幅靠近 V1，但未做像素级还原。
- 世界书仍为占位入口，未迁移完整功能。
- 对话规则/正则处理保留主要 UI 和 action 入口，复杂预览与批量导入细节仍可继续细化。
- 单聊流式重新生成暂走 `regenerate-last` 持久化动作，优先保证版本结构正确。
