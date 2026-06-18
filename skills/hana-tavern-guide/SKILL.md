# Hana Tavern 酒馆插件使用指南

## 这是什么

Hana Tavern 是一个嵌入在 Hana 中的文字角色扮演聊天插件。它让你可以创建/导入角色卡、和角色对话、开房间多人聊天，所有的角色和聊天记录都存储在本地。

---

## 核心功能

### 角色管理
- **创建角色**：在酒馆页面左侧点击「+」按钮，填写名称、人设 prompt、开场白 greeting、示例对话等
- **导入角色卡**：支持导入 JSON / YAML / 纯文本格式的角色卡，也支持 SillyTavern 风格的 PNG 角色卡和 ZIP 包（内含 `card.json`）
- **编辑 / 删除角色**：右侧 Inspector 面板可编辑已有角色

### 聊天
- **和角色对话**：选中角色后，在底部输入框发消息，酒馆会调用配置的 LLM 模型生成回复
- **多聊天会话**：一个角色可以开多个聊天（`newChat` 参数）
- **消息操作**：hover 消息气泡可编辑 / 删除 / 回退版本
- **流式输出**：支持 SSE 流式逐字输出回复

### 多人房间（Room）
- 在「房间」Tab 下创建房间，添加多个角色，成员们一起对话
- 房间中控台：管理成员、切换发言角色、静音/激活成员

### 模型配置
- 支持 OpenAI 兼容的 `/chat/completions` 接口
- 可配置：Base URL / API Key / Model / Temperature / Top P / Max Tokens / 频率惩罚
- 预设模式：平衡 / 创作 / 严格 / 自定义

### 功能菜单（输入框左侧汉堡按钮）

点击输入框左侧的三条横线按钮，弹出功能菜单：

**输入模式**
- **角色模式**：普通发言，消息以气泡形式显示在聊天区
- **幕语模式（旁白）**：金色主题的叙述模式，消息作为居中段落写入上下文，不显示为角色气泡。适合写场景描述、时间过渡、环境旁白

**功能模块**
- **上下文记忆**：打开当前聊天的 story summary 编辑窗口，可手动写入/查看长期记忆摘要
- **时光流转 / 新篇章**：在对话中插入一条剧情分隔线（如「── 几小时后 ──」），用于时间跳跃或场景切换
- **聊天记录**：查看当前聊天的历史消息列表，可快速跳转
- **新建聊天**：为当前角色或房间开启一个新的聊天会话，不影响已有记录

### 对话规则（Dialogue Rules）
- 注入规则：在每次发消息时注入给模型的系统提示
- 正则替换：对消息内容或回复做正则搜索替换
- 叙事模式（Narration Mode）：发送叙述性段落而非角色对话

### 主题设置
- 内置 5 套暗色主题：紫晶梦境、冰蓝夜幕、深海青绿、酒红余烬、黑曜低光
- 在设置面板的「主题设置」区点击切换

---

## 工具清单（Agent 可调用）

| 工具名 | 作用 |
|--------|------|
| `tavern_list_characters` | 列出所有角色卡 |
| `tavern_load_character` | 加载某个角色为当前活跃角色 |
| `tavern_unload_character` | 卸载当前角色 |
| `tavern_save_character` | 创建或更新角色卡 |
| `tavern_import_character` | 从文本/文件导入角色卡 |
| `tavern_delete_character` | 删除角色卡及关联聊天 |
| `tavern_chat` | 发送消息给当前角色并生成回复 |

---

## 常见场景指导

### 新手引导：第一次使用
1. 打开 Hana Tavern 页面
2. 点击右侧的齿轮图标进入设置，填写 Base URL / API Key / Model
3. 回到角色列表，点击「+」创建一个角色或导入已有角色卡
4. 点击角色 → 输入消息开始聊天

### 用户问"这个插件怎么用"
- 先确认用户是否已配置模型 API（Base URL + API Key + Model）
- 如果没有，指导用户打开设置填写
- 如果已配置但没有角色，指导用户创建或导入角色
- 如果已有角色，告诉用户选中角色后直接发消息即可

### 用户想换模型
- 在设置面板的「模型与API设置」中修改 Base URL / API Key / Model
- 测试连接按钮可验证配置是否可用

### 用户想切换主题
- 设置面板 → 主题设置，点击想要的主题即可切换

### 用户想多人聊天
- 切换到「房间」Tab → 创建房间 → 添加成员 → 开始房间聊天

