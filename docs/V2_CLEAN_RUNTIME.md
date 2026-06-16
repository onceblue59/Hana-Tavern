# Hana Tavern V2 Clean Runtime

This document records the structural boundary for the V2 Alpha runtime before
V2 Beta feature work continues. It is a constraint document, not a feature
roadmap.

For the full V2 development contract (UI, behavior, error format, testing
requirements, and prohibited patterns), see [V2-DEV-CONSTRAINTS.md](./V2-DEV-CONSTRAINTS.md).

## Runtime Entry Points

The V2 runtime is the App Shell runtime.

Allowed live entry points:

- `GET /page`: full V2 app shell.
- `POST /page`: V2 data/action transport.
- `GET /widget`: compact V2 app shell.
- `POST /widget`: V2 data/action transport.
- SSE replies dispatched through `POST /page` or `POST /widget` action names:
  - `generate-reply-stream`
  - `regenerate-reply-stream`
  - `generate-room-reply-stream`
  - `regenerate-room-reply-stream`

The V2 runtime must not register `/api/*`.

`routes/page-entry.js` is the runtime registration boundary. It should register
only:

- `routes/page-routes.js`
- `routes/widget-routes.js`
- `routes/asset-routes.js`

Do not add `routes/api.js`, `routes/api/`, or a legacy API wrapper to the V2
runtime entry path.

## Action Transport

V2 client actions use form-style POST bodies with an `action` field. The
transport target is `/page` for the full page shell and `/widget` for widget
mode.

The client bundle must not depend on `/api/*` string literals for live V2
actions. Action names are part of the V2 contract; do not rename SSE action
names during structural cleanup.

## Session Rules

`currentSession` is the primary V2 session shape:

```js
{ type: "single", id: characterId }
{ type: "room", id: roomId }
```

Do not change this shape.

Session writes must go through `setSessionUpdate(session, options)` from
`lib/store.js`. This keeps V2 `currentSession` and legacy compatibility fields
in sync.

Rules:

- Single session writes use `setSessionUpdate({ type: "single", id:
  characterId }, { chatId })` when the active chat is known.
- Room session writes use `setSessionUpdate({ type: "room", id: roomId })`.
- Clearing the session uses `setSessionUpdate(null)`.
- Room code must not rely on `activeCharacterId` as the room speaker source.
- Readers may use legacy fallback for old `state.json`, but new writes should
  not hand-edit `activeMode`, `activeRoomId`, `activeCharacterId`, or
  `activeChatId` without `setSessionUpdate`.

## Message Target Rules

Edit/delete message targeting is centralized in `lib/message-target.js`.

Responsibilities:

- Resolve a message target from `roomId` or `chatId`.
- Prefer `roomId` when both `roomId` and `chatId` are present.
- Find, replace, or delete messages inside the resolved target.
- Sync the session after target mutation with `syncTargetSession`.

Action handlers should not duplicate chat-vs-room branching for edit/delete
behavior. Frontend rendering must pass an explicit target to message rendering
instead of reading `boot.activeChat.id` or `boot.activeRoom.id` inside
`renderMessage`.

## Legacy Boundaries

Legacy code is retained only for compatibility, reference, or legacy tests. It
must not be wired back into the V2 runtime.

Current legacy boundaries:

- V1 assets live under `assets/legacy/v1/`.
- V1 server-rendered UI helpers live under `routes/legacy-ui/`.
- Legacy tests live under `tests/legacy/`.
- Legacy `/api/*` routes are archived under `routes/legacy-api/`.

The V2 runtime may keep compatibility readers for old stored data, but it must
not expose legacy `/api/*` routes or depend on legacy UI assets at runtime.

## Test Commands

Primary V2 test command:

```sh
npm run test:v2
```

`test:v2` is the V2 mainline test entry and must exclude `tests/legacy/`.

Legacy tests, when needed, should be run explicitly from `tests/legacy/` and
must not be added to `test:v2`.

Current smoke alias:

```sh
npm test
npm run smoke
```

Both currently run the V2 Alpha smoke test only. Use `npm run test:v2` before
V2 Beta feature work.

## Cleanup Order

The structural cleanup order is:

1. Keep `test:v2` as the V2 mainline test command.
2. Keep this document updated when runtime boundaries change.
3. Keep `routes/legacy-api/` archived and out of the V2 runtime path.
4. Only after the runtime and legacy boundaries are stable, consider splitting
   `assets/v2/transport.js` and `assets/v2/messages.js`.
5. Asset splitting is deferred until there is a stable build or stitch step. Until
   then, `assets/v2-app.js` remains the single injected V2 client entry. Do not
   switch `/page` or `/widget` to browser module loading during structural cleanup.

Do not use the asset split as a reason to reintroduce `/api/*`, rename SSE
actions, change `/page` or `/widget`, or change `currentSession`.
