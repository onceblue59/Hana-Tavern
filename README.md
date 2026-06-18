# Hana Tavern 🍷

Hana Tavern 是一个嵌入在 Hana 中的文字角色扮演聊天插件，灵感来自 TavernAI / SillyTavern。它让你可以创建/导入角色卡、和 AI 角色对话、开房间多人聊天，所有的角色数据和聊天记录都存储在本地。

---

## 功能一览

### 🎭 角色管理
- 创建、编辑、删除角色卡
- 导入 JSON / YAML / 纯文本角色卡
- 导入 SillyTavern 风格的 PNG 角色卡及 ZIP 包（内含 `card.json`）
- 每个角色可开启多个独立聊天会话

### 💬 聊天
- 与 AI 角色进行文字对话，支持流式输出（SSE）
- 消息可编辑、删除、回退版本
- 通过 `extensions/tavern-context.js` 将活跃角色注入 Hana 主对话

### 👥 多人房间（Room）
- 创建房间，添加多个角色，成员们一起对话
- 房间中控台：管理成员、切换发言角色、静音/激活

### 📖 世界书（World Book）
- 即插即用的设定包，每本书包含若干关键词条目
- 加载到当前会话后，匹配关键词时自动注入上下文
- 支持 keyword 关键词触发 / always 总是激活 两种模式

### ⚙️ 模型配置
- 兼容 OpenAI 格式的 `/chat/completions` 接口
- 可配置 Base URL / API Key / Model / Temperature / Top P / Max Tokens / 频率惩罚
- 预设模式：平衡 / 创作 / 严格 / 自定义

### 📝 对话规则与正则
- 注入规则：每次发消息时注入给模型的系统提示
- 正则替换：对消息或回复做正则搜索替换
- 支持预设规则模板（旁白控制、台词格式化、空行压缩）

### 🎨 主题系统
- 内置 5 套暗色主题：紫晶梦境、冰蓝夜幕、深海青绿、酒红余烬、黑曜低光
- 在设置面板中即时切换，主题持久化保存

### 📥 导入导出
- 角色卡支持 JSON / PNG 导出
- 对话规则、正则规则、世界书支持 JSON 导入
- 导入格式参考见插件内附的 SKILL 文档

---

## 安装

将整个文件夹复制到 Hana 的插件目录：

```text
{HANA_HOME}/plugins/hana-tavern/
```

重启 Hana。打开 Hana Tavern 页面，在设置中填写 API 信息，导入或创建角色即可开始聊天。

---

## 开发

当 Hana 提供 `ctx.dataDir` 时，插件将状态、设置、角色和聊天记录存储在该目录下。脱离 Hana 运行时回退到插件目录内的 `data/` 文件夹。可通过环境变量强制指定存储位置：

```text
HANA_TAVERN_HOME=/绝对路径/hana-tavern-data
```

UI 采用 SSR + 表单交互（而非客户端 fetch），因为 Hana 的 iframe 认证机制可能阻止插件 API 的客户端调用。

运行本地冒烟测试：

```text
npm run smoke
```

API 重构状态和遗留路由说明见 `docs/refactor-notes.md`。

---

## 目录结构

```
assets/         前端静态资源（JS / CSS）
docs/           设计文档与重构笔记
extensions/     Hana 上下文注入扩展
lib/            核心逻辑（角色、聊天、规则、世界书等）
routes/         页面路由与 API action
skills/         Hana Skill 文档（使用指南 + 导入格式参考）
tests/          自动化测试
tools/          Agent 可调用的工具
```

---

## 致谢

感谢前辈星殇的持续开发与审美指导。