## 导入格式参考（JSON）

酒馆支持导入对话规则、正则规则和世界书的 JSON 数据。以下为各格式的字段说明。

### 对话规则（Dialogue Rules）

导入格式为 JSON 数组，每条规则结构如下：

```json
[
  {
    "name": "默认对话格式",
    "content": "对话内容用双引号括起，每次回复不少于100字，详细描述场景、动作和内心活动。",
    "enabled": true
  },
  {
    "name": "第三人称限制",
    "content": "始终使用第三人称叙事。",
    "enabled": true
  }
]
```

| 字段 | 类型 | 说明 |
|------|------|------|
| `name` | string | 规则名称，必填 |
| `content` | string | 规则内容（注入给模型的提示文本），必填 |
| `enabled` | boolean | 是否启用，默认 `true` |

每条规则会按 `order` 排序后合并成一段系统提示注入给模型。

---

### 正则规则（Regex Rules）

导入格式为 JSON 数组，每条规则结构如下：

```json
[
  {
    "name": "结尾防升华截断",
    "search": "(?<=(。|！|？|\"))[^。！？\"]+$",
    "replace": "（待续……）",
    "scope": "ai",
    "priority": 10,
    "enabled": true
  },
  {
    "name": "用户输入去头尾空格",
    "search": "^\\s+|\\s+$",
    "replace": "",
    "scope": "user",
    "priority": 1,
    "enabled": true
  }
]
```

| 字段 | 类型 | 说明 |
|------|------|------|
| `name` | string | 规则名称 |
| `search` | string | 正则表达式（不带 `/` 定界符），必填 |
| `replace` | string | 替换文本，支持 `$1` 等回溯引用 |
| `scope` | string | 作用范围：`"ai"` 作用于 AI 回复，`"user"` 作用于用户输入 |
| `priority` | number | 优先级，数值越小越先执行 |
| `enabled` | boolean | 是否启用，默认 `true` |

---

### 世界书（World Book）

支持两种导入格式：标准导出格式和旧版数组格式。

#### 标准导出格式

```json
{
  "kind": "HanaWorldBookExport",
  "version": 1,
  "books": [
    {
      "name": "世界观设定",
      "description": "故事世界的基础设定",
      "enabled": true
    }
  ],
  "entries": [
    {
      "bookId": "（对应上面 book 的 id）",
      "title": "魔法学院",
      "content": "位于大陆东部的最高魔法学府，拥有千年历史……",
      "keywords": ["魔法学院", "学府", "魔法学校"],
      "activationMode": "keyword",
      "enabled": true,
      "priority": 10
    },
    {
      "bookId": "（对应上面 book 的 id）",
      "title": "主角设定",
      "content": "一个来自偏远村庄的少年，体内封印着远古魔王……",
      "keywords": ["主角", "少年"],
      "activationMode": "always",
      "enabled": true,
      "priority": 20
    }
  ]
}
```

#### 旧版数组格式（兼容导入）

```json
[
  {
    "title": "条目名称",
    "content": "条目内容",
    "keywords": ["关键词1", "关键词2"],
    "activationMode": "keyword"
  }
]
```

#### 世界书字段说明

**Book 字段**

| 字段 | 类型 | 说明 |
|------|------|------|
| `name` | string | 世界书名称，必填 |
| `description` | string | 描述 |
| `enabled` | boolean | 是否启用，默认 `true` |

**Entry 字段**

| 字段 | 类型 | 说明 |
|------|------|------|
| `bookId` | string | 所属世界书的 ID。标准格式导入时自动关联，数组格式导入会自动新建一本世界书 |
| `title` | string | 条目名称 |
| `content` | string | 条目内容，必填 |
| `keywords` | string[] | 触发关键词列表（`activationMode` 为 `keyword` 时使用） |
| `activationMode` | string | 触发模式：`"keyword"` 关键词触发、`"always"` 总是激活，默认 `"keyword"` |
| `enabled` | boolean | 是否启用，默认 `true` |
| `priority` | number | 优先级，数值越大优先度越高 |

---



- 所有数据存储在本地（`~/.hanako/plugins/hana-tavern/data/`），卸载插件前建议导出角色卡备份
- 角色卡的人设 prompt 直接决定了角色回复质量，建议写详细
- 不同模型对角色扮演的支持程度不同，建议选专为 RP 调优的模型
