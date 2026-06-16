# Hana Tavern

Text-only roleplay chat for Hana. The plugin stores character cards and chat logs locally, renders the tavern page server-side, and avoids iframe `fetch` calls.

## What it does

- Create, edit, delete, and import character cards.
- Import JSON/YAML/plain text cards, `.hana-package` text packages, SillyTavern-style PNG character cards, and ZIP packages with `card.json`.
- Start multiple chats per character.
- Chat directly inside the plugin page.
- Use an OpenAI-compatible `/chat/completions` endpoint for replies.
- Keep the active character available to Hana's main context pipeline through `extensions/tavern-context.js`.

## Install

Copy this folder to Hana's plugin directory as:

```text
{HANA_HOME}/plugins/hana-tavern/
```

Then restart Hana. Open the Hana Tavern page, save model settings, import or create a character, and send a message.

## Development

When Hana provides `ctx.dataDir`, the plugin stores state, settings, characters, and chats there. Outside Hana it falls back to `data/` inside the plugin folder. To force a location, set:

```text
HANA_TAVERN_HOME=/absolute/path/to/hana-tavern-data
```

The UI is intentionally SSR and form-based because Hana's iframe authentication can block client-side `fetch` calls to plugin APIs.

Run the local smoke test with:

```text
npm run smoke
```

See `docs/refactor-notes.md` for the current API refactor status, retained legacy routes, and follow-up testing notes.

## V2 Alpha UI-Lock update

本版本增加 `docs/V2-UI-LOCK-SPEC.md`，并将 V2 App Shell 的前端外观调整为接近 V1：左侧面板 + 窄导航栏 + 主聊天区 + 右侧 Inspector。核心补齐：角色卡 `+` 下拉菜单、右侧新建角色、右侧用户设定、开房间 modal、消息版本切换、气泡内流式等待 spinner、房间中控台、对话规则/正则处理入口。
