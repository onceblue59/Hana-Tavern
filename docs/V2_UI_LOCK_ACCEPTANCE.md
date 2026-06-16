# V2 UI-Lock Acceptance

Manual verification checklist. V2 must visually behave like V1 while running on
the V2 architecture underneath. This document records findings before Beta
feature completion begins.

---

## Scope

| Area | Coverage |
|---|---|
| `/page` app shell | Layout, early ready message, boot data injection |
| `/widget` compact shell | Layout, ready message |
| Main layout | Left rail, nav, chat area, right Inspector |
| Single chat | Message bubbles, stream updates, regenerate in-place |
| Room chat | Console, speaker controls, stream updates |
| Character Inspector | New/edit character in right panel |
| User profile Inspector | Settings in right panel |
| Model/API modal | Centered modal |
| Rules modal | Centered modal |
| Import file picker | System file picker (not custom modal) |
| Message bubble states | AI (left, dark, spinner), user (right, purple) |

---

## Acceptance Checklist

Check each item against V1 behavior. Mark `[x]` if passed, `[ ]` if failed,
`[-]` if not applicable.

### Shell & Layout

- [ ] `/page` loads with early `ready` message sent before data loading.
- [ ] `/widget` loads compact shell with early `ready` message.
- [ ] Page does not render blank/error before boot data is available.
- [ ] Main layout: `[left main rail] [narrow nav] [chat area] [right Inspector]`.
- [ ] Layout proportions and spacing match V1 (no reflow or visual shift).
- [ ] No `/api/*` URL visible in any network request during normal use.

### Single Chat

- [ ] Select character → chat loads with greeting message.
- [ ] User message bubble: right-aligned, purple background.
- [ ] AI message bubble: left-aligned, dark background, avatar on left.
- [ ] Spinner appears inside AI bubble during generation (not a separate element).
- [ ] Streamed text updates the same AI bubble in-place.
- [ ] First message in a chat renders correctly (no extra spacing or missing avatar).
- [ ] Regenerate button replaces content of the *same* bubble — no new temporary bubble.
- [ ] Version switcher shows `< 1/2 >` in bottom-left of AI bubble.
- [ ] Edit button opens inline edit form inside the bubble (not modal).
- [ ] Delete button removes the message from the chat.
- [ ] New chat creates a fresh chat with greeting.

### Room Chat

- [ ] Create room modal: centered, character multi-select works.
- [ ] Room list in left rail shows rooms with member count.
- [ ] Room console (right Inspector) shows: current speaker, next speaker, mode selector.
- [ ] Free / Round-robin / Called modes switch correctly.
- [ ] Current speaker avatar/name is visible in console.
- [ ] Next speaker can be set from console.
- [ ] User message in room: right-aligned, speaker label shown.
- [ ] AI message in room: left-aligned with speaker avatar + name.
- [ ] Stream generation updates in-place inside room.
- [ ] Regenerate in room replaces the same bubble.
- [ ] Switching rooms loads the correct message history.
- [ ] Room member add/remove is visible in console.

### Character Inspector

- [ ] New character form opens in right Inspector, not a centered modal.
- [ ] Character card fields: name, prompt, greeting, scenario, example dialogue, creator notes.
- [ ] Avatar upload works from Inspector.
- [ ] Edit existing character opens in Inspector.
- [ ] Save and cancel behave as expected.

### Import Character

- [ ] Import Character triggers system file picker (not custom modal).
- [ ] Supported formats selectable: .json, .txt, .md, .png.
- [ ] After import, character appears in list and Inspector shows details.

### User Profile Inspector

- [ ] User profile settings open in right Inspector.
- [ ] User name, persona, avatar fields present.
- [ ] Save persists across page reload.

### Model/API Modal

- [ ] Model/API settings open as centered modal.
- [ ] Base URL, API Key, Model fields present.
- [ ] Temperature, Max Tokens, Stream toggle present.
- [ ] Test Connection button works (or shows appropriate feedback).
- [ ] Save persists settings across page reload.

### Rules Modal

- [ ] Rules editor opens as centered modal.
- [ ] Dialogue rules list with add/edit/toggle/delete.
- [ ] Regex rules list with add/edit/toggle/delete.
- [ ] Import/export rules works.
- [ ] Preset rules can be added.

### Error Handling

- [ ] Missing API key shows clear error (not blank page).
- [ ] Invalid regex shows error message, not crash.
- [ ] Network error during generation shows error in message bubble.
- [ ] Empty character import shows error message.

### V2 Constraints (Dev Only)

- [ ] `npm run test:v2` passes 0 failures.
- [ ] `routes/page-entry.js` does not import from `legacy-api` or `./api`.
- [ ] No ESM cache-busting query strings in source files.
- [ ] No `fetch("/api/...")` in `assets/v2-app.js`.

---

## Manual Notes

Record observations, unexpected behavior, or visual diffs from V1.

| Date | Area | Note |
|---|---|---|
| | | |

---

## Issues Found

| # | Area | Description | Severity | Fixed |
|---|---|---|---|---|
| | | | | |

Severity: `blocker` / `major` / `minor` / `cosmetic`.

---

## Result

- [ ] **PASS** — UI-Lock aligned with V1, all critical flows verified.
- [ ] **CONDITIONAL PASS** — Minor issues found, documented above, can proceed to Step H.
- [ ] **FAIL** — Blockers found, must fix before Beta feature completion.

Date: \_\_\_\_\_\_\_\_\_\_
Verified by: \_\_\_\_\_\_\_\_\_\_
