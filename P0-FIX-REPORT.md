# Hana Tavern V2 Bugfix Patch

Based on uploaded source zip: `hana-tavern-v2-alpha-20260617-081911.zip`.

## Modified files

- `routes/actions/settings-actions.js`
- `assets/v2-app.js`
- `assets/v2-style.css`
- `tests/act-boundary.test.mjs`

## Fixes

1. Room chat history UI and selection
   - Keeps the existing room archive backend from the current source.
   - Makes archived room chat rows explicit clickable buttons instead of radio/label hybrids.
   - Shows current/old badges and message counts.
   - Keeps `select-room-chat` on POST `/page`.

2. Time flow / new act in room mode
   - Adds explicit hidden `roomId` / `chatId` fields to context and new-act forms.
   - Adds backend context-action session resolution that prefers explicit `roomId`, then visible room legacy fields, before falling back to `currentSession`.
   - This prevents stale `currentSession` from applying `advance-act` to a previous single chat while the visible UI is in a room.

3. User feedback while summarizing
   - Inserts a local pending act-divider line immediately: `—— 正在总结上一幕并开启新篇章… ——`.
   - Replaces it with the real persisted divider after the POST `/page` action returns and reloads.

## Preserved constraints

- No `/api/*` dependency added.
- SSE entry unchanged.
- No new backend action added.
- Existing action return shape preserved.
- No broad UI redesign.

## Tests run

- `node --check assets/v2-app.js`
- `node --check routes/actions/settings-actions.js`
- `npm test`
- `npm run test:v2`

All passed in the patched workspace.
