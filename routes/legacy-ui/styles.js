export function css() {
  return `
    :root {
      color-scheme: dark;
      --bg: #0e0f19;
      --panel: #151521;
      --panel-2: #1c1c2c;
      --line: #2b2a3e;
      --text: #e7e5f3;
      --muted: #8c8aa3;

      --accent: #8780f2;
      --accent-strong: #a79ff8;
      --accent-rgb: 135,128,242;
      --danger: #e07575;
      --bubble-user: #262144;
      --bubble-assistant: #1b1c28;
      font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;

      /* ── Display Density Variables ── */
      --ui-font: 14px;
      --ui-gap-xs: 4px;
      --ui-gap-sm: 8px;
      --ui-gap-md: 12px;
      --ui-gap-lg: 18px;

      --nav-rail-width: 50px;
      --nav-btn-size: 44px;

      --left-drawer-width: 300px;
      --right-inspector-width: 320px;
      --panel-padding: 14px;

      --chat-header-height: 58px;
      --chat-header-padding-y: 10px;
      --chat-header-padding-x: 18px;

      --avatar-xl: 56px;
      --avatar-lg: 54px;
      --avatar-md: 44px;
      --avatar-sm: 34px;
      --avatar-xs: 28px;

      --messages-padding: 18px;
      --messages-gap: 18px;
      --message-padding-y: 12px;
      --message-padding-x: 14px;

      --composer-min-height: 48px;
      --composer-action-width: 50px;
      --composer-padding-y: 10px;
      --composer-padding-x: 18px;
      --brand-logo-size: 24px;
      --center-min-width: 520px;
      --bubble-max-width: min(920px, 92%);
    }

    html.density-compact {
      --center-min-width: 420px;
      --ui-font: 13px;
      --nav-rail-width: 42px;
      --nav-btn-size: 36px;
      --left-drawer-width: 235px;
      --right-inspector-width: 270px;
      --panel-padding: 10px;
      --chat-header-height: 46px;
      --chat-header-padding-y: 6px;
      --chat-header-padding-x: 12px;
      --avatar-xl: 42px;
      --avatar-lg: 40px;
      --avatar-md: 34px;
      --avatar-sm: 28px;
      --avatar-xs: 22px;
      --messages-padding: 11px;
      --messages-gap: 11px;
      --message-padding-y: 9px;
      --message-padding-x: 11px;
      --composer-min-height: 42px;
      --composer-action-width: 42px;
      --composer-padding-y: 7px;
      --composer-padding-x: 12px;
      --brand-logo-size: 20px;
      --bubble-max-width: min(860px, 90%);
    }
    html.density-compact .tavern-shell[data-dock="settings"] {
      --left-drawer-width: 260px;
    }

    html.density-normal {
      --center-min-width: 520px;
      --ui-font: 14px;
      --nav-rail-width: 50px;
      --nav-btn-size: 44px;
      --left-drawer-width: 300px;
      --right-inspector-width: 320px;
      --panel-padding: 14px;
      --chat-header-height: 58px;
      --chat-header-padding-y: 10px;
      --chat-header-padding-x: 18px;
      --avatar-xl: 56px;
      --avatar-lg: 54px;
      --avatar-md: 40px;
      --avatar-sm: 34px;
      --avatar-xs: 28px;
      --messages-padding: 18px;
      --messages-gap: 18px;
      --message-padding-y: 12px;
      --message-padding-x: 14px;
      --composer-min-height: 48px;
      --composer-action-width: 50px;
      --composer-padding-y: 10px;
      --composer-padding-x: 18px;
      --brand-logo-size: 24px;
      --bubble-max-width: min(920px, 92%);
    }

    html.density-comfortable {
      --center-min-width: 560px;
      --ui-font: 15px;
      --nav-rail-width: 52px;
      --nav-btn-size: 46px;
      --left-drawer-width: 320px;
      --right-inspector-width: 340px;
      --panel-padding: 16px;
      --chat-header-height: 64px;
      --chat-header-padding-y: 12px;
      --chat-header-padding-x: 20px;
      --avatar-xl: 60px;
      --avatar-lg: 58px;
      --avatar-md: 42px;
      --avatar-sm: 36px;
      --avatar-xs: 30px;
      --messages-padding: 20px;
      --messages-gap: 20px;
      --message-padding-y: 13px;
      --message-padding-x: 15px;
      --composer-min-height: 50px;
      --composer-action-width: 52px;
      --composer-padding-y: 11px;
      --composer-padding-x: 20px;
      --brand-logo-size: 26px;
      --bubble-max-width: min(960px, 92%);
    }

    * { box-sizing: border-box; }
    html, body { min-height: 100%; margin: 0; background: linear-gradient(160deg, var(--bg) 0%, #12131f 40%, var(--bg) 100%); color: var(--text); }
    body { overflow: hidden; }
    button, input, textarea, select { font: inherit; }

    /* ── Winged Layout Shell ── */
    .tavern-shell {
      display: grid;
      grid-template-columns: auto minmax(520px, 1fr) auto;
      height: 100dvh;
      zoom: 1;
      min-height: 0;
      overflow: hidden;
      background: #12131f;
    }

    /* Left wing: drawer + nav rail, hugging center-chat from the left */
    .left-wing {
      justify-self: end;
      display: flex;
      flex-direction: row;
      height: 100%;
      min-height: 0;
      min-width: 0;
    }

    /* Nav rail: fixed 50px column, always visible */
    .nav-rail {
      width: var(--nav-rail-width);
      flex: 0 0 var(--nav-rail-width);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      padding: 12px 0;
      background: var(--panel);
      border-left: 1px solid var(--line);
      z-index: 10;
    }

    .nav-btn {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 2px;
      width: var(--nav-btn-size);
      padding: 8px 0 6px;
      color: var(--muted);
      background: transparent;
      border: 1px solid transparent;
      border-radius: 8px;
      cursor: pointer;
      transition: color 0.15s, background 0.15s;
    }
    .nav-btn:hover { color: var(--text); background: rgba(var(--accent-rgb), 0.08); }
    .nav-btn.active { color: var(--accent-strong); background: rgba(var(--accent-rgb), 0.12); }
    .nav-icon { font-size: 20px; line-height: 1; }
    .nav-label { font-size: 10px; line-height: 1; white-space: nowrap; }

    /* Left drawer: collapses to 0, expands leftward on .left-open */
    .left-drawer {
      width: 0;
      height: 100%;
      min-height: 0;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      background: var(--panel);
      border-right: 1px solid var(--line);
      transition: width 0.22s ease;
    }
    .left-drawer > [data-dock-content] {
      flex: 1;
      min-height: 0;
      width: var(--left-drawer-width);
      overflow: hidden;
      padding: var(--panel-padding);
    }
    .left-drawer > [data-dock-content="settings"] {
      overflow-y: auto;
      overflow-x: hidden;
    }
    .tavern-shell[data-dock="settings"] .left-drawer > [data-dock-content="settings"] {
      display: block;
      overflow-y: auto;
      overflow-x: hidden;
    }
    .tavern-shell.left-open .left-drawer {
      width: var(--left-drawer-width);
      overflow: hidden;
    }

    /* Right wing: inspector hugging center-chat from the right */
    .right-wing {
      justify-self: start;
      height: 100%;
      min-height: 0;
      min-width: 0;
    }

    /* Right inspector: collapses to 0, expands rightward on .right-open */
    .right-inspector {
      width: 0;
      height: 100dvh;
      min-height: 0;
      overflow: hidden;
      background: var(--panel);
      border-left: 1px solid var(--line);
      transition: width 0.22s ease;
    }
    .right-inspector > div {
      width: var(--right-inspector-width);
      padding: var(--panel-padding);
    }
    .tavern-shell.right-open .right-inspector {
      width: var(--right-inspector-width);
      overflow: hidden;
    }

    /* ── Dock content visibility (CSS-driven, preserves DOM state) ── */
    .left-drawer > [data-dock-content] { display: none; }
    .tavern-shell[data-dock="settings"] .left-drawer > [data-dock-content="settings"] { display: block; }
    .tavern-shell[data-dock="single"]   .left-drawer > [data-dock-content="single"]   { display: block; }
    .tavern-shell[data-dock="room"]     .left-drawer > [data-dock-content="room"]     { display: block; }

    .right-inspector > [data-dock-content] {
      display: none;
      height: 100%;
      min-height: 0;
      overflow-y: auto;
      overflow-x: hidden;
    }
    .tavern-shell[data-dock="single"] .right-inspector > [data-dock-content="single"] { display: block; }
    .tavern-shell[data-dock="room"]   .right-inspector > [data-dock-content="room"]   { display: block; }

    /* Backward compat: sidebar/inspector classes are kept for JS selectors */
    .sidebar, .inspector {
      min-width: 0;
      min-height: 0;
    }

    .brand { display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; }
    .brand-isolated-card {
      margin: 14px 14px 4px;
      padding: 14px 16px;
      background: rgba(30, 27, 75, 0.25);
      border: 2px solid rgba(135, 128, 242, 0.15);
      border-radius: 10px;
      box-shadow: 0 2px 12px rgba(0,0,0,0.15);
      flex-shrink: 0;
      transition: border-color 0.3s ease, box-shadow 0.4s ease;
    }
    .brand-isolated-card:hover {
      border-color: rgba(135, 128, 242, 0.35);
      box-shadow: 0 2px 12px rgba(0,0,0,0.15), 0 0 24px rgba(135, 128, 242, 0.1);
    }
    .brand-title-row {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .brand-logo {
      font-size: var(--brand-logo-size);
      font-weight: 700;
      font-style: italic;
      color: #fff;
      letter-spacing: 0.3px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .brand-emoji {
      font-size: 18px;
      display: inline-block;
      animation: wine-sway 3s ease-in-out infinite alternate;
    }
    @keyframes wine-sway {
      0% { transform: rotate(0deg) scale(1); }
      100% { transform: rotate(5deg) scale(1.04); }
    }
    .brand-subtitle {
      margin-top: 7px;
      font-size: var(--ui-font);
      color: #a0a0bb;
      font-style: normal;
      letter-spacing: 0.5px;
    }
    h1, h2, h3, p { margin: 0; }
    h1 { font-size: 20px; line-height: 1.2; }
    h2 { font-size: 18px; line-height: 1.25; }
    h3 { font-size: 15px; margin-bottom: 12px; }
    p, small, label { color: var(--muted); }
    label { display: block; font-size: 12px; margin-bottom: 6px; }

    input, textarea, select {
      width: 100%;
      color: var(--text);
      background: #151620;
      border: 1px solid #3a3752;
      border-radius: 8px;
      padding: 9px 10px;
      outline: none;
      transition: border-color 0.25s, box-shadow 0.25s;
    }

    textarea { resize: vertical; line-height: 1.55; }
    input:focus, textarea:focus, select:focus {
      border-color: var(--accent);
      box-shadow: 0 0 0 1px var(--accent), 0 0 10px rgba(var(--accent-rgb), 0.25);
      animation: input-breathe 2.8s ease-in-out infinite;
    }
    @keyframes input-breathe {
      0%, 100% { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent), 0 0 10px rgba(var(--accent-rgb), 0.2); }
      50% { border-color: var(--accent-strong); box-shadow: 0 0 0 1px var(--accent), 0 0 16px rgba(var(--accent-rgb), 0.3); }
    }

    .button, .icon-button {
      appearance: none;
      color: var(--text);
      background: var(--panel-2);
      border: 1px solid var(--line);
      border-radius: 6px;
      padding: 9px 12px;
      cursor: pointer;
      min-height: 38px;
    }
    .popout-button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 36px;
      height: 36px;
      font-size: 18px;
      color: var(--muted);
      background: transparent;
      border: 1px solid transparent;
      border-radius: 6px;
      text-decoration: none;
      transition: color 0.15s, background 0.15s;
    }
    .popout-button:hover {
      color: var(--text);
      background: rgba(var(--accent-rgb), 0.08);
    }

    .icon-button { width: 40px; padding: 0; font-size: 22px; line-height: 1; }
    .button:hover, .icon-button:hover { border-color: var(--accent); }
    .button.primary { background: #312d6b; border-color: #4840a8; }
    .button.primary:hover { border-color: var(--accent-strong); background: #3d3780; }
    .button.danger, .chat-tabs .danger { color: #ffd7d7; border-color: #6f3a3a; }
    .button.danger:hover { background: #5a2020; border-color: #a04040; }
    .button:disabled, textarea:disabled { opacity: 0.55; cursor: not-allowed; }
    .full { width: 100%; }

    .character-library { display: grid; gap: 12px; margin-bottom: 14px; }
    .character-add-menu-wrap { position: relative; }
    .character-add-button {
      width: 28px;
      min-height: 28px;
      height: 28px;
      font-size: 20px;
      line-height: 1;
    }
    .character-add-menu {
      position: absolute;
      top: calc(100% + 8px);
      right: 0;
      z-index: 20;
      display: grid;
      min-width: 150px;
      overflow: hidden;
      background: var(--panel);
      border: 1px solid var(--line);
      border-radius: 8px;
      box-shadow: 0 10px 24px rgba(0, 0, 0, 0.35);
    }
    .character-add-menu[hidden],
    #character-import-form[hidden] {
      display: none;
    }
    .character-add-menu-item {
      width: 100%;
      min-height: 36px;
      color: var(--text);
      background: transparent;
      border: 0;
      border-bottom: 1px solid var(--line);
      padding: 8px 12px;
      text-align: left;
      cursor: pointer;
      font-size: 13px;
    }
    .character-add-menu-item:last-child { border-bottom: 0; }
    .character-add-menu-item:hover { background: rgba(var(--accent-rgb), 0.08); color: var(--accent-strong); }
    .character-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
      margin-bottom: 2px;
    }
    .character-tile { margin: 0; min-width: 0; }
    .character-tile button {
      display: grid;
      justify-items: center;
      align-content: start;
      gap: 6px;
      width: 100%;
      min-height: 92px;
      color: var(--text);
      background: transparent;
      border: 1px solid transparent;
      border-radius: 8px;
      padding: 8px 4px;
      cursor: pointer;
    }
    .character-tile button:hover { background: rgba(var(--accent-rgb), 0.06); }
    .character-tile.active button { color: var(--accent-strong); }
    .character-tile .avatar {
      width: var(--avatar-lg);
      height: var(--avatar-lg);
      border-radius: 50%;
      object-fit: cover;
      border: 2px solid transparent;
      transition: border-color 0.2s, box-shadow 0.2s;
    }
    .character-tile .avatar.initial {
      background: var(--accent);
      color: var(--bg);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 20px;
      font-weight: 700;
    }
    .character-tile.active .avatar {
      border-color: var(--accent);
      box-shadow: 0 0 0 3px rgba(var(--accent-rgb), 0.22), 0 0 18px rgba(var(--accent-rgb), 0.35);
    }
    .character-detail-panel { margin-top: 14px; }
    .character-tile span {
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--muted);
      font-size: 12px;
    }
    .character-grid-empty { grid-column: 1 / -1; }
    .character-list { display: grid; gap: 8px; margin-bottom: 16px; }
    .character-item { margin: 0; }
    .character-item button {
      display: flex;
      gap: 10px;
      width: 100%;
      text-align: left;
      align-items: center;
      color: var(--text);
      background: var(--panel-2);
      border: 1px solid transparent;
      border-radius: 6px;
      padding: 8px 10px;
      cursor: pointer;
    }
    .character-item button .avatar { width: var(--avatar-md); height: var(--avatar-md); border-radius: 50%; object-fit: cover; flex-shrink: 0; }
    .character-item button .avatar.initial {
      background: var(--accent); color: var(--bg); display: flex; align-items: center; justify-content: center;
      font-size: 18px; font-weight: 700; flex-shrink: 0;
    }
    .character-item button .char-info { display: grid; gap: 2px; min-width: 0; flex: 1; }
    .character-item button span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .character-item button small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .character-item.active button { border-color: var(--accent); background: #1f1d3a; box-shadow: inset 2px 0 0 var(--accent); }
    .character-item span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .character-item small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

    .import-box { display: grid; gap: 12px; margin-bottom: 14px; }
    .import-box label { margin-top: 2px; }
    .stack { display: grid; gap: 14px; }
    .panel { display: grid; gap: 10px; padding: 14px; background: var(--panel-2); border: 1px solid var(--line); border-radius: 8px; margin-bottom: 14px; }

    /* accordion */
    .accordion-panel { border: 1px solid var(--line); border-radius: 8px; margin-bottom: 8px; overflow: hidden; }
    .accordion-panel[open] { background: var(--panel-2); }
    .accordion-panel.is-open { background: var(--panel-2); }
    .character-card-panel { overflow: visible; }
    .accordion-summary {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 14px;
      background: #12121d;
      border-bottom: 1px solid var(--line);
      cursor: pointer;
      list-style: none;
      font-size: 16px;
      font-weight: 700;
      color: var(--text);
      user-select: none;
    }
    .accordion-summary::-webkit-details-marker { display: none; }
    .accordion-summary:hover { background: rgba(var(--accent-rgb), 0.06); }
    .accordion-badge {
      font-size: 12px;
      font-weight: 400;
      color: var(--muted);
      margin-left: auto;
      max-width: 120px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .accordion-body { padding: 0 14px 14px; }
    .accordion-body .panel { border: 0; margin-bottom: 0; padding: 0; background: none; }

    /* modal */
    .modal-overlay { border: 0; padding: 0; background: rgba(0,0,0,0.6); backdrop-filter: blur(4px); }
    .modal-overlay::backdrop { background: none; }
    .modal-overlay[open] { display: flex; align-items: center; justify-content: center; position: fixed; inset: 0; width: 100vw; height: 100vh; max-width: none; max-height: none; }
    .modal-panel { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 20px 24px; width: 480px; max-height: 80vh; overflow-y: auto; }
    .modal-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; }
    .modal-header h3 { margin-bottom: 0; }

    .avatar-row { display: flex; align-items: center; gap: 12px; margin-bottom: 10px; }
    .avatar-xs { width: var(--avatar-xs); height: var(--avatar-xs); border-radius: 50%; object-fit: cover; }
    .avatar-xs.initial { width: var(--avatar-xs); height: var(--avatar-xs); border-radius: 50%; background: var(--line); color: var(--muted); display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 600; }
    .avatar-md { width: var(--avatar-md); height: var(--avatar-md); border-radius: 50%; object-fit: cover; }
    .avatar-md.initial { width: var(--avatar-md); height: var(--avatar-md); border-radius: 50%; background: var(--accent-bg); color: var(--accent); display: flex; align-items: center; justify-content: center; font-size: 18px; font-weight: 700; }
    .avatar-lg { width: var(--avatar-xl); height: var(--avatar-xl); border-radius: 50%; object-fit: cover; }
    .avatar-lg.initial { background: var(--accent); color: var(--bg); display: flex; align-items: center; justify-content: center; font-size: 24px; font-weight: 700; }
    .avatar-upload { font-size: 12px; color: var(--accent); cursor: pointer; }
    .avatar-upload:hover { color: var(--accent-strong); }
    .char-details { margin-top: 8px; }
    .char-summary { cursor: pointer; list-style: none; }
    .char-summary::-webkit-details-marker { display: none; }
    .char-summary .avatar-row { margin-bottom: 0; }
    details.stack { display: grid; gap: 10px; }
    details summary { cursor: pointer; padding: 6px 0; font-weight: 600; }
    details textarea, details input { margin-top: 6px; }

    .chat-pane {
      display: grid;
      grid-template-rows: auto minmax(0, 1fr) auto;
      min-width: 0;
      height: 100dvh;
      position: relative;
      background: transparent;
    }
    .chat-pane::before {
      content: "";
      position: absolute;
      inset: 0;
      background-image: var(--chat-bg);
      background-size: cover;
      background-position: center;
      background-repeat: no-repeat;
      filter: blur(40px) brightness(0.3);
      opacity: 0.45;
      z-index: 0;
      pointer-events: none;
    }
    .chat-pane .chat-header { position: relative; z-index: 2; }
    .chat-pane .messages,
    .chat-pane .composer { position: relative; z-index: 1; }

    .chat-header {
      display: flex;
      align-items: center;
      gap: var(--ui-gap-md);
      padding: var(--chat-header-padding-y) var(--chat-header-padding-x);
      border-bottom: 1px solid var(--line);
      min-height: var(--chat-header-height);
    }
    .chat-header-avatar { position: relative; flex-shrink: 0; cursor: pointer; }
    .chat-header .avatar-xl { width: var(--avatar-xl); height: var(--avatar-xl); border-radius: 50%; object-fit: cover; }
    .chat-header .avatar-xl.initial { width: var(--avatar-xl); height: var(--avatar-xl); border-radius: 50%; background: var(--accent); color: var(--bg); display: flex; align-items: center; justify-content: center; font-size: 24px; font-weight: 700; }
    .chat-header > div { flex: 1; min-width: 0; }
    .chat-header p {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .chat-dropdown {
      position: absolute;
      top: calc(100% + 8px);
      left: 0;
      background: var(--panel);
      border: 1px solid var(--line);
      border-radius: 8px;
      min-width: 240px;
      max-height: 300px;
      overflow-y: auto;
      z-index: 50;
      box-shadow: 0 8px 24px rgba(0,0,0,0.55);
    }
    .chat-dropdown-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .chat-dropdown-item:hover { background: var(--panel-2); }
    .chat-dropdown-item.active { border-left: 2px solid var(--accent); background: rgba(var(--accent-rgb), 0.08); }
    .chat-dropdown-item:not(:last-child) { border-bottom: 1px solid var(--line); }
    .chat-dropdown-btn {
      display: block;
      flex: 1;
      background: none; border: none; color: var(--text); cursor: pointer;
      font-size: 13px; text-align: left; padding: 10px 12px;
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    .chat-dropdown-btn:hover { color: var(--accent-strong); }
    .chat-dropdown-del-btn {
      flex-shrink: 0;
      background: none; border: none; color: var(--muted); cursor: pointer;
      font-size: 14px; padding: 10px 12px; line-height: 1;
    }
    .chat-dropdown-del-btn:hover { color: var(--danger); }
    .chat-dropdown-empty {
      padding: 14px; text-align: center; color: var(--muted); font-size: 13px;
    }

    .messages {
      display: flex;
      flex-direction: column;
      gap: var(--messages-gap);
      min-height: 0;
      overflow: auto;
      padding: var(--messages-padding);
    }

    .message-row {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      width: 100%;
    }
    .message-row.assistant { justify-content: flex-start; }
    .message-row.user { justify-content: flex-end; }
    .message-row .avatar {
      width: var(--avatar-md);
      height: var(--avatar-md);
      border-radius: 50%;
      object-fit: cover;
      flex: 0 0 var(--avatar-md);
      margin-top: 2px;
    }
    .message-row .avatar.initial {
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--accent);
      color: var(--bg);
      font-size: 17px;
      font-weight: 700;
    }

    .message-wrapper { max-width: min(920px, 92%); min-width: 0; }
    .message {
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: var(--message-padding-y) var(--message-padding-x);
      background: var(--bubble-assistant);
    }
    .message.user {
      background: var(--bubble-user);
      border-color: rgba(var(--accent-rgb), 0.18);
    }
    .message.error { border-color: #794040; background: #2a1d1f; }
    .message-content {
      font-family: var(--chat-font-family);
      font-size: var(--chat-font-size);
      line-height: 1.68;
      overflow-wrap: anywhere;
      white-space: normal;
    }
    .message-speaker {
      margin-bottom: 0.35rem;
      color: #8ee6cf;
      font-size: 0.78rem;
      font-weight: 700;
      line-height: 1.2;
    }
    .bubble-spinner {
      display: inline-block;
      width: 16px;
      height: 16px;
      border: 2px solid rgba(var(--accent-rgb), 0.22);
      border-top-color: var(--accent-strong);
      border-radius: 50%;
      animation: spin 0.7s linear infinite;
      vertical-align: -3px;
    }

    .message-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-top: 5px;
      padding: 0 4px;
      font-size: 12px;
    }
    .message-footer-left { display: flex; gap: 4px; align-items: center; }
    .message-footer-right { display: flex; gap: 4px; align-items: center; opacity: 0.35; transition: opacity 0.15s; }
    .message-row:hover .message-footer-right { opacity: 1; }
    .message-footer .version-tabs { margin-top: 0; }

    .regen-form { align-self: flex-end; margin-bottom: 2px; }
    .regen-btn {
      background: none; border: 1px solid var(--line); color: var(--muted);
      border-radius: 4px; padding: 2px 6px; cursor: pointer; font-size: 14px; line-height: 1;
    }
    .regen-btn:hover { border-color: var(--accent); color: var(--accent); }

    .msg-action { display: inline; }
    .msg-action-btn {
      background: none; border: none; color: var(--muted); cursor: pointer;
      font-size: 13px; padding: 0 3px; line-height: 1;
    }
    .msg-action-btn:hover { color: var(--accent); }
    .msg-action-btn-del:hover { color: #e55; }

    .version-tabs { margin-top: 0; display: flex; gap: 6px; align-items: center; }
    .version-nav-form { margin: 0; display: inline; }
    .version-nav-btn {
      background: none; border: 1px solid var(--line); color: var(--muted);
      border-radius: 3px; padding: 1px 6px; font-size: 11px; cursor: pointer;
      min-width: 22px; text-align: center;
    }
    .version-nav-btn:hover:not(:disabled) { border-color: var(--accent); color: var(--accent); }
    .version-nav-btn:disabled { opacity: 0.3; cursor: default; }
    .version-indicator { font-size: 11px; color: var(--muted); min-width: 28px; text-align: center; }

    .edit-form { margin-top: 8px; width: 100%; }
    .edit-form textarea { min-height: 200px; max-height: 60vh; min-width: 520px; width: 100%; background: #1a1a28; border: 1px solid var(--line); color: var(--text); border-radius: 4px; padding: 8px; font-size: 13px; line-height: 1.5; resize: both; box-sizing: border-box; }
    .edit-actions { display: flex; gap: 6px; margin-top: 4px; }
    .edit-actions .button { font-size: 12px; padding: 3px 10px; }

    .composer {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto var(--composer-action-width);
      gap: var(--ui-gap-sm);
      padding: var(--composer-padding-y) var(--composer-padding-x);
      border-top: 1px solid var(--line);
      background: #12131f;
    }
    .composer textarea { min-height: var(--composer-min-height); max-height: 120px; line-height: 1.45; padding: 8px 10px; }
    .send-button {
      min-height: var(--composer-min-height);
      width: var(--composer-action-width);
      padding: 0;
      font-size: 22px;
      line-height: 1;
    }
    .speaker-mention-list {
      display: flex;
      align-items: center;
      gap: 6px;
      max-width: min(15rem, 28vw);
      overflow-x: auto;
      padding: 0 2px;
    }
    .speaker-mention-list[hidden] { display: none; }
    .room-member-panel[hidden] { display: none; }
    .room-member-panel {
      display: grid;
      gap: 10px;
      margin-bottom: 12px;
    }
    .room-member-heading {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 10px;
    }
    .room-member-heading h3 { margin-bottom: 0; }
    .room-member-list {
      display: grid;
      gap: 8px;
    }
    .room-member-card {
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      min-width: 0;
      min-height: 4rem;
      color: var(--text);
      background: #171923;
      border: 1px solid var(--line);
      border-radius: 8px;
      padding: 8px 10px;
      text-align: left;
      cursor: pointer;
      transition: border-color 0.18s, box-shadow 0.18s, background 0.18s;
    }
    .room-member-card:hover,
    .room-member-card.selected-speaker {
      border-color: #64d7c4;
      background: #16232a;
    }
    .room-member-card.active-speaker {
      border-color: #69e0c6;
      box-shadow: 0 0 0 1px rgba(105, 224, 198, 0.4), 0 0 18px rgba(105, 224, 198, 0.24);
      animation: speaker-breathe 2.2s ease-in-out infinite;
    }
    @keyframes speaker-breathe {
      0%, 100% { box-shadow: 0 0 0 1px rgba(105, 224, 198, 0.3), 0 0 12px rgba(105, 224, 198, 0.16); }
      50% { box-shadow: 0 0 0 1px rgba(105, 224, 198, 0.75), 0 0 24px rgba(105, 224, 198, 0.34); }
    }
    .room-member-card.compact {
      justify-content: center;
      width: var(--avatar-sm);
      min-width: var(--avatar-sm);
      min-height: var(--avatar-sm);
      height: var(--avatar-sm);
      padding: 0;
      border-radius: 50%;
    }
    .room-member-card .avatar { flex: 0 0 auto; }
    .room-member-card .avatar.initial {
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--line);
      color: var(--muted);
      font-size: 11px;
      font-weight: 600;
      flex-shrink: 0;
    }
    .room-member-card.compact .avatar,
    .room-member-card.compact .avatar-lg {
      width: calc(var(--avatar-sm) - 4px);
      height: calc(var(--avatar-sm) - 4px);
      border-radius: 50%;
    }
    .room-member-info {
      display: grid;
      gap: 2px;
      min-width: 0;
    }
    .room-member-info strong,
    .room-member-info small {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .room-member-info strong { font-size: 0.9rem; }
    .room-member-info small { color: var(--muted); font-size: 0.76rem; }

    .room-item {
      display: block;
      position: relative;
    }
    .room-item.active .room-item-btn {
      background: var(--accent-bg);
      border-color: var(--accent);
    }
    .room-item-btn {
      display: flex;
      flex-direction: column;
      gap: 2px;
      width: 100%;
      padding: 10px 30px 10px 12px;
      background: none;
      border: 1px solid transparent;
      border-radius: 6px;
      cursor: pointer;
      text-align: left;
      color: var(--text);
      font-size: 0.85rem;
      transition: background 0.15s, border-color 0.15s;
    }
    .room-item-btn:hover {
      background: var(--accent-bg);
      border-color: var(--line);
    }
    .room-item-name {
      font-weight: 600;
      font-size: 0.9rem;
    }
    .room-item-meta {
      display: flex;
      gap: 8px;
      font-size: 0.75rem;
      color: var(--muted);
    }
    .room-item-mode {
      background: var(--line);
      padding: 0 6px;
      border-radius: 3px;
    }
    .room-delete-btn {
      background: none;
      border: none;
      color: var(--muted);
      cursor: pointer;
      font-size: 1rem;
      line-height: 1;
      padding: 0 6px;
      border-radius: 6px;
      transition: color 0.15s, background 0.15s;
      height: 28px;
      min-width: 28px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .room-delete-btn:hover {
      color: var(--danger, #e06c75);
      background: rgba(224, 108, 117, 0.1);
    }
    .room-delete-btn:disabled {
      opacity: 0.4;
      cursor: default;
      pointer-events: none;
    }
    .room-item .room-delete-btn {
      position: absolute;
      right: 4px;
      top: 50%;
      transform: translateY(-50%);
      z-index: 1;
    }
    .room-heading-actions {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .room-delete-inspector-btn {
      font-size: 0.95rem;
      height: 24px;
      min-width: 24px;
    }

    /* ── Room Header ── */
    .room-chat-header {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, auto) minmax(0, 1fr);
      align-items: center;
      padding: var(--chat-header-padding-y) var(--chat-header-padding-x);
      border-bottom: 1px solid var(--line);
      background: var(--surface);
    }
    .room-avatar-stack {
      display: flex;
      align-items: center;
      gap: 2px;
      flex-shrink: 0;
      justify-self: start;
      min-width: 0;
    }
    .room-avatar-main {
      flex: 0 0 auto;
      background: none;
      border: none;
      padding: 0;
      cursor: pointer;
      border-radius: 50%;
      transition: transform 0.2s, box-shadow 0.2s;
      z-index: 2;
      position: relative;
    }
    .room-avatar-main:active { transform: scale(0.95); }
    .room-avatar-main .avatar,
    .room-avatar-main .avatar-md {
      width: var(--avatar-md);
      height: var(--avatar-md);
      border-radius: 50%;
      border: 2px solid var(--accent);
    }
    .room-avatar-main .avatar-md.initial {
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--accent);
      color: var(--bg);
      font-size: 16px;
      font-weight: 700;
      flex-shrink: 0;
      width: var(--avatar-md);
      height: var(--avatar-md);
      border-color: var(--accent);
    }
    .room-avatar-mini-list {
      display: flex;
      align-items: center;
      margin-left: -8px;
    }
    .room-avatar-mini {
      flex: 0 0 auto;
      background: none;
      border: none;
      padding: 0;
      cursor: pointer;
      border-radius: 50%;
      margin-left: -6px;
      transition: transform 0.15s, opacity 0.15s;
      position: relative;
    }
    .room-avatar-mini:hover { transform: translateY(-2px); z-index: 3; }
    .room-avatar-mini .avatar,
    .room-avatar-mini .avatar-xs {
      width: var(--avatar-xs);
      height: var(--avatar-xs);
      border-radius: 50%;
      border: 2px solid var(--surface);
      box-shadow: 0 1px 3px rgba(0,0,0,0.3);
    }
    .room-avatar-mini .avatar-xs.initial {
      display: flex;
      align-items: center;
      justify-content: center;
      width: var(--avatar-xs);
      height: var(--avatar-xs);
      background: var(--line);
      color: var(--muted);
      font-size: 11px;
      font-weight: 600;
      flex-shrink: 0;
    }
    .room-avatar-overflow {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: var(--avatar-xs);
      height: var(--avatar-xs);
      border-radius: 50%;
      background: var(--line);
      color: var(--muted);
      font-size: 0.7rem;
      font-weight: 600;
      margin-left: -6px;
      flex-shrink: 0;
    }
    .room-header-title {
      font-size: 1.05rem;
      font-weight: 600;
      color: var(--text);
      min-width: 0;
      max-width: min(42vw, 28rem);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      justify-self: center;
      text-align: center;
    }
    .room-header-spacer {
      justify-self: end;
      min-width: 0;
    }
    @media (prefers-reduced-motion: reduce) {
      .room-avatar-main, .room-avatar-mini { transition: none; }
    }

    /* ── Composer Speaker ── */
    .room-composer {
      display: flex;
      align-items: flex-end;
      gap: 8px;
    }
    .room-composer[aria-busy="true"] {
      opacity: 0.65;
    }
    .composer-speaker {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 2px;
      flex-shrink: 0;
      width: calc(var(--avatar-sm) + 18px);
      padding: 4px 2px;
    }
    .composer-speaker .avatar-xs,
    .composer-speaker-avatar {
      width: var(--avatar-sm);
      height: var(--avatar-sm);
      border-radius: 50%;
      object-fit: cover;
    }
    .composer-speaker .avatar-xs.initial {
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--line);
      color: var(--muted);
      font-size: 12px;
      font-weight: 600;
      flex-shrink: 0;
    }
    .composer-speaker-avatar.placeholder {
      background: var(--line);
      border: 1px dashed var(--muted);
    }
    .composer-speaker-name {
      font-size: 0.65rem;
      color: var(--text);
      text-align: center;
      line-height: 1.2;
      max-width: 52px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .composer-speaker-name.empty {
      color: var(--muted);
      font-size: 0.6rem;
    }

    /* ── Room Inspector ── */
    .inspector-section {
      display: grid;
      gap: 6px;
    }
    .inspector-label {
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--muted);
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }
    .mode-group {
      display: flex;
      gap: 4px;
    }
    .mode-btn {
      flex: 1;
      padding: 6px 8px;
      font-size: 0.78rem;
      background: #1e1d2e;
      border: 1px solid var(--line);
      border-radius: 5px;
      color: var(--text);
      cursor: pointer;
      transition: background 0.15s, border-color 0.15s;
    }
    .mode-btn:hover { background: #2c2a43; }
    .mode-btn.active {
      background: var(--accent-bg);
      border-color: var(--accent);
      color: var(--accent);
    }
    .mode-btn:disabled { opacity: 0.4; cursor: not-allowed; }
    .speaker-row {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 0.85rem;
      padding: 4px 0;
    }
    .speaker-label { color: var(--muted); }
    .speaker-value { color: var(--text); font-weight: 500; }
    .inspector-member-list {
      display: grid;
      gap: 6px;
    }
    .inspector-member {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 8px;
      background: #171923;
      border: 1px solid var(--line);
      border-radius: 6px;
    }
    .inspector-member .avatar { flex: 0 0 auto; width: var(--avatar-xs); height: var(--avatar-xs); border-radius: 50%; }
    .inspector-member .avatar.initial {
      display: flex;
      align-items: center;
      justify-content: center;
      width: var(--avatar-xs);
      height: var(--avatar-xs);
      background: var(--line);
      color: var(--muted);
      font-size: 11px;
      font-weight: 600;
      flex-shrink: 0;
    }
    .inspector-member-info {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 1px;
    }
    .inspector-member-info .member-name {
      font-size: 0.82rem;
      font-weight: 500;
    }
    .member-badges {
      display: flex;
      gap: 4px;
      flex-wrap: wrap;
    }
    .badge {
      font-size: 0.65rem;
      padding: 0 5px;
      border-radius: 3px;
      line-height: 1.4;
    }
    .badge-current { background: #1a473a; color: #69e0c6; }
    .badge-next { background: #2f2a45; color: #a78bfa; }
    .inspector-member-actions {
      display: flex;
      flex-direction: column;
      gap: 3px;
      flex-shrink: 0;
    }
    .inspector-member-actions .ghost-button {
      font-size: 0.7rem;
      padding: 2px 6px;
      min-height: auto;
    }
    .force-speak-btn {
      color: #69e0c6 !important;
      border-color: #2a5a4c !important;
    }
    .force-speak-btn:disabled {
      opacity: 0.35;
      cursor: not-allowed;
    }
    /* ── Room Empty ── */
    .room-empty-actions {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 48px 24px;
    }
    .room-continue-btn {
      padding: 12px 28px;
      font-size: 1rem;
      font-weight: 600;
      border-radius: 10px;
      border: 1px solid var(--accent);
      background: rgba(105, 224, 198, 0.08);
      color: var(--accent);
      cursor: pointer;
      transition: background 0.2s;
    }
    .room-continue-btn:hover:not(:disabled) {
      background: rgba(105, 224, 198, 0.18);
    }
    .room-continue-btn:disabled {
      opacity: 0.35;
      cursor: not-allowed;
    }
    .room-empty-hint {
      color: var(--muted);
      font-size: 0.9rem;
    }
    .inspector-member-actions .remove-member-btn {
      padding: 2px 6px;
      font-size: 0.75rem;
      color: #e06c75;
      border-color: #e06c7544;
    }
    .inspector-member-actions .remove-member-btn:hover:not(:disabled) {
      background: #e06c7522;
      border-color: #e06c75;
    }
    /* ── Room Member Add ── */
    .room-member-add {
      display: flex;
      gap: 6px;
      margin-top: 10px;
      align-items: center;
    }
    .room-heading-actions .room-delete-btn {
      color: var(--muted);
    }
    .room-heading-actions .room-delete-btn:hover {
      color: var(--danger, #e06c75);
    }
    .room-member-add .room-member-select {
      flex: 1;
      min-width: 0;
      padding: 4px 6px;
      border-radius: 4px;
      border: 1px solid var(--line);
      background: var(--bg);
      color: var(--text);
      font-size: 0.8rem;
    }
    .room-member-add .add-member-btn {
      white-space: nowrap;
      padding: 4px 10px;
      font-size: 0.8rem;
    }
    /* ── Room Generating Busy State ── */
    .right-inspector [data-dock-content=room][data-room-busy="1"] .inspector-member-actions button,
    .right-inspector [data-dock-content=room][data-room-busy="1"] .mode-btn,
    .right-inspector [data-dock-content=room][data-room-busy="1"] .add-member-btn {
      opacity: 0.5;
    }

    .room-section {
      margin-top: 10px;
    }
    .room-create-btn {
      font-size: 0.85rem;
    }
    .room-modal-panel {
      width: 420px;
    }
    .room-member-checklist {
      display: grid;
      gap: 8px;
      max-height: 300px;
      overflow-y: auto;
      border: 1px solid var(--line);
      border-radius: 8px;
      padding: 8px 10px;
      background: #151620;
    }
    .room-check-item {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 6px 4px;
      border-radius: 6px;
      cursor: pointer;
      transition: background 0.15s;
    }
    .room-check-item:hover {
      background: rgba(var(--accent-rgb), 0.08);
    }
    .room-check-item input[type="checkbox"] {
      width: auto;
      accent-color: var(--accent);
      flex-shrink: 0;
    }
    .room-check-item .avatar {
      width: var(--avatar-sm);
      height: var(--avatar-sm);
      border-radius: 50%;
      object-fit: cover;
      flex-shrink: 0;
    }
    .room-check-item .avatar.initial {
      width: var(--avatar-sm);
      height: var(--avatar-sm);
      border-radius: 50%;
      background: var(--accent);
      color: var(--bg);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 16px;
      font-weight: 700;
      flex-shrink: 0;
    }
    .room-check-item span {
      color: var(--text);
      font-size: 0.88rem;
    }

    .split { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .compact-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; align-items: start; }
    .quick-settings {
      display: block;
      padding: 0;
      overflow: hidden;
    }
    .quick-settings .quick-settings-form {
      padding: var(--panel-padding);
      gap: var(--ui-gap-md);
    }
    .model-settings-button {
      width: 100%;
      margin-bottom: 0.75rem;
      font-size: 0.85rem;
    }
    .quick-settings-summary {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 14px;
      background: #12121d;
      border-bottom: 1px solid var(--line);
      cursor: pointer;
      list-style: none;
      font-size: 16px;
      font-weight: 700;
      color: var(--text);
    }
    .quick-settings-summary::-webkit-details-marker { display: none; }
    /* Unified chevron for all accordion panels */
    .chevron {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      color: var(--muted);
      font-size: 14px;
      line-height: 1;
      flex-shrink: 0;
    }
    .chevron::before { content: "▶"; font-size: 0.8em; transition: transform 0.18s ease; }
    details[open] .chevron::before { content: "▼"; }
    .quick-settings-form {
      padding: var(--panel-padding);
      gap: var(--ui-gap-md);
    }
    .quick-settings label,
    .quick-settings .stream-row {
      font-size: var(--ui-font);
    }
    .quick-settings input,
    .quick-settings select {
      min-height: 38px;
      padding: 8px 10px;
      font-size: var(--ui-font);
    }
    .quick-settings .compact-grid label {
      display: grid;
      grid-template-rows: auto 38px;
      gap: 6px;
      margin-bottom: 0;
      align-items: end;
    }
    .quick-settings .compact-grid input,
    .quick-settings .compact-grid select {
      margin-top: 0;
    }
    .quick-save-button {
      min-height: 34px;
      padding: 6px 12px;
      color: var(--text);
      background: #242338;
      border-color: #35334e;
      font-size: 13px;
    }
    .quick-save-button:hover { background: #2c2a43; border-color: #4a4770; }
    .stream-row {
      display: flex;
      align-items: center;
      gap: 8px;
      color: var(--muted);
    }
    .stream-toggle {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 28px;
      padding: 0 4px;
      color: var(--muted);
      background: transparent;
      border: 0;
      cursor: pointer;
      font-size: 13px;
    }
    .stream-light {
      width: 13px;
      height: 13px;
      border-radius: 50%;
      box-shadow: 0 0 8px currentColor;
    }
    .stream-toggle.on .stream-light { color: #59d98e; background: #59d98e; }
    .stream-toggle.off .stream-light { color: #e46f6f; background: #e46f6f; }
    .model-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-top: 8px;
    }
    .model-action-button {
      min-height: 34px;
      padding: 6px 10px;
      font-size: 12px;
    }
    .connection-light {
      width: 12px;
      height: 12px;
      border-radius: 50%;
      background: #5b5870;
      box-shadow: 0 0 0 1px var(--line);
    }
    .connection-light.ok {
      background: #59d98e;
      box-shadow: 0 0 8px rgba(89, 217, 142, 0.75);
    }
    .connection-light.error {
      background: #e46f6f;
      box-shadow: 0 0 8px rgba(228, 111, 111, 0.75);
    }
    .button-row { display: flex; justify-content: flex-end; }
    .delete-row { margin-top: 10px; }
    .check { display: flex; gap: 8px; align-items: center; color: var(--muted); }
    .check input { width: auto; }
    .flash {
      border: 1px solid var(--line);
      border-radius: 6px;
      padding: 10px;
      margin-bottom: 12px;
      line-height: 1.4;
    }
    .flash.ok { border-color: #3b3480; background: #1c1b33; }
    .flash.error { border-color: #794040; background: #2a1d1f; }
    .empty {
      color: var(--muted);
      border: 1px dashed var(--line);
      border-radius: 8px;
      padding: 14px;
      text-align: center;
    }
    .empty.large { margin: auto; width: min(420px, 90%); }

    .widget {
      display: grid;
      gap: 10px;
      min-height: 100vh;
      padding: 14px;
      background: var(--panel);
    }
    .widget-title { font-weight: 700; }
    .widget-line {
      color: var(--muted);
      min-height: 54px;
      overflow: hidden;
      line-height: 1.5;
    }

    /* ── Worldbook Modal ── */
    .worldbook-modal {
      position: fixed;
      inset: 0;
      z-index: 1000;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .worldbook-modal[hidden] { display: none; }
    .worldbook-backdrop {
      position: absolute;
      inset: 0;
      background: rgba(0,0,0,0.6);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
    }
    .worldbook-panel {
      position: relative;
      width: min(720px, 90vw);
      max-height: 80vh;
      background: var(--panel);
      border: 1px solid var(--line);
      border-radius: 12px;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      box-shadow: 0 16px 48px rgba(0,0,0,0.5);
    }
    .worldbook-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 16px 20px;
      border-bottom: 1px solid var(--line);
    }
    .worldbook-header h2 { margin: 0; }
    .worldbook-body {
      flex: 1;
      overflow-y: auto;
      padding: 20px;
    }
    body.overlay-open { overflow: hidden; }

    @media (max-width: 68.75rem) {
      .tavern-shell {
        grid-template-columns: 50px minmax(0, 1fr);
      }
      .left-drawer {
        position: fixed;
        left: 50px;
        top: 0;
        bottom: 0;
        z-index: 50;
        border-right: 1px solid var(--line);
        box-shadow: 4px 0 16px rgba(0,0,0,0.3);
      }
      .right-inspector {
        position: fixed;
        right: 0;
        top: 0;
        bottom: 0;
        z-index: 50;
        box-shadow: -4px 0 16px rgba(0,0,0,0.3);
      }
      .left-wing {
        justify-self: start;
        grid-column: 1;
        width: 50px;
      }
      .right-wing {
        grid-column: 2;
        width: 0;
        overflow: visible;
      }
      .nav-rail {
        border-left: 0;
        border-right: 1px solid var(--line);
      }
      .center-chat {
        grid-column: 2;
      }
    }

    @media (max-width: 47.5rem) {
      .center-chat { min-height: 80dvh; }
      .chat-header p { max-width: 100%; white-space: normal; }
      .composer { grid-template-columns: 1fr; }
      .speaker-mention-list { max-width: 100%; }
      .message { max-width: 100%; }
    }

    .spinner { display: none; position: fixed; top: 50%; left: 50%; transform: translate(-50%,-50%); z-index: 999; }
    .spinner-dot { width: 32px; height: 32px; border: 3px solid var(--line); border-top-color: var(--accent); border-radius: 50%; animation: spin 0.7s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }

    /* rules panels */
    .rules-stack {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      width: 100%;
    }
    .rules-accordion {
      width: 100%;
      border: 1px solid var(--line);
      border-radius: 0.5rem;
      background: rgba(21, 21, 33, 0.72);
      overflow: hidden;
    }
    .rules-accordion[open] {
      overflow: visible;
    }
    .quick-settings {
      overflow: visible;
    }
    .rules-accordion-title {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 14px;
      background: #12121d;
      border-bottom: 1px solid var(--line);
      cursor: pointer;
      list-style: none;
      font-size: 16px;
      font-weight: 700;
      color: var(--text);
      user-select: none;
    }
    .rules-accordion-title::-webkit-details-marker { display: none; }
    .rules-title-left {
      display: inline-flex;
      align-items: center;
      min-width: 0;
      gap: 0.5rem;
    }
    .rules-title-icon { color: var(--muted); opacity: 0.7; }
    .drawer-grid {
      max-height: 0;
      overflow: hidden;
      transition: max-height 0.35s cubic-bezier(0.25, 1, 0.5, 1);
    }
    .drawer-grid.is-open {
      max-height: none;
    }
    .quick-settings[open] .drawer-grid {
      max-height: none;
      overflow: visible;
    }
    .rules-accordion[open] .drawer-grid {
      max-height: none;
    }
    .rules-accordion .drawer-inner {
      opacity: 0;
      transform: translateY(-4px);
      transition: opacity 0.18s ease, transform 0.18s ease;
    }
    .rules-accordion[open] .drawer-inner {
      opacity: 1;
      transform: translateY(0);
    }
    .rules-accordion-body {
      padding: 0 0.75rem;
    }
    .rules-accordion-body .compact-rule-list {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      width: 100%;
    }
    .compact-rule-list {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      width: 100%;
    }
    .compact-rule-card,
    .rule-inline-form {
      display: flex;
      align-items: center;
      gap: 0.625rem;
      width: 100%;
      min-width: 0;
      padding: 0.625rem;
      background: rgba(26, 26, 40, 0.82);
      border: 1px solid rgba(43, 42, 62, 0.95);
      border-radius: 0.45rem;
    }
    .rule-inline-form {
      display: grid;
      grid-template-columns: minmax(0, 0.75fr) minmax(0, 1.25fr);
    }
    .rule-card-main {
      display: flex;
      flex: 1 1 auto;
      min-width: 0;
      flex-direction: column;
      gap: 0.2rem;
    }
    .rule-card-name {
      color: #d7d5e8;
      font-size: 0.88rem;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .rule-card-note {
      color: var(--muted);
      font-size: 0.76rem;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .rule-toggle-form,
    .rule-delete-form { flex: 0 0 auto; margin: 0; }
    .mini-switch {
      position: relative;
      display: inline-flex;
      align-items: center;
      width: 2.2em;
      aspect-ratio: 2 / 1;
      padding: 0;
      border: 1px solid var(--line);
      border-radius: 999rem;
      background: #373545;
      cursor: pointer;
    }
    .mini-switch::after {
      content: "";
      position: absolute;
      left: 0.18em;
      width: 0.72em;
      aspect-ratio: 1;
      border-radius: 999rem;
      background: #b9b6c9;
      transition: transform 0.16s ease, background 0.16s ease;
    }
    .mini-switch.on {
      border-color: rgba(var(--accent-rgb), 0.7);
      background: rgba(var(--accent-rgb), 0.35);
    }
    .mini-switch.on::after {
      transform: translateX(1.05em);
      background: var(--accent-strong);
    }
    .rule-icon-button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 2em;
      aspect-ratio: 1;
      color: var(--muted);
      background: transparent;
      border: 1px solid transparent;
      border-radius: 0.35rem;
      cursor: pointer;
    }
    .rule-icon-button:hover {
      color: #ffd7d7;
      border-color: #6f3a3a;
      background: rgba(111, 58, 58, 0.16);
    }
    .rules-actions {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(8rem, 1fr));
      gap: 0.5rem;
      width: 100%;
    }
    .ghost-button {
      appearance: none;
      min-width: 0;
      min-height: 34px;
      padding: 6px 12px;
      color: var(--text);
      background: #242338;
      border: 1px solid #35334e;
      border-radius: 6px;
      cursor: pointer;
      font-size: 13px;
    }
    .ghost-button:hover:not(:disabled) {
      background: #2c2a43;
      border-color: #4a4770;
    }
    .ghost-button:disabled { opacity: 0.45; cursor: not-allowed; }
    .rule-empty {
      color: var(--muted);
      border: 1px dashed var(--line);
      border-radius: 0.45rem;
      padding: 0.75rem;
      text-align: center;
      font-size: 0.82rem;
    }
    .regex-modal-panel {
      width: min(44rem, 92vw);
      display: flex;
      flex-direction: column;
      gap: 0.875rem;
    }
    .regex-form-grid,
    .regex-preview-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
      gap: 0.75rem;
    }
    .regex-wide { grid-column: 1 / -1; }
    .regex-preview-grid textarea { min-height: 10rem; }
    .regex-error {
      color: #ffb8b8;
      border: 1px solid #6f3a3a;
      border-radius: 0.45rem;
      padding: 0.6rem 0.75rem;
      background: rgba(111, 58, 58, 0.18);
    }

    /* ── Display Density Overrides ── */
    html.density-compact body,
    html.density-normal body,
    html.density-comfortable body { font-size: var(--ui-font); }
    html.density-compact .tavern-shell,
    html.density-normal .tavern-shell,
    html.density-comfortable .tavern-shell { grid-template-columns: auto minmax(var(--center-min-width), 1fr) auto; }
    html.density-compact .nav-rail,
    html.density-normal .nav-rail,
    html.density-comfortable .nav-rail { width: var(--nav-rail-width); flex-basis: var(--nav-rail-width); }
    html.density-compact .nav-rail { padding: 8px 0; gap: 2px; }
    html.density-compact .nav-btn,
    html.density-normal .nav-btn,
    html.density-comfortable .nav-btn { width: var(--nav-btn-size); }
    html.density-compact .nav-btn { padding: 6px 0 5px; }
    html.density-compact .nav-icon { font-size: 18px; }
    html.density-compact .nav-label { font-size: 9px; }
    html.density-compact .left-drawer > [data-dock-content],
    html.density-normal .left-drawer > [data-dock-content],
    html.density-comfortable .left-drawer > [data-dock-content] { width: var(--left-drawer-width); padding: var(--panel-padding); }
    html.density-compact .tavern-shell.left-open .left-drawer,
    html.density-normal .tavern-shell.left-open .left-drawer,
    html.density-comfortable .tavern-shell.left-open .left-drawer { width: var(--left-drawer-width); }
    html.density-compact .right-inspector > div,
    html.density-normal .right-inspector > div,
    html.density-comfortable .right-inspector > div { width: var(--right-inspector-width); padding: var(--panel-padding); }
    html.density-compact .tavern-shell.right-open .right-inspector,
    html.density-normal .tavern-shell.right-open .right-inspector,
    html.density-comfortable .tavern-shell.right-open .right-inspector { width: var(--right-inspector-width); }
    html.density-compact .brand-isolated-card { margin: 10px 10px 4px; padding: 10px 12px; border-radius: 8px; }
    html.density-compact .brand-logo { font-size: 20px; }
    html.density-compact .brand-subtitle { margin-top: 5px; font-size: 12px; }
    html.density-compact .chat-header,
    html.density-normal .chat-header,
    html.density-comfortable .chat-header { min-height: var(--chat-header-height); padding: var(--chat-header-padding-y) var(--chat-header-padding-x); }
    html.density-compact .chat-header { gap: 8px; }
    html.density-compact .chat-header .avatar-xl,
    html.density-compact .chat-header .avatar-xl.initial,
    html.density-normal .chat-header .avatar-xl,
    html.density-normal .chat-header .avatar-xl.initial,
    html.density-comfortable .chat-header .avatar-xl,
    html.density-comfortable .chat-header .avatar-xl.initial { width: var(--avatar-xl); height: var(--avatar-xl); }
    html.density-compact .chat-header .avatar-xl.initial { font-size: 18px; }
    html.density-compact .popout-button { width: 30px; height: 30px; font-size: 15px; }
    html.density-compact .button,
    html.density-compact .icon-button { min-height: 32px; padding: 6px 10px; }
    html.density-compact .messages,
    html.density-normal .messages,
    html.density-comfortable .messages { padding: var(--messages-padding); gap: var(--messages-gap); }
    html.density-compact .message-row { gap: 8px; }
    html.density-compact .message-row .avatar,
    html.density-normal .message-row .avatar,
    html.density-comfortable .message-row .avatar { width: var(--avatar-md); height: var(--avatar-md); flex-basis: var(--avatar-md); }
    html.density-compact .message-wrapper,
    html.density-normal .message-wrapper,
    html.density-comfortable .message-wrapper { max-width: var(--bubble-max-width); }
    html.density-compact .message,
    html.density-normal .message,
    html.density-comfortable .message { padding: var(--message-padding-y) var(--message-padding-x); }
    html.density-compact .message { border-radius: 10px; }
    html.density-compact .message-content { font-size: min(var(--chat-font-size), 14px); line-height: 1.58; }
    html.density-compact .composer,
    html.density-normal .composer,
    html.density-comfortable .composer { grid-template-columns: minmax(0, 1fr) auto var(--composer-action-width); padding: var(--composer-padding-y) var(--composer-padding-x) calc(var(--composer-padding-y) + 1px); }
    html.density-compact .composer { gap: 7px; }
    html.density-compact .composer textarea,
    html.density-normal .composer textarea,
    html.density-comfortable .composer textarea { min-height: var(--composer-min-height); }
    html.density-compact .composer textarea { padding: 7px 9px; }
    html.density-compact .send-button,
    html.density-normal .send-button,
    html.density-comfortable .send-button { width: var(--composer-action-width); min-height: var(--composer-min-height); }
    html.density-compact .send-button { font-size: 19px; }
    html.density-compact .character-grid { gap: 7px; }
    html.density-compact .character-tile button { min-height: 76px; gap: 4px; padding: 6px 3px; }
    html.density-compact .character-tile .avatar,
    html.density-normal .character-tile .avatar,
    html.density-comfortable .character-tile .avatar { width: var(--avatar-lg); height: var(--avatar-lg); }
    html.density-compact .character-tile span { font-size: 11px; }
    html.density-compact .character-list { gap: 6px; }
    html.density-compact .character-item button { gap: 8px; padding: 7px 8px; }
    html.density-compact .character-item button .avatar,
    html.density-compact .character-item button .avatar.initial { width: var(--avatar-md); height: var(--avatar-md); font-size: 15px; }
    html.density-compact .avatar-md,
    html.density-compact .avatar-md.initial,
    html.density-normal .avatar-md,
    html.density-normal .avatar-md.initial,
    html.density-comfortable .avatar-md,
    html.density-comfortable .avatar-md.initial { width: var(--avatar-md); height: var(--avatar-md); }
    html.density-compact .avatar-lg,
    html.density-compact .avatar-lg.initial,
    html.density-normal .avatar-lg,
    html.density-normal .avatar-lg.initial,
    html.density-comfortable .avatar-lg,
    html.density-comfortable .avatar-lg.initial { width: var(--avatar-xl); height: var(--avatar-xl); }
    html.density-compact .avatar-xs,
    html.density-compact .avatar-xs.initial,
    html.density-normal .avatar-xs,
    html.density-normal .avatar-xs.initial,
    html.density-comfortable .avatar-xs,
    html.density-comfortable .avatar-xs.initial { width: var(--avatar-xs); height: var(--avatar-xs); }
    html.density-compact .room-chat-header { padding: 6px 12px; min-height: var(--chat-header-height); }
    html.density-compact .room-avatar-main .avatar,
    html.density-compact .room-avatar-main .avatar-md { width: var(--avatar-md); height: var(--avatar-md); }
    html.density-compact .room-avatar-mini .avatar,
    html.density-compact .room-avatar-mini .avatar-xs,
    html.density-compact .room-avatar-overflow { width: var(--avatar-xs); height: var(--avatar-xs); }
    html.density-compact .room-header-title { font-size: 0.95rem; max-width: min(38vw, 22rem); }
    html.density-compact .room-member-card.compact { width: 36px; min-width: 36px; height: 36px; min-height: 36px; }
    html.density-compact .room-member-card.compact .avatar,
    html.density-compact .room-member-card.compact .avatar-lg { width: 28px; height: 28px; }
    html.density-compact .composer-speaker { width: 42px; }
    html.density-compact .composer-speaker .avatar-xs,
    html.density-compact .composer-speaker-avatar { width: 26px; height: 26px; }
    html.density-compact .composer-speaker-name { max-width: 42px; font-size: 0.58rem; }
    html.density-compact .panel { padding: 10px; gap: 8px; margin-bottom: 10px; }
    html.density-compact .quick-settings-summary,
    html.density-compact .rules-accordion-title,
    html.density-compact .accordion-summary { padding: 10px; font-size: 14px; }
    html.density-compact .quick-settings .quick-settings-form,
    html.density-compact .quick-settings-form { padding: 10px; gap: 8px; }
    html.density-compact .inspector-member .avatar { width: var(--avatar-xs); height: var(--avatar-xs); }
    html.density-compact .room-check-item .avatar,
    html.density-compact .room-check-item .avatar.initial { width: 30px; height: 30px; }

    @media (max-width: 68.75rem) {
      html.density-compact .tavern-shell,
      html.density-normal .tavern-shell,
      html.density-comfortable .tavern-shell { grid-template-columns: var(--nav-rail-width) minmax(0, 1fr); }
      html.density-compact .left-drawer,
      html.density-normal .left-drawer,
      html.density-comfortable .left-drawer { left: var(--nav-rail-width); }
      html.density-compact .left-wing,
      html.density-normal .left-wing,
      html.density-comfortable .left-wing { width: var(--nav-rail-width); }
    }
  `;
}
