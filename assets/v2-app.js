// Hana Tavern V2 Alpha UI-Lock client — no /api/* dependency. Live transport is POST /page or POST /widget.
(function(){
  "use strict";

  var boot = window.__HANA_TAVERN_V2__ || {};
  var isWidget = !!window.__HANA_TAVERN_WIDGET__;
  var app = document.getElementById("app");
  var MODEL_MODE_PRESETS = {
    strict: { temperature: "0.50", topP: "0.75", frequencyPenalty: "0.10", maxTokens: "700" },
    balanced: { temperature: "0.85", topP: "0.90", frequencyPenalty: "0.20", maxTokens: "900" },
    creative: { temperature: "1.15", topP: "0.95", frequencyPenalty: "0.35", maxTokens: "1200" }
  };
  var UI_THEMES = [
    { id: "amethyst", name: "紫晶梦境", color: "#8780f2" },
    { id: "iceblue", name: "冰蓝夜幕", color: "#72bfff" },
    { id: "deepgreen", name: "深海青绿", color: "#49c7aa" },
    { id: "ember", name: "酒红余烬", color: "#c86a73" },
    { id: "obsidian", name: "黑曜低光", color: "#8d94a7" }
  ];
  var UI_THEME_STORAGE_KEY = "hana-tavern-v2-ui-theme";
  function isValidUiTheme(value) {
    return UI_THEMES.some(function(theme){ return theme.id === value; });
  }
  function normalizeModelPreset(value) {
    value = String(value || "balanced");
    if (value === "wild") return "creative";
    return MODEL_MODE_PRESETS[value] || value === "custom" ? value : "balanced";
  }
  function modelNumberValue(value, fallback) {
    return value === 0 || value ? String(value) : String(fallback);
  }
  function sameModelNumber(value, expected) {
    var actual = Number(value);
    var target = Number(expected);
    return Number.isFinite(actual) && Math.abs(actual - target) < 0.0001;
  }
  function resolvedModelPreset(settings) {
    settings = settings || {};
    var presetId = normalizeModelPreset(settings.modePreset);
    if (presetId === "custom") return "custom";
    var preset = MODEL_MODE_PRESETS[presetId];
    if (!preset) return "custom";
    var matches = sameModelNumber(settings.temperature, preset.temperature) &&
      sameModelNumber(settings.topP, preset.topP) &&
      sameModelNumber(settings.frequencyPenalty, preset.frequencyPenalty) &&
      sameModelNumber(settings.maxTokens, preset.maxTokens);
    return matches ? presetId : "custom";
  }
  function normalizeUiTheme(value, fallback) {
    var normalized = String(value || "").trim();
    if (isValidUiTheme(normalized)) return normalized;
    var fallbackTheme = String(fallback || "").trim();
    return isValidUiTheme(fallbackTheme) ? fallbackTheme : "amethyst";
  }
  function readStoredUiTheme() {
    try {
      var stored = window.localStorage && window.localStorage.getItem(UI_THEME_STORAGE_KEY);
      return isValidUiTheme(stored) ? stored : "";
    } catch (_) {
      return "";
    }
  }
  function rememberUiTheme(theme) {
    var id = normalizeUiTheme(theme);
    try {
      if (window.localStorage) window.localStorage.setItem(UI_THEME_STORAGE_KEY, id);
    } catch (_) {}
    return id;
  }
  function resolvedUiTheme() {
    return normalizeUiTheme(
      ui.pendingTheme ||
      readStoredUiTheme() ||
      (boot.settings && boot.settings.uiTheme) ||
      document.documentElement.dataset.theme
    );
  }
  var ui = {
    tab: boot.session && boot.session.type === "room" ? "rooms" : "single",
    inspector: "character",
    modal: null,
    charMenu: false,
    busy: false,
    error: "",
    modelTestStatus: "idle",
    modelTestMessage: "",
    editingMessageId: "",
    settingsPanel: "theme",
    characterDetailOpen: false,
    userDrawerOpen: false,
    deleteCharacterConfirmId: "",
    deleteRoomConfirmId: "",
    deleteWorldBookConfirmId: "",
    roomManageOpen: false,
    roomAddOpen: false,
    roomRemoveMode: false,
    singleDraft: "",
    roomDraft: "",
    composerMenuOpen: false,
    inputMode: "character",
    pendingActDivider: null,
    roomGeneration: null,
    leftDockOpen: true,
    rightDockOpen: true,
    characterExportMenuId: "",
    characterExportStatus: "",
    worldBookMenuOpen: false,
    worldBookExportStatus: "",
    chatHistoryExportStatus: "",
    chatHistoryExportFullPath: "",
    pendingTheme: "",
    modelDraft: null
  };

  function h(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }
  function attr(value) { return h(value); }
  function firstChar(value) {
    var s = String(value || "?").trim();
    return h(Array.from(s)[0] || "?");
  }
  function safeFileName(value, fallback) {
    var name = String(value || fallback || "character").trim() || "character";
    return name.replace(/[\\\/:*?"<>|]+/g, "-").replace(/\s+/g, "_").slice(0, 60) || "character";
  }
  function downloadBlob(fileName, blob) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function(){ URL.revokeObjectURL(url); }, 1000);
  }
  async function saveBlob(fileName, blob, pickerTypes) {
    return saveBlobProduced(fileName, function(){ return blob; }, pickerTypes);
  }
  async function saveBlobProduced(fileName, createBlob, pickerTypes) {
    if (typeof window.showSaveFilePicker === "function") {
      try {
        var handle = await window.showSaveFilePicker({
          suggestedName: fileName,
          types: pickerTypes || [],
          excludeAcceptAllOption: false
        });
        var pickedBlob = await createBlob();
        var writable = await handle.createWritable();
        await writable.write(pickedBlob);
        await writable.close();
        return "picker";
      } catch (error) {
        if (error && error.name === "AbortError") return "cancelled";
        console.warn("[hana] save picker unavailable, fallback to download", error && (error.message || error.name) || error);
      }
    }
    var blob = await createBlob();
    downloadBlob(fileName, blob);
    return "download";
  }
  function downloadJson(fileName, payload) {
    downloadBlob(fileName, new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" }));
  }
  async function saveJson(fileName, payload) {
    return saveBlob(fileName, new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" }), [{
      description: "JSON 文件",
      accept: { "application/json": [".json"] }
    }]);
  }

  function triggerFileDownload(url, fileName) {
    var iframe = document.createElement("iframe");
    iframe.style.display = "none";
    iframe.setAttribute("aria-hidden", "true");
    document.body.appendChild(iframe);
    iframe.src = url;
    setTimeout(function(){ try { iframe.remove(); } catch (_) {} }, 60000);
  }
  function triggerCharacterExportDownload(characterId, format, fileName) {
    var url = routeUrl("/character-export/" + encodeURIComponent(characterId) + "/" + encodeURIComponent(format || "json") + "?v=" + encodeURIComponent(Date.now()));
    triggerFileDownload(url, fileName);
    return "server-download";
  }
  function triggerWorldBookExportDownload(bookId, fileName) {
    var scope = bookId ? encodeURIComponent(bookId) : "all";
    var url = routeUrl("/world-book-export/" + scope + "?v=" + encodeURIComponent(Date.now()));
    triggerFileDownload(url, fileName);
    return "server-download";
  }


  function loadImage(src) {
    return new Promise(function(resolve, reject){
      if (!src) return resolve(null);
      var img = new Image();
      img.onload = function(){ resolve(img); };
      img.onerror = function(){ resolve(null); };
      img.src = src;
    });
  }
  function canvasBlob(canvas, type, quality) {
    return new Promise(function(resolve, reject){
      canvas.toBlob(function(blob){ blob ? resolve(blob) : reject(new Error("图片生成失败。")); }, type || "image/png", quality);
    });
  }
  async function makeLowResAmbientBlob(file) {
    if (!file || !/^image\//.test(String(file.type || ""))) throw new Error("请选择图片文件。");
    var url = URL.createObjectURL(file);
    try {
      var img = await loadImage(url);
      if (!img || !img.width || !img.height) throw new Error("背景图读取失败。");
      var maxEdge = 960;
      var scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
      var width = Math.max(1, Math.round(img.width * scale));
      var height = Math.max(1, Math.round(img.height * scale));
      var canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      var ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, width, height);
      try {
        var webp = await canvasBlob(canvas, "image/webp", .84);
        return { blob: webp, fileName: "background-ambient.webp" };
      } catch (_) {
        var jpeg = await canvasBlob(canvas, "image/jpeg", .86);
        return { blob: jpeg, fileName: "background-ambient.jpg" };
      }
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  function writeWrappedText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
    var source = String(text || "").replace(/\s+/g, " ").trim();
    if (!source) return y;
    var chars = Array.from(source);
    var line = "";
    var lines = [];
    for (var i = 0; i < chars.length; i += 1) {
      var test = line + chars[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = chars[i];
        if (lines.length >= maxLines) break;
      } else {
        line = test;
      }
    }
    if (lines.length < maxLines && line) lines.push(line);
    lines.slice(0, maxLines).forEach(function(item, index){
      var out = item;
      if (index === maxLines - 1 && lines.length >= maxLines && i < chars.length) out = out.replace(/.$/, "…");
      ctx.fillText(out, x, y + index * lineHeight);
    });
    return y + Math.min(lines.length, maxLines) * lineHeight;
  }
  function crc32(bytes) {
    if (!crc32.table) {
      crc32.table = [];
      for (var n = 0; n < 256; n += 1) {
        var c = n;
        for (var k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        crc32.table[n] = c >>> 0;
      }
    }
    var crc = 0xffffffff;
    for (var i = 0; i < bytes.length; i += 1) crc = crc32.table[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }
  function concatBytes(parts) {
    var size = parts.reduce(function(total, part){ return total + part.length; }, 0);
    var out = new Uint8Array(size);
    var offset = 0;
    parts.forEach(function(part){ out.set(part, offset); offset += part.length; });
    return out;
  }
  function pngChunk(type, data) {
    var typeBytes = new TextEncoder().encode(type);
    var out = new Uint8Array(12 + data.length);
    var view = new DataView(out.buffer);
    view.setUint32(0, data.length);
    out.set(typeBytes, 4);
    out.set(data, 8);
    view.setUint32(8 + data.length, crc32(concatBytes([typeBytes, data])));
    return out;
  }
  function embedPngTextChunk(buffer, keyword, text) {
    var bytes = new Uint8Array(buffer);
    var typeDecoder = new TextDecoder("latin1");
    var offset = 8;
    while (offset + 12 <= bytes.length) {
      var view = new DataView(bytes.buffer, bytes.byteOffset + offset, 8);
      var length = view.getUint32(0);
      var type = typeDecoder.decode(bytes.slice(offset + 4, offset + 8));
      if (type === "IEND") {
        var data = concatBytes([new TextEncoder().encode(keyword), new Uint8Array([0]), new TextEncoder().encode(text)]);
        return new Blob([bytes.slice(0, offset), pngChunk("tEXt", data), bytes.slice(offset)], { type: "image/png" });
      }
      offset += 12 + length;
    }
    return new Blob([bytes], { type: "image/png" });
  }
  async function characterPngBlob(character, payload) {
    var canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 900;
    var ctx = canvas.getContext("2d");
    var gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    gradient.addColorStop(0, "#19182a");
    gradient.addColorStop(.55, "#211323");
    gradient.addColorStop(1, "#140e15");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "rgba(135,128,242,.18)";
    ctx.beginPath();
    ctx.arc(96, 120, 210, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(151,64,110,.16)";
    ctx.beginPath();
    ctx.arc(545, 690, 260, 0, Math.PI * 2);
    ctx.fill();

    var img = await loadImage(avatarUrl(character, "character"));
    if (img) {
      var box = 292;
      var x = (canvas.width - box) / 2;
      var y = 86;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, box, box, 36);
      ctx.clip();
      var scale = Math.max(box / img.width, box / img.height);
      var dw = img.width * scale;
      var dh = img.height * scale;
      ctx.drawImage(img, x + (box - dw) / 2, y + (box - dh) / 2, dw, dh);
      ctx.restore();
      ctx.strokeStyle = "rgba(255,255,255,.28)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x, y, box, box, 36);
      ctx.stroke();
    } else {
      ctx.fillStyle = "rgba(255,255,255,.10)";
      ctx.beginPath();
      ctx.roundRect(174, 86, 292, 292, 36);
      ctx.fill();
      ctx.fillStyle = "#f0edf8";
      ctx.font = "800 92px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(Array.from(character.name || "?")[0] || "?", 320, 265);
    }

    ctx.textAlign = "center";
    ctx.fillStyle = "#f4efff";
    ctx.font = "800 42px Inter, sans-serif";
    ctx.fillText(character.name || "未命名角色", 320, 450);
    ctx.fillStyle = "rgba(240,237,248,.72)";
    ctx.font = "22px Inter, sans-serif";
    ctx.fillText("Hana Tavern Character Card", 320, 488);
    ctx.textAlign = "left";
    ctx.font = "22px Inter, sans-serif";
    ctx.fillStyle = "rgba(240,237,248,.82)";
    writeWrappedText(ctx, character.greeting || character.prompt || "", 74, 560, 492, 34, 7);
    ctx.fillStyle = "rgba(167,159,248,.84)";
    ctx.font = "18px Inter, sans-serif";
    ctx.fillText("Embedded JSON metadata · 可重新导入", 74, 828);

    var base = await canvasBlob(canvas, "image/png");
    return embedPngTextChunk(await base.arrayBuffer(), "chara", characterExportJson(payload));
  }

  function routeUrl(path) {
    var pathname = location.pathname || "/page";
    var base = pathname.replace(/\/(page|widget)\/?$/, "");
    if (base === pathname) base = pathname.replace(/\/[^/]*$/, "");
    var url = new URL((base || "") + path, location.href);
    var current = new URLSearchParams(location.search || "");
    current.forEach(function(value, key) {
      if (!url.searchParams.has(key)) url.searchParams.append(key, value);
    });
    return url.pathname + url.search + url.hash;
  }
  function postPath() { return isWidget ? "/widget" : "/page"; }

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj || {}, key);
  }
  function formValue(form, name) {
    var el = form && form.querySelector ? form.querySelector('[name="' + name + '"]') : null;
    return el ? String(el.value || "") : "";
  }
  function captureModelSettingsForm(form) {
    if (!form || !form.querySelector || !form.querySelector('[name="baseUrl"]')) return;
    ui.modelDraft = {
      baseUrl: formValue(form, "baseUrl"),
      apiKey: formValue(form, "apiKey"),
      model: formValue(form, "model"),
      systemLanguage: formValue(form, "systemLanguage") || "zh-CN"
    };
  }
  function modelDraftValue(settings, name, fallback) {
    var draft = ui.modelDraft || {};
    if (hasOwn(draft, name)) return draft[name];
    if (settings && hasOwn(settings, name)) return settings[name];
    return fallback || "";
  }

  function readTextFile(file) {
    return new Promise(function(resolve, reject){
      var reader = new FileReader();
      reader.onload = function(){ resolve(String(reader.result || "")); };
      reader.onerror = function(){ reject(reader.error || new Error("文件读取失败。")); };
      reader.readAsText(file);
    });
  }

  function avatarUrl(entity, kind) {
    entity = entity || {};
    if (kind === "user") {
      if (!entity.userAvatarPath) return "";
      return routeUrl("/avatar/user?v=" + encodeURIComponent(entity.userAvatarUpdatedAt || entity.userAvatarPath || ""));
    }
    if (!entity.id || !entity.avatarPath) return "";
    return routeUrl("/avatar/" + encodeURIComponent(entity.id) + "?v=" + encodeURIComponent(entity.avatarUpdatedAt || entity.updatedAt || entity.avatarPath || ""));
  }
  function backgroundUrl(character) {
    if (!character || !character.id || !character.backgroundPath) return "";
    return routeUrl("/background/" + encodeURIComponent(character.id) + "?v=" + encodeURIComponent(character.backgroundUpdatedAt || character.updatedAt || character.backgroundPath || ""));
  }
  function roomAmbientBackgroundUrl(room) {
    if (!room || !room.id || !room.ambientBackgroundPath) return "";
    return routeUrl("/room-background/" + encodeURIComponent(room.id) + "?v=" + encodeURIComponent(room.ambientBackgroundUpdatedAt || room.updatedAt || room.ambientBackgroundPath || ""));
  }
  function ambientBackgroundUrl() {
    return "";
  }
  function renderGlobalAmbientLayer() {
    var src = ambientBackgroundUrl();
    var style = src ? ' style="--ambient-bg:url(' + attr(src) + ')"' : '';
    return '<div class="global-ambient-layer" aria-hidden="true"' + style + '></div>';
  }
  function renderAmbientBackgroundLayer() {
    var src = ambientBackgroundUrl();
    var style = src ? ' style="--chat-bg:url(' + attr(src) + ')"' : '';
    return '<div class="chat-ambient-backdrop" aria-hidden="true"' + style + '></div>';
  }
  function avatar(entity, cls, kind) {
    entity = entity || {};
    var name = kind === "user" ? ((boot.settings && boot.settings.userName) || "你") : (entity.name || "?");
    var src = avatarUrl(kind === "user" ? (boot.settings || {}) : entity, kind || "character");
    var klass = "avatar" + (cls ? " " + cls : "");
    if (src) return '<img class="' + klass + '" alt="" src="' + attr(src) + '">';
    return '<div class="' + klass + ' initial">' + firstChar(name) + '</div>';
  }
  function byId(list, id) {
    id = String(id || "");
    return (list || []).find(function(item){ return String(item && item.id || "") === id; }) || null;
  }
  function roomTitle(room) { return (room && (room.name || room.title)) || "群聊房间"; }
  function memberNames(members) { return (members || []).map(function(m){ return m.name; }).filter(Boolean).join("、"); }
  function compactMemberTitle(members) {
    members = members || [];
    if (members.length > 2) return (members[0].name || "成员") + "、" + (members[1].name || "成员") + "等 " + members.length + " 人";
    return memberNames(members);
  }
  function normalizeRoomName(value) {
    return String(value || "")
      .replace(/\s+/g, "")
      .replace(/[，,、|\/\\]+/g, "、")
      .replace(/^、+|、+$/g, "");
  }
  function roomMembersForRoom(room) {
    var ids = (room && room.memberIds) || [];
    return (boot.characters || []).filter(function(ch){ return ids.indexOf(ch.id) !== -1; });
  }
  function roomMemberById(id) {
    return byId(boot.roomMembers || [], id);
  }
  function roomGenerationLock() {
    var lock = ui.roomGeneration;
    if (!lock) return null;
    var activeId = activeRoomId && activeRoomId();
    if (lock.roomId && activeId && String(lock.roomId) !== String(activeId)) return null;
    return lock;
  }
  function isRoomGenerating(roomId) {
    var lock = ui.roomGeneration;
    if (!lock) return false;
    if (!roomId || !lock.roomId) return true;
    return String(lock.roomId) === String(roomId);
  }
  function roomGenerationText(lock) {
    lock = lock || roomGenerationLock();
    return ((lock && lock.speakerName) || "角色") + "正在发言…";
  }
  function roomSpeakableMembers() {
    var room = boot.activeRoom || {};
    var memberIds = new Set(((room.memberIds || [])).map(String));
    var mutedIds = new Set(((room.mutedMemberIds || [])).map(String));
    return (boot.roomMembers || []).filter(function(member){
      var id = String(member && member.id || "");
      return id && memberIds.has(id) && !mutedIds.has(id);
    });
  }
  function roomListTitle(room) {
    var members = roomMembersForRoom(room);
    var fullNames = members.map(function(m) { return m.name; }).filter(Boolean).join("、");
    var title = room.name || room.title || "群聊房间";
    if (fullNames && normalizeRoomName(title) === normalizeRoomName(fullNames)) {
      return compactMemberTitle(members);
    }
    if (!title || title === "群聊房间") return members.length ? (members.length + " 人房间") : "群聊房间";
    return title;
  }
  function modeLabel(value) {
    return value === "round_robin" ? "轮流" : (value === "called" ? "点名" : "自由");
  }
  function currentMode() {
    if (isWidget) return boot.session && boot.session.type === "room" ? "room" : "single";
    if (ui.tab === "rooms") return "room";
    if (ui.tab === "settings") return boot.session && boot.session.type === "room" ? "room" : "single";
    return "single";
  }
  function activeSessionMode() {
    return boot.session && boot.session.type === "room" ? "room" : "single";
  }

  function setBootTheme(theme, options) {
    options = options || {};
    var id = normalizeUiTheme(theme);
    if (options.remember !== false) rememberUiTheme(id);
    boot.settings = Object.assign({}, boot.settings || {}, { uiTheme: id });
    document.documentElement.dataset.theme = id;
    return id;
  }
  function applyTheme(theme) {
    var id = theme ? normalizeUiTheme(theme) : resolvedUiTheme();
    boot.settings = Object.assign({}, boot.settings || {}, { uiTheme: id });
    document.documentElement.dataset.theme = id;
    return id;
  }

  function applyDensity() {
    applyTheme();
    var configured = boot.settings && boot.settings.uiDensity || "auto";
    var density = configured;
    if (!["comfortable", "normal", "compact"].includes(density)) {
      var w = window.innerWidth || document.documentElement.clientWidth || 0;
      var height = window.innerHeight || document.documentElement.clientHeight || 0;
      density = height <= 1100 || w <= 1700 ? "compact" : (w >= 2800 && height >= 1600 ? "comfortable" : "normal");
    }
    ["density-comfortable", "density-normal", "density-compact"].forEach(function(c){ document.documentElement.classList.remove(c); });
    document.documentElement.classList.add("density-" + density);
    document.documentElement.dataset.uiDensity = density;
    var size = Number(boot.settings && boot.settings.chatFontSize) || 16;
    var family = boot.settings && boot.settings.chatFontFamily === "serif"
      ? 'Georgia, "Times New Roman", "Noto Serif SC", serif'
      : 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    document.documentElement.style.setProperty("--chat-font-size", Math.max(14, Math.min(22, size)) + "px");
    document.documentElement.style.setProperty("--chat-font-family", family);
  }

  function setBusy(value) {
    ui.busy = !!value;
    var nodes = app ? app.querySelectorAll("button, input, textarea, select") : [];
    nodes.forEach(function(el){ if (!el.dataset || el.dataset.keepEnabled !== "1") el.disabled = ui.busy; });
  }
  function showError(error) { ui.error = error ? String(error.message || error) : ""; render(); }

  async function pageAction(action, data) {
    var fd = data instanceof FormData ? data : new FormData();
    if (!(data instanceof FormData) && data) {
      Object.keys(data).forEach(function(key){ if (data[key] != null) fd.set(key, data[key]); });
    }
    fd.set("action", action);
    fd.set("ajax", "1");

    // Hana webview 拦截 multipart/form-data 的 fetch，改用 urlencoded
    var hasFile = false;
    for (var pair of fd.entries()) {
      if (typeof pair[1] !== "string") { hasFile = true; break; }
    }
    var body;
    var headers = {};
    if (hasFile) {
      body = fd;
    } else {
      var params = new URLSearchParams();
      for (var pair of fd.entries()) {
        params.append(pair[0], pair[1]);
      }
      body = params.toString();
      headers["Content-Type"] = "application/x-www-form-urlencoded";
    }

    var res = await fetch(routeUrl(postPath()), { method: "POST", headers: headers, body: body });
    var json;
    try { json = await res.json(); } catch (_) { json = { ok: false, error: "响应不是 JSON。" }; }
    if (!json.ok) throw new Error(json.error || ("HTTP " + res.status));
    return json.data || {};
  }
  async function reload() {
    var stickyTheme = resolvedUiTheme();
    var data = await pageAction("v2-state", {});
    boot = data;
    setBootTheme(ui.pendingTheme || readStoredUiTheme() || stickyTheme || (boot.settings && boot.settings.uiTheme), { remember: false });
    applyDensity();
    render();
    return boot;
  }
  function mergeActionState(data) {
    var stickyTheme = resolvedUiTheme();
    if (data && data.state) boot = data.state;
    else if (data && data.app) boot = data;
    setBootTheme(ui.pendingTheme || readStoredUiTheme() || stickyTheme || (boot.settings && boot.settings.uiTheme), { remember: false });
    applyDensity();
  }
  function confirmAction(title, message, callback) {
    ui._confirm = callback;
    ui.modal = { type: "confirm", title: title, message: message };
    render();
  }

  function renderContent(text) {
    return h(text || "")
      .replace(/\u200BRI\u200B/g, '<span class="dialogue-highlight">')
      .replace(/\u200B\/RI\u200B/g, '</span>')
      .replace(/\n/g, "<br>");
  }
  function decodeRegexReplacementEscapes(value) {
    return String(value || "")
      .replace(/\\r\\n/g, "\n")
      .replace(/\\n\\r/g, "\n")
      .replace(/\\r/g, "\n")
      .replace(/\\n/g, "\n")
      .replace(/\\t/g, "\t");
  }
  function applyRegexPreviewText(text, search, replace) {
    var pattern = String(search || "");
    if (!pattern.trim()) return String(text || "");
    return String(text || "").replace(new RegExp(pattern, "gm"), decodeRegexReplacementEscapes(replace));
  }
  function bindRegexRulePreview(form) {
    if (!form) return;
    var search = form.querySelector('[name="regexSearch"]');
    var replace = form.querySelector('[name="regexReplace"]');
    var testText = form.querySelector('[name="testText"]');
    var preview = form.querySelector('[data-regex-preview]');
    if (!search || !replace || !testText || !preview) return;
    var update = function(){
      try {
        preview.value = applyRegexPreviewText(testText.value, search.value, replace.value);
        preview.classList.remove("error");
      } catch (error) {
        preview.value = "正则错误：" + (error && error.message || String(error));
        preview.classList.add("error");
      }
    };
    [search, replace, testText].forEach(function(el){ el.addEventListener("input", update); });
    update();
  }
  function messageText(message) { return String((message && (message.displayContent != null ? message.displayContent : message.content)) || ""); }
  function messageVersions(message) {
    var list = message.allVersions || [];
    if (!list.length) list = [].concat(message.versions || []);
    if (!list.length && message.content != null) list = [message.content];
    return list;
  }
  function isActDividerMessage(message) {
    return !!message && (message.kind === "act-divider" || message.messageKind === "act-divider");
  }
  function isNarrationMessage(message) {
    return !!message && (isActDividerMessage(message) || message.kind === "narration" || message.messageKind === "narration" || message.speakerId === "__narration");
  }
  function chatPreview(chat) {
    var messages = (chat && chat.messages) || [];
    var last = messages.length ? messages[messages.length - 1] : null;
    return last && last.content ? String(last.content).replace(/\s+/g, " ").slice(0, 80) : "开场记录";
  }
  function roomChatSessions(room) {
    return Array.isArray(room && room.chatSessions) ? room.chatSessions : [];
  }
  function roomChatTitle(session, fallback) {
    return (session && (session.title || session.name)) || fallback || "房间聊天";
  }
  function roomChatPreview(session) {
    if (session && session.lastMessagePreview) return String(session.lastMessagePreview);
    return chatPreview(session || {});
  }
  function shortDate(value) {
    if (!value) return "";
    try { return new Date(value).toLocaleString("zh-CN", { hour12: false }); } catch (_) { return String(value); }
  }
  function currentContextMemory() {
    if (currentMode() === "room") return (boot.activeRoom && boot.activeRoom.contextMemory) || {};
    return (boot.activeChat && boot.activeChat.contextMemory) || {};
  }
  function currentContextMessages() {
    var source = currentMode() === "room" ? boot.activeRoom : boot.activeChat;
    return Array.isArray(source && source.messages) ? source.messages : [];
  }
  function contextRecentMessageLimit() {
    var raw = Number((boot.settings || {}).recentMessageLimit);
    if (!Number.isFinite(raw) || raw <= 0) return 20;
    return Math.max(4, Math.min(80, Math.floor(raw)));
  }
  function isSummaryCandidateMessage(message) {
    return !!message && !!message.content && !message.error && (message.role === "user" || message.role === "assistant");
  }
  function contextSummaryStatus() {
    var messages = currentContextMessages();
    var memory = currentContextMemory();
    var recentLimit = contextRecentMessageLimit();
    var totalMessages = messages.length;
    var splitIndex = Math.max(0, totalMessages - recentLimit);
    var summarizedMessageCount = Math.max(0, Math.min(Math.floor(Number(memory.summarizedMessageCount) || 0), splitIndex));
    var candidateMessages = messages.slice(summarizedMessageCount, splitIndex).filter(isSummaryCandidateMessage);
    return {
      totalMessages: totalMessages,
      recentMessageLimit: recentLimit,
      summarizedMessageCount: summarizedMessageCount,
      splitIndex: splitIndex,
      unsummarizedOldCount: Math.max(0, splitIndex - summarizedMessageCount),
      updateMessageCount: candidateMessages.length,
      canSummarize: candidateMessages.length > 0
    };
  }
  function summaryEntryLabel() {
    var status = contextSummaryStatus();
    return "📖 故事概要 / 长效记忆" + (status.canSummarize ? " · 可更新" : "");
  }
  function contextSummaryStatusMarkup(status) {
    status = status || contextSummaryStatus();
    var headline = status.canSummarize
      ? "有 " + status.updateMessageCount + " 条旧消息可更新进故事概要"
      : "暂无可更新的旧消息";
    return '<div class="context-summary-meter' + (status.canSummarize ? ' can-update' : '') + '" data-context-summary-meter>' +
      '<strong>' + h(headline) + '</strong>' +
      '<span>已纳入概要 ' + h(status.summarizedMessageCount) + ' 条 · 当前消息 ' + h(status.totalMessages) + ' 条 · 最近窗口保留 ' + h(status.recentMessageLimit) + ' 条</span>' +
      '</div>';
  }
  function contextActStatus() {
    var messages = currentContextMessages();
    var memory = currentContextMemory();
    var totalMessages = messages.length;
    var summarizedMessageCount = Math.max(0, Math.min(Math.floor(Number(memory.summarizedMessageCount) || 0), totalMessages));
    var candidateMessages = messages.slice(summarizedMessageCount).filter(isSummaryCandidateMessage);
    return {
      totalMessages: totalMessages,
      summarizedMessageCount: summarizedMessageCount,
      pendingMessageCount: Math.max(0, totalMessages - summarizedMessageCount),
      candidateMessageCount: candidateMessages.length,
      canSummarize: candidateMessages.length > 0
    };
  }
  function contextActStatusMarkup(status) {
    status = status || contextActStatus();
    var headline = status.canSummarize
      ? "将把 " + status.candidateMessageCount + " 条未纳入概要的消息合并进故事概要"
      : "当前没有可合并的新消息，会只插入篇章分割线";
    return '<div class="context-act-meter' + (status.canSummarize ? ' can-update' : '') + '">' +
      '<strong>' + h(headline) + '</strong>' +
      '<span>已纳入概要 ' + h(status.summarizedMessageCount) + ' 条 · 当前消息 ' + h(status.totalMessages) + ' 条 · 本次候选 ' + h(status.candidateMessageCount) + ' 条</span>' +
      '</div>';
  }
  function currentContextCharacter() {
    if (currentMode() === "room") {
      var speaker = roomCurrentSpeaker && roomCurrentSpeaker();
      if (speaker && speaker.id) return speaker;
      return (boot.roomMembers || [])[0] || null;
    }
    return boot.activeCharacter || null;
  }
  function currentStorySummary() {
    var cm = currentContextMemory();
    var s = boot.settings || {};
    return cm.storySummary || s.storySummary || "";
  }
  function currentCharacterMemory() {
    var cm = currentContextMemory();
    var s = boot.settings || {};
    var ch = currentContextCharacter();
    var id = ch && ch.id || "";
    var map = cm.characterMemories || {};
    var legacyMap = s.characterMemories || {};
    return id ? (map[id] || legacyMap[id] || "") : "";
  }
  function worldBookBooks() {
    return Array.isArray(boot.worldBookBooks) ? boot.worldBookBooks : (Array.isArray(boot.books) ? boot.books : []);
  }
  function currentWorldBookEntries() {
    return Array.isArray(boot.worldBookEntries) ? boot.worldBookEntries : (Array.isArray(boot.entries) ? boot.entries : []);
  }
  function loadedWorldBookIds() {
    return Array.isArray(boot.loadedWorldBookIds) ? boot.loadedWorldBookIds : [];
  }
  function loadedWorldBookEntries() {
    var ids = new Set(loadedWorldBookIds().map(String));
    return currentWorldBookEntries().filter(function(entry){ return ids.has(String(entry.bookId || "")); });
  }
  function worldBookActivationPreview() {
    return boot.worldBookActivationPreview || {};
  }
  function activeWorldBookEntries() {
    var preview = worldBookActivationPreview();
    if (Array.isArray(boot.activeWorldBookEntries)) return boot.activeWorldBookEntries;
    return Array.isArray(preview.activeEntries) ? preview.activeEntries : [];
  }
  function worldBookById(id) {
    return byId(worldBookBooks(), id);
  }
  function worldBookEntryById(id) {
    return byId(currentWorldBookEntries(), id);
  }
  function worldBookEntriesForBook(bookId) {
    return currentWorldBookEntries().filter(function(entry){ return String(entry.bookId || "") === String(bookId || ""); });
  }
  function selectedWorldBookId() {
    var modal = ui.modal || {};
    var books = worldBookBooks();
    if (modal.selectedBookId && worldBookById(modal.selectedBookId)) return modal.selectedBookId;
    var loaded = loadedWorldBookIds().find(function(id){ return worldBookById(id); });
    if (loaded) return loaded;
    return books[0] && books[0].id || "";
  }
  function isWorldBookLoaded(bookId) {
    return loadedWorldBookIds().map(String).indexOf(String(bookId || "")) !== -1;
  }
  function worldBookUsageStats() {
    return boot.worldBookUsageStats || {};
  }
  function worldBookUsage(bookId) {
    var stat = worldBookUsageStats()[bookId] || {};
    return {
      single: Math.max(0, Number(stat.single) || 0),
      room: Math.max(0, Number(stat.room) || 0),
      total: Math.max(0, Number(stat.total) || 0)
    };
  }
  function worldBookUsageBadges(book, options) {
    options = options || {};
    var entryCount = worldBookEntriesForBook(book && book.id).length;
    var loaded = isWorldBookLoaded(book && book.id);
    var stat = worldBookUsage(book && book.id);
    var badges = [];
    if (loaded) badges.push('<span class="world-book-badge loaded">当前已加载</span>');
    else if (options.showCurrent !== false) badges.push('<span class="world-book-badge muted">当前未加载</span>');
    if (stat.single) badges.push('<span class="world-book-badge">单聊×' + h(stat.single) + '</span>');
    if (stat.room) badges.push('<span class="world-book-badge">房间×' + h(stat.room) + '</span>');
    if (!stat.total) badges.push('<span class="world-book-badge muted">未被使用</span>');
    badges.push('<span class="world-book-badge ' + ((book && book.enabled === false) ? 'off' : 'on') + '">' + ((book && book.enabled === false) ? '停用' : '启用') + '</span>');
    badges.push('<span class="world-book-badge">' + h(entryCount) + ' 条</span>');
    return '<div class="world-book-badges">' + badges.join('') + '</div>';
  }
  function worldBookHeaderLabel() {
    var books = loadedWorldBookIds().map(worldBookById).filter(Boolean);
    if (!books.length) return '加载世界书';
    var first = books[0].name || '未命名世界书';
    return books.length > 1 ? first + ' +' + (books.length - 1) : first;
  }
  function renderWorldBookHeaderControl() {
    var books = worldBookBooks();
    if (!books.length && !loadedWorldBookIds().length) {
      return '<button type="button" class="header-world-book-btn" data-open-world-book-library>世界书库</button>';
    }
    var loadedIds = new Set(loadedWorldBookIds().map(String));
    var loadedBooks = loadedWorldBookIds().map(worldBookById).filter(Boolean);
    var availableBooks = books.filter(function(book){ return !loadedIds.has(String(book.id)); });
    var loadedMarkup = loadedBooks.length ? loadedBooks.map(function(book){
      return '<div class="header-world-book-row loaded"><span>✓ ' + h(book.name || '未命名世界书') + '</span><button type="button" class="small-btn" data-toggle-loaded-world-book="' + attr(book.id) + '">卸载</button></div>';
    }).join('') : '<div class="header-world-book-empty">当前未加载世界书。</div>';
    var availableMarkup = availableBooks.length ? availableBooks.map(function(book){
      return '<div class="header-world-book-row"><span>' + h(book.name || '未命名世界书') + '</span><button type="button" class="small-btn" data-toggle-loaded-world-book="' + attr(book.id) + '">加载</button></div>';
    }).join('') : '<div class="header-world-book-empty">没有更多可加载世界书。</div>';
    var menu = ui.worldBookMenuOpen ? '<div class="header-world-book-menu" data-world-book-header-menu>' +
      '<div class="header-world-book-section"><strong>当前加载 ' + h(loadedBooks.length) + ' 本</strong>' + loadedMarkup + '</div>' +
      '<div class="header-world-book-section"><strong>可加载世界书</strong>' + availableMarkup + '</div>' +
      '<button type="button" class="button block header-world-book-library" data-open-world-book-library>打开世界书库</button>' +
      '</div>' : '';
    return '<div class="header-world-book-wrap"><button type="button" class="header-world-book-btn' + (loadedBooks.length ? ' has-loaded' : '') + '" data-toggle-world-book-menu title="当前会话加载世界书">' + h(worldBookHeaderLabel()) + ' ▾</button>' + menu + '</div>';
  }
  function worldBookKeywordsText(entry) {
    return (entry && Array.isArray(entry.keywords) ? entry.keywords : []).join("，");
  }
  function worldBookPreview(entry) {
    var text = String(entry && entry.content || "").replace(/\s+/g, " ").trim();
    return text ? text.slice(0, 92) + (text.length > 92 ? "…" : "") : "暂无内容";
  }
  function renderLoadedWorldBooks() {
    var ids = loadedWorldBookIds();
    var books = ids.map(worldBookById).filter(Boolean);
    if (!books.length) return '<div class="empty slim">当前' + (currentMode() === "room" ? "房间" : "聊天") + '还没有加载世界书。选择一本设定包后点击“加载”。</div>';
    return '<div class="world-book-loaded-list">' + books.map(function(book){
      return '<span class="world-book-loaded-pill">' + h(book.name || '未命名世界书') + '<button type="button" title="卸载" data-toggle-loaded-world-book="' + attr(book.id) + '">×</button></span>';
    }).join("") + '</div>';
  }
  function worldBookEntryBookName(entry) {
    var book = worldBookById(entry && entry.bookId);
    return book && book.name || "未知世界书";
  }
  function worldBookSourceLabel(match) {
    return match && (match.sourceLabel || match.label || match.sourceType || match.type) || "上下文";
  }
  function renderWorldBookActivationPreview() {
    var preview = worldBookActivationPreview();
    var active = activeWorldBookEntries();
    var sourceLabels = (preview.matchSources || []).map(function(source){ return source.label; }).filter(Boolean);
    var status = '<div class="context-summary-meter world-book-activation-meter"><strong>本轮预览激活 ' + h(preview.activeEntryCount == null ? active.length : preview.activeEntryCount) + ' / ' + h(preview.candidateEntryCount == null ? loadedWorldBookEntries().length : preview.candidateEntryCount) + ' 条设定</strong><span>来源：' + h(sourceLabels.length ? sourceLabels.join('、') : '暂无可匹配上下文') + ' · 生成时会注入 prompt</span></div>';
    if (!loadedWorldBookIds().length) return status + '<div class="empty slim">当前没有加载世界书，因此不会激活任何条目。</div>';
    if (!active.length) return status + '<div class="empty slim">已加载世界书中没有常驻条目，也没有关键词命中最近消息 / 故事概要 / 当前角色或房间。</div>';
    return status + '<div class="world-book-active-list">' + active.map(function(entry){
      var keywords = (entry.matchedKeywords || []).length ? '<div class="world-book-tags">' + entry.matchedKeywords.map(function(k){ return '<span>' + h(k) + '</span>'; }).join("") + '</div>' : '';
      var sources = (entry.matchedSources || []).map(worldBookSourceLabel).filter(Boolean);
      sources = Array.from(new Set(sources));
      return '<article class="world-book-active-card"><div class="world-book-card-head"><strong>' + h(entry.title || '未命名设定') + '</strong><span>' + h(entry.activationReason || '已激活') + ' · P' + h(entry.priority == null ? 100 : entry.priority) + '</span></div>' +
        '<p>' + h(worldBookEntryBookName(entry)) + ' · ' + h(sources.length ? sources.join('、') : '常驻条目') + '</p>' + keywords + '</article>';
    }).join("") + '</div>';
  }
  function renderWorldBookBookList() {
    var books = worldBookBooks();
    var selectedId = selectedWorldBookId();
    if (!books.length) return '<div class="empty slim">暂无世界书。先创建一本世界书，再在当前聊天或房间中加载使用。</div>';
    return '<div class="world-book-library-list">' + books.map(function(book){
      var selected = String(book.id) === String(selectedId);
      var loaded = isWorldBookLoaded(book.id);
      var disabled = book.enabled === false;
      var confirmDelete = ui.deleteWorldBookConfirmId === book.id;
      var desc = book.description || '可作为当前聊天/房间的即插即用设定包。';
      return '<article class="world-book-library-row' + (selected ? ' active' : '') + (disabled ? ' disabled' : '') + '">' +
        '<button type="button" class="world-book-library-main" data-select-world-book="' + attr(book.id) + '"><strong>' + h(book.name || '未命名世界书') + '</strong><small>' + h(desc) + '</small>' + worldBookUsageBadges(book) + '</button>' +
        '<div class="world-book-library-actions"><button type="button" class="small-btn" data-toggle-loaded-world-book="' + attr(book.id) + '">' + (loaded ? '卸载' : '加载') + '</button><button type="button" class="small-btn" data-edit-world-book-book="' + attr(book.id) + '">编辑</button><button type="button" class="small-btn" data-export-world-book-book="' + attr(book.id) + '">导出</button><button type="button" class="small-btn danger' + (confirmDelete ? ' confirm-delete' : '') + '" data-delete-world-book-book="' + attr(book.id) + '">' + (confirmDelete ? '确认删除' : '删除') + '</button></div>' +
        '</article>';
    }).join("") + '</div>';
  }

  function renderWorldBookBookForm(book) {
    book = book || {};
    var editing = !!book.id;
    return '<form class="modal-form world-book-book-form" data-world-book-book-form>' +
      (editing ? '<input type="hidden" name="bookId" value="' + attr(book.id) + '">' : '') +
      '<div class="two-col"><label>世界书名称<input name="name" maxlength="80" placeholder="例如：黑猫酒馆世界书、琉璃川·黑猫酒馆篇" value="' + attr(book.name || '') + '"></label><label>状态<select name="enabled"><option value="1"' + (book.enabled !== false ? ' selected' : '') + '>启用</option><option value="0"' + (book.enabled === false ? ' selected' : '') + '>停用</option></select></label></div>' +
      '<label>说明<input name="description" maxlength="160" placeholder="这本世界书适合加载到哪些聊天/房间" value="' + attr(book.description || '') + '"></label>' +
      '<div class="button-row"><button class="button primary">' + (editing ? '保存世界书' : '新增世界书') + '</button>' + (editing ? '<button type="button" class="button" data-cancel-world-book-book-edit>取消编辑</button>' : '') + '</div></form>';
  }
  function renderWorldBookList(bookId) {
    var entries = worldBookEntriesForBook(bookId);
    if (!bookId) return '<div class="empty slim">请先创建或选择一本世界书。</div>';
    if (!entries.length) return '<div class="empty slim">这本世界书暂无条目。可以新增常驻设定或关键词触发设定。</div>';
    return '<div class="world-book-entry-table">' + entries.map(function(entry){
      var disabled = entry.enabled === false;
      var confirmDelete = ui.deleteWorldBookConfirmId === entry.id;
      var modeLabel = entry.activationMode === 'always' ? '常驻' : '关键词';
      var isActive = activeWorldBookEntries().some(function(activeEntry){ return String(activeEntry.id) === String(entry.id); });
      var keywords = (entry.keywords || []).join('，') || '—';
      return '<article class="world-book-entry-row' + (disabled ? ' disabled' : '') + (isActive ? ' active-preview' : '') + '">' +
        '<button type="button" class="world-book-entry-main" data-edit-world-book-entry="' + attr(entry.id) + '"><span class="world-book-entry-dot">' + (disabled ? '○' : '●') + '</span><strong>' + h(entry.title || '未命名设定') + '</strong><span>' + h(modeLabel) + '</span><span>P' + h(entry.priority == null ? 100 : entry.priority) + '</span><small>' + h(keywords) + '</small></button>' +
        '<div class="world-book-entry-actions"><button type="button" class="small-btn" data-toggle-world-book-entry="' + attr(entry.id) + '">' + (disabled ? '启用' : '停用') + '</button><button type="button" class="small-btn" data-edit-world-book-entry="' + attr(entry.id) + '">编辑</button><button type="button" class="small-btn danger' + (confirmDelete ? ' confirm-delete' : '') + '" data-delete-world-book-entry="' + attr(entry.id) + '">' + (confirmDelete ? '确认' : '删除') + '</button></div>' +
        '</article>';
    }).join("") + '</div>';
  }

  function renderWorldBookForm(entry, bookId) {
    entry = entry || {};
    bookId = entry.bookId || bookId || selectedWorldBookId();
    var editing = !!entry.id;
    return '<form class="modal-form world-book-form" data-world-book-form>' +
      (editing ? '<input type="hidden" name="id" value="' + attr(entry.id) + '">' : '') +
      '<input type="hidden" name="bookId" value="' + attr(bookId) + '">' +
      '<label>条目标题<input name="title" maxlength="80" placeholder="例如：地下室规则、她来到酒馆的原因" value="' + attr(entry.title || '') + '"></label>' +
      '<div class="two-col"><label>触发方式<select name="activationMode"><option value="keyword"' + (entry.activationMode !== 'always' ? ' selected' : '') + '>关键词触发</option><option value="always"' + (entry.activationMode === 'always' ? ' selected' : '') + '>常驻加载</option></select></label><label>状态<select name="enabled"><option value="1"' + (entry.enabled !== false ? ' selected' : '') + '>启用</option><option value="0"' + (entry.enabled === false ? ' selected' : '') + '>停用</option></select></label></div>' +
      '<div class="two-col"><label>关键词<input name="keywords" placeholder="逗号或换行分隔；常驻条目可留空" value="' + attr(worldBookKeywordsText(entry)) + '"></label><label>优先级<input name="priority" type="number" value="' + attr(entry.priority == null ? 100 : entry.priority) + '"></label></div>' +
      '<label>设定内容<textarea name="content" placeholder="稳定背景信息，例如地点设定、组织规则、人物关系、DLC 剧情、道具秘密等。">' + h(entry.content || '') + '</textarea></label>' +
      '<p class="field-note">常驻条目只要本书被当前聊天/房间加载就会激活；关键词条目只在已加载世界书内匹配最近消息、故事概要、当前角色/房间等上下文。激活条目会在生成时注入 prompt。</p>' +
      '<div class="button-row"><button class="button primary"' + (!bookId ? ' disabled' : '') + '>' + (editing ? '保存条目' : '新增条目') + '</button>' + (editing ? '<button type="button" class="button" data-cancel-world-book-edit>取消编辑</button>' : '') + '</div></form>';
  }

  function renderWorldBookAssistForm(selectedBookId) {
    var books = worldBookBooks();
    var modal = ui.modal || {};
    var sourceText = modal.assistSourceText || "";
    var options = '<option value="">新建世界书 / DLC 包</option>' + books.map(function(book){
      return '<option value="' + attr(book.id) + '"' + (String(book.id) === String(selectedBookId || '') ? ' selected' : '') + '>' + h(book.name || '未命名世界书') + '</option>';
    }).join("");
    return '<form class="modal-form world-book-assist-form" data-world-book-assist-form>' +
      '<div class="two-col"><label>保存目标<select name="bookId">' + options + '</select></label><label>新书名称<input name="bookName" maxlength="80" placeholder="新建时可填，例如：黑猫酒馆世界书"></label></div>' +
      '<label>新书说明<input name="description" maxlength="160" placeholder="新建时可填；追加到已有世界书可留空"></label>' +
      '<label>待拆分设定<textarea name="sourceText" placeholder="粘贴世界观、地点规则、组织设定、角色 DLC 剧情、过往经历、秘密伏笔等。AI 只会先生成草稿，不会直接写入世界书。">' + h(sourceText) + '</textarea></label>' +
      '<div class="two-col"><label>最多条目<input name="maxEntries" type="number" min="1" max="24" value="12"></label><label>保存位置<input value="只保存到世界书库" readonly></label></div>' +
      '<p class="field-note">AI 会把素材拆成一本世界书和若干条目；保存后只进入世界书库，需要使用时再从当前聊天/房间 Header 手动加载。</p>' +
      '<div class="button-row"><button class="button primary">AI 拆分预览</button></div>' +
      '</form>';
  }

  function renderWorldBookAssistDraft(draft) {
    if (!draft || !draft.book) return '<div class="empty slim">还没有 AI 草稿。粘贴设定后点击“AI 拆分预览”，确认无误后再保存。</div>';
    var entries = Array.isArray(draft.entries) ? draft.entries : [];
    var cards = entries.map(function(entry){
      var keywords = (entry.keywords || []).length ? '<div class="world-book-tags">' + (entry.keywords || []).map(function(k){ return '<span>' + h(k) + '</span>'; }).join("") + '</div>' : '';
      var modeLabel = entry.activationMode === 'always' ? '常驻' : '关键词';
      return '<article class="world-book-draft-card"><div class="world-book-card-head"><strong>' + h(entry.title || '未命名条目') + '</strong><span>' + h(modeLabel) + ' · P' + h(entry.priority == null ? 100 : entry.priority) + '</span></div><p>' + h(worldBookPreview(entry)) + '</p>' + keywords + '</article>';
    }).join("") || '<div class="empty slim">草稿没有可保存条目。</div>';
    return '<div class="world-book-draft-preview"><div class="context-summary-meter"><strong>' + h(draft.book.name || 'AI 世界书草稿') + '</strong><span>' + h(draft.book.description || 'AI 生成草稿，保存前可以人工检查。') + ' · ' + h(entries.length) + ' 条</span></div><div class="world-book-draft-list">' + cards + '</div><div class="button-row"><button type="button" class="button primary" data-save-world-book-draft>保存到世界书库</button><button type="button" class="button" data-clear-world-book-draft>清空草稿</button></div></div>';
  }



  function buildWorldBookExportPayload(bookId) {
    var books = worldBookBooks();
    var entries = currentWorldBookEntries();
    if (bookId) {
      books = books.filter(function(book){ return String(book.id) === String(bookId); });
      var ids = new Set(books.map(function(book){ return String(book.id); }));
      entries = entries.filter(function(entry){ return ids.has(String(entry.bookId || "")); });
    }
    return {
      kind: "HanaWorldBookExport",
      version: 1,
      exportedAt: new Date().toISOString(),
      books: books,
      entries: entries
    };
  }

  function renderWorldBookImportExportTools(selectedBookId) {
    return '<div class="world-book-io-tools compact">' +
      '<div class="button-row compact world-book-io-actions"><button type="button" class="button" data-export-world-book-all>导出全库</button><button type="button" class="button" data-import-world-book>导入 json/txt</button><button type="button" class="button" data-open-world-book-assist>AI 拆分</button></div>' +
      '<input type="file" accept=".json,.txt,application/json,text/plain" data-world-book-import-input hidden>' +
      (ui.worldBookExportStatus ? '<div class="world-book-export-status muted">' + h(ui.worldBookExportStatus) + '</div>' : '') +
      '<div class="world-book-inline-load muted">导入后只保存到世界书库，需要使用时再从当前聊天/房间 Header 手动加载。</div>' +
      '<p class="field-note">导入只会创建世界书和条目，不会写入角色卡。</p>' +
      '</div>';
  }

  function speakerToneClass(message, speaker) {
    var source = String((message && message.speakerId) || (speaker && speaker.id) || (message && message.speakerName) || (speaker && speaker.name) || "");
    var hash = 0;
    for (var i = 0; i < source.length; i += 1) hash = ((hash << 5) - hash + source.charCodeAt(i)) | 0;
    return "speaker-tone-" + (Math.abs(hash) % 6);
  }

  function currentMessageTarget() {
    if (currentMode() === "room") {
      return { type: "room", roomId: (boot.activeRoom && boot.activeRoom.id) || "" };
    }
    return { type: "single", chatId: (boot.activeChat && boot.activeChat.id) || "" };
  }
  function renderMessage(message, target) {
    var isNarration = isNarrationMessage(message);
    var isUser = !isNarration && (message.role === "user" || message.speakerId === "__user");
    var isEditing = ui.editingMessageId === message.id;
    target = target || {};
    var mode = target.type === "room" ? "room" : "single";
    var chatId = target.type === "single" ? (target.chatId || "") : "";
    var roomId = target.type === "room" ? (target.roomId || "") : "";
    var members = boot.roomMembers || [];
    var speaker = isUser ? null : (mode === "room" ? (byId(members, message.speakerId) || { name: message.speakerName || "未知角色" }) : (byId(members, message.speakerId) || boot.activeCharacter || {}));
    var name = isUser ? ((boot.settings && boot.settings.userName) || message.speakerName || "你") : (message.speakerName || speaker.name || "角色");
    var pending = String(message.id || "").indexOf("pending-") === 0 || message.status === "pending" || message.status === "streaming";
    var hasText = messageText(message).trim().length > 0;
    var versions = messageVersions(message);
    var currentVersion = message.currentVersion == null ? Math.max(0, versions.length - 1) : Number(message.currentVersion);
    var totalVersions = versions.length;
    var hasVersions = !pending && !isEditing && !isUser && totalVersions > 1;
    var footerLeft = hasVersions ? '<div class="version-tabs">' +
      '<button class="version-nav-btn" data-switch-version="' + attr(message.id) + '" data-version-idx="' + attr(currentVersion > 0 ? currentVersion - 1 : -1) + '"' + (currentVersion > 0 ? '' : ' disabled') + '>&lt;</button>' +
      '<span class="version-indicator">' + h(currentVersion + 1) + '/' + h(totalVersions) + '</span>' +
      '<button class="version-nav-btn" data-switch-version="' + attr(message.id) + '" data-version-idx="' + attr(currentVersion < totalVersions - 1 ? currentVersion + 1 : -1) + '"' + (currentVersion < totalVersions - 1 ? '' : ' disabled') + '>&gt;</button>' +
      '</div>' : '';
    var footerRight = "";
    if (!pending && !isEditing) {
      if (!isUser && !isNarration) {
        if (mode === "room") footerRight += '<button type="button" class="msg-action-btn" data-room-regenerate="' + attr(message.id) + '" title="重新生成"' + (roomGenerationLock() ? ' disabled' : '') + '>↻</button>';
        else footerRight += '<button type="button" class="msg-action-btn" data-regenerate-msg="' + attr(message.id) + '" title="重新生成">↻</button>';
      }
      footerRight += '<button type="button" class="msg-action-btn" data-edit-msg="' + attr(message.id) + '" title="编辑">✎</button>';
      footerRight += '<button type="button" class="msg-action-btn msg-action-btn-del" data-delete-msg="' + attr(message.id) + '" data-chat-id="' + attr(chatId) + '" data-room-id="' + attr(roomId) + '" title="删除">×</button>';
    }
    var content = pending && !hasText ? '<span class="spinner" aria-label="生成中"></span>' : renderContent(messageText(message));
    var editForm = isEditing ? '<form class="edit-form" data-edit-message-form>' +
      '<input type="hidden" name="messageId" value="' + attr(message.id) + '">' +
      '<input type="hidden" name="chatId" value="' + attr(chatId) + '">' +
      '<input type="hidden" name="roomId" value="' + attr(roomId) + '">' +
      '<textarea name="content">' + h(messageText(message)) + '</textarea>' +
      '<div class="edit-actions"><button class="button primary">保存</button><button type="button" class="button" data-cancel-edit>取消</button></div></form>' : '';
    if (isActDividerMessage(message) && !isEditing) {
      return '<div class="message-row act-divider" data-msg-id="' + attr(message.id || "") + '">' +
        '<div class="act-divider-line"><span>' + content + '</span></div>' +
        '<div class="message-footer"><div class="message-footer-left"></div><div class="message-footer-right">' + footerRight + '</div></div>' +
        '</div>';
    }
    if (isNarration) {
      var narrationClass = "message-row narration" + (isEditing ? " editing" : "");
      return '<div class="' + narrationClass + '" data-msg-id="' + attr(message.id || "") + '">' +
        '<div class="narration-rule"><span>幕语</span></div>' +
        '<div class="narration-body">' + (isEditing ? editForm : '<div class="message-content">' + content + '</div>') + '</div>' +
        '<div class="message-footer"><div class="message-footer-left"></div><div class="message-footer-right">' + footerRight + '</div></div>' +
        '</div>';
    }
    var rowClass = "message-row" + (isUser ? " user" : " assistant") + (pending ? " pending" : "") + (isEditing ? " editing" : "");
    return '<div class="' + rowClass + '" data-msg-id="' + attr(message.id || "") + '" data-speaker-id="' + attr(message.speakerId || "") + '">' +
      (isUser ? '' : avatar(speaker, "", "character")) +
      '<div class="message-wrapper"><article class="message' + (isUser ? ' user' : ' assistant') + (message.error ? ' error' : '') + '">' +
      (!isUser && mode === "room" ? '<div class="message-speaker ' + speakerToneClass(message, speaker) + '">' + h(name) + '</div>' : '') +
      (isEditing ? editForm : '<div class="message-content">' + content + '</div>') + '</article>' +
      '<div class="message-footer"><div class="message-footer-left">' + footerLeft + '</div><div class="message-footer-right">' + footerRight + '</div></div>' +
      '</div>' +
      (isUser ? avatar(boot.settings || {}, "", "user") : '') +
      '</div>';
  }
  function messagesForCurrent() {
    var mode = currentMode();
    var base = mode === "room" ? ((boot.activeRoom && boot.activeRoom.messages) || []) : ((boot.activeChat && boot.activeChat.messages) || []);
    var pending = ui.pendingActDivider;
    if (pending && pending.type === mode) {
      var activeId = mode === "room" ? (boot.activeRoom && boot.activeRoom.id) : (boot.activeChat && boot.activeChat.id);
      if (!pending.id || String(pending.id) === String(activeId || "")) return base.concat([pending.message]);
    }
    return base;
  }
  function renderMessages() {
    var target = currentMessageTarget();
    var mode = target.type === "room" ? "room" : "single";
    var messages = messagesForCurrent();
    if (!messages.length) {
      var text = mode === "room"
        ? (boot.activeRoom ? "房间还没有消息。" : "选择一个房间后，这里会显示房间对话。")
        : (boot.activeCharacter ? "这里会显示你和角色的对话。" : "这里会显示你和角色的对话。");
      return '<div class="empty large">' + h(text) + '</div>';
    }
    return messages.map(function(m) { return renderMessage(m, target); }).join("");
  }

  function roomCurrentSpeaker() {
    var room = boot.activeRoom || {};
    return byId(boot.roomMembers || [], room.currentSpeakerId || room.activeSpeakerId || "") || null;
  }
  function roomNextSpeaker() {
    var room = boot.activeRoom || {};
    return byId(boot.roomMembers || [], room.nextSpeakerId || "") || null;
  }
  function avatarStack(members, currentId, sizeClass) {
    members = members || [];
    return members.map(function(m){ return '<span class="avatar-stack-item' + (currentId && m.id === currentId ? ' active' : '') + '">' + avatar(m, sizeClass || "tiny", "character") + '</span>'; }).join("");
  }
  function roomHeaderAvatars(members, current) {
    members = members || [];
    var primary = current || members[0] || null;
    if (!primary) return '<div class="room-hero-avatars empty"></div>';
    var tail = members.filter(function(m){ return m && m.id !== primary.id; });
    return '<div class="room-hero-avatars" title="' + attr(memberNames(members)) + '">' +
      '<span class="room-hero-tail">' + avatarStack(tail, "", "tiny") + '</span>' +
      '<span class="room-hero-primary">' + avatar(primary, "small", "character") + '</span>' +
      '</div>';
  }

  function renderHeader() {
    var mode = currentMode();
    if (mode === "room") {
      var room = boot.activeRoom;
      var members = boot.roomMembers || [];
      var current = roomCurrentSpeaker();
      return '<header class="chat-header room-header">' +
        '<div class="header-left">' + roomHeaderAvatars(members, current) + '</div>' +
        '<div class="header-center"><div class="header-title">' + h(room ? roomTitle(room) : "选择房间") + '</div></div>' +
        '<div class="header-right">' + renderWorldBookHeaderControl() + '</div></header>';
    }
    var ch = boot.activeCharacter;
    return '<header class="chat-header">' +
      '<div class="header-left">' + (ch ? avatar(ch, "small", "character") : '') + '</div>' +
      '<div class="header-center"><div class="header-title">' + h(ch ? ch.name : "选择一个角色") + '</div>' +
      '<div class="header-subtitle">' + h(ch ? ((boot.activeChat && boot.activeChat.title) || "") : "导入或创建角色后开始聊天") + '</div></div>' +
      '<div class="header-right">' + renderWorldBookHeaderControl() + '</div></header>';
  }

  function renderComposerMenu(mode, disabled) {
    var modeButtons = '<div class="composer-menu-segment"><button type="button" class="' + (ui.inputMode !== "narration" ? 'active' : '') + '" data-set-input-mode="character">角色</button><button type="button" class="' + (ui.inputMode === "narration" ? 'active narration' : '') + '" data-set-input-mode="narration">旁白</button></div>';
    var singleActions = mode === "single" ? '<button type="button" data-single-continue' + disabled + '>继续发言</button>' : '';
    var popup = ui.composerMenuOpen ? '<div class="composer-popup">' +
      '<div class="composer-popup-section"><strong>输入模式</strong>' + modeButtons + '<p>' + (ui.inputMode === "narration" ? '旁白会作为居中叙述写入上下文，不显示为气泡。' : '角色模式保持当前主题输入框，按普通发言发送。') + '</p></div>' +
      '<div class="composer-popup-section"><strong>功能模块</strong>' +
        singleActions +
        '<button type="button" data-open-context-memory>' + h(summaryEntryLabel()) + '</button>' +
        '<button type="button" data-open-new-act>时光流转 / 新篇章</button>' +
        '<button type="button" data-open-chat-history>聊天记录</button>' +
        '<button type="button" data-composer-new-chat>' + (mode === "room" ? '新建房间聊天' : '新建聊天') + '</button>' +
      '</div></div>' : '';
    return '<div class="composer-tools"><button type="button" class="composer-menu-btn" data-keep-enabled="1" data-toggle-composer-menu title="功能菜单">≡</button>' + popup + '</div>';
  }
  function renderComposer() {
    var mode = currentMode();
    var narration = ui.inputMode === "narration";
    if (mode === "room") {
      var room = boot.activeRoom;
      var generationLock = roomGenerationLock();
      var disabled = (!room || generationLock) ? ' disabled' : '';
      var placeholder = generationLock ? roomGenerationText(generationLock) : (room ? (narration ? "输入旁白 / 场景 / 事件" : "输入消息") : "请选择房间");
      return '<form class="composer room-composer' + (narration ? ' narration-mode' : '') + '" data-room-composer>' +
        renderComposerMenu("room", disabled) +
        '<textarea name="message" data-keep-enabled="1" placeholder="' + h(placeholder) + '"' + disabled + '>' + h(ui.roomDraft || "") + '</textarea>' +
        '<button class="send-btn"' + disabled + ' title="发送"><span class="send-icon">➤</span></button></form>';
    }
    var disabledSingle = !boot.activeCharacter ? ' disabled' : '';
    return '<form class="composer single-composer' + (narration ? ' narration-mode' : '') + '" data-single-composer>' +
      renderComposerMenu("single", disabledSingle) +
      '<textarea name="message" data-keep-enabled="1" placeholder="' + h(boot.activeCharacter ? (narration ? "输入旁白 / 动作 / 时间地点切换" : "输入消息") : "请选择角色") + '"' + disabledSingle + '>' + h(ui.singleDraft || "") + '</textarea>' +
      '<button class="send-btn"' + disabledSingle + ' title="发送"><span class="send-icon">➤</span></button></form>';
  }
  function renderCenter() {
    return '<main class="center-chat ' + (currentMode() === "room" ? "room-chat" : "single-chat") + '">' + renderAmbientBackgroundLayer() + '<div class="chat-foreground">' + renderHeader() + '<section class="messages" id="messages">' + renderMessages() + '</section>' + renderComposer() + '</div></main>';
  }

  function renderBrand() {
    return '<div class="brand-card"><div class="brand-title">Hana Tavern</div><div class="brand-sub">嘘，ta们正在里面等你。</div></div>';
  }
  function sidebarLayoutIcon(extraClass) {
    return '<svg class="sidebar-layout-icon ' + attr(extraClass || '') + '" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">' +
      '<rect x="4.75" y="5" width="14.5" height="14" rx="2.25" fill="none" stroke="currentColor" stroke-width="1.7"></rect>' +
      '<path d="M9.25 5v14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"></path>' +
      '</svg>';
  }
  function renderLeftDockToggle() {
    return '<button type="button" class="nav-dock-toggle' + (ui.leftDockOpen ? ' open' : '') + '" data-toggle-left-dock aria-label="' + (ui.leftDockOpen ? '隐藏左侧栏' : '显示左侧栏') + '" title="' + (ui.leftDockOpen ? '隐藏左侧栏' : '显示左侧栏') + '">' + sidebarLayoutIcon('left-icon') + '</button>';
  }
  function renderNavRail() {
    return '<nav class="nav-rail" aria-label="Hana Tavern 导航">' +
      renderLeftDockToggle() +
      '<button class="nav-btn ' + (ui.tab === 'settings' ? 'active' : '') + '" data-tab="settings"><span class="nav-icon">⚙️</span><span class="nav-label">设置</span></button>' +
      '<button class="nav-btn ' + (ui.tab === 'single' ? 'active' : '') + '" data-tab="single"><span class="nav-icon">💬</span><span class="nav-label">单聊</span></button>' +
      '<button class="nav-btn ' + (ui.tab === 'rooms' ? 'active' : '') + '" data-tab="rooms"><span class="nav-icon">🏠</span><span class="nav-label">房间</span></button>' +
      '<button class="nav-btn" type="button" data-open-modal="world-book" title="世界书"><span class="nav-icon">📖</span><span class="nav-label">世界书</span></button>' +
      '</nav>';
  }

  function renderCharacterList() {
    var chars = boot.characters || [];
    if (!chars.length) return '<div class="empty slim">暂无角色</div>';
    return '<div class="item-list character-list">' + chars.map(function(ch){
      var active = boot.activeCharacter && boot.activeCharacter.id === ch.id && activeSessionMode() !== "room";
      return '<button class="list-item ' + (active ? 'active' : '') + '" data-select-character="' + attr(ch.id) + '">' +
        avatar(ch, "small", "character") + '<span class="list-text"><span class="list-title">' + h(ch.name) + '</span><span class="list-sub">' + h(ch.greeting || ch.prompt || "角色卡") + '</span></span></button>';
    }).join("") + '</div>';
  }
  function renderSingleLeft() {
    return '<div class="dock-content single-dock">' + renderBrand() + renderCharacterList() + '</div>';
  }

  function renderRoomList() {
    var rooms = boot.rooms || [];
    if (!rooms.length) return '<div class="empty slim">暂无房间</div>';
    return '<div class="item-list room-list">' + rooms.map(function(room){
      var active = boot.activeRoom && boot.activeRoom.id === room.id;
      var members = roomMembersForRoom(room);
      var title = roomListTitle(room);
      var fullNames = memberNames(members);
      var sub = [(room.memberIds || []).length + ' 人', modeLabel(room.mode || 'free')].join(' · ');
      var tip = [roomTitle(room), fullNames].filter(Boolean).join(' ｜ ');
      return '<div class="room-list-card' + (active ? ' active' : '') + '">' +
        '<button class="room-list-main" data-select-room="' + attr(room.id) + '" title="' + attr(tip) + '">' +
          '<span class="room-card-avatars"><span class="avatar-stack">' + avatarStack(members, '', 'tiny') + '</span></span>' +
          '<span class="room-card-body"><span class="room-name">' + h(title) + '</span><span class="room-sub">' + h(sub) + '</span></span>' +
        '</button>' +
      '</div>';
    }).join("") + '</div>';
  }
  function renderRoomsLeft() { return '<div class="dock-content room-dock">' + renderBrand() + renderRoomList() + '</div>'; }

  function ruleSummary(rule) {
    return h((rule && (rule.content || rule.search || rule.description || rule.replace)) || "").slice(0, 34);
  }
  function renderToggle(enabled, attrName, id) {
    return '<button class="toggle ' + (enabled !== false ? 'on' : '') + '" data-' + attrName + '="' + attr(id) + '" title="启用/停用"><span></span></button>';
  }
  function renderSettingsGroup(id, title, body) {
    var open = ui.settingsPanel === id;
    return '<section class="settings-group' + (open ? ' open' : '') + '" data-settings-group="' + attr(id) + '">' +
      '<button type="button" class="settings-summary" data-settings-toggle="' + attr(id) + '" aria-expanded="' + (open ? 'true' : 'false') + '"><span>' + h(title) + '</span></button>' +
      '<div class="settings-group-body"><div class="settings-group-inner">' + body + '</div></div></section>';
  }
  function renderDialogueRules() {
    var rules = (boot.settings && boot.settings.dialogueRules) || [];
    var items = rules.length ? rules.map(function(rule){
      return '<div class="rule-card">' + renderToggle(rule.enabled, 'toggle-dialogue-rule', rule.id) + '<button class="rule-main" data-edit-dialogue-rule="' + attr(rule.id) + '"><span class="rule-name">' + h(rule.name) + '</span><span class="rule-desc">' + ruleSummary(rule) + '</span></button><button class="rule-delete" data-delete-dialogue-rule="' + attr(rule.id) + '">×</button></div>';
    }).join("") : '<div class="empty slim">暂无对话规则</div>';
    return renderSettingsGroup("dialogue", "对话规则", '<div class="rules-list">' + items + '</div><button type="button" class="button block" data-open-dialogue-rule="new">＋ 自定义规则</button><button type="button" class="button block" data-open-dialogue-import>📥 导入规则</button><input type="file" hidden accept=".json,.txt,.md,application/json,text/plain,text/markdown" data-dialogue-import-input>');
  }
  function renderRegexRules() {
    var rules = (boot.settings && boot.settings.regexRules) || [];
    var items = rules.length ? rules.map(function(rule){
      return '<div class="rule-card">' + renderToggle(rule.enabled, 'toggle-regex-rule', rule.id) + '<button class="rule-main" data-edit-regex-rule="' + attr(rule.id) + '"><span class="rule-name">' + h(rule.name) + '</span><span class="rule-desc">' + ruleSummary(rule) + '</span></button><button class="rule-delete" data-delete-regex-rule="' + attr(rule.id) + '">×</button></div>';
    }).join("") : '<div class="empty slim">暂无正则规则</div>';
    return renderSettingsGroup("regex", "正则处理", '<div class="rules-list">' + items + '</div><button type="button" class="button block" data-open-regex-rule="new">＋ 自定义正则</button><button type="button" class="button block" data-open-regex-import>📥 导入正则</button><input type="file" hidden accept=".json,.txt,.md,application/json,text/plain,text/markdown" data-regex-import-input>');
  }
  function renderStreamSwitch(settings) {
    var on = !settings || settings.streamEnabled !== false;
    return '<div class="stream-toggle-row">' +
      '<button type="button" class="stream-lamp' + (on ? ' on' : ' off') + '" data-toggle-stream="' + (on ? '0' : '1') + '" aria-pressed="' + (on ? 'true' : 'false') + '" title="点击' + (on ? '关闭' : '开启') + '流式输出"><span></span></button>' +
      '<span class="stream-state">' + (on ? '开' : '关') + '</span><span class="stream-label">流式输出</span>' +
      '</div>';
  }
  function renderThemeSettings() {
    var current = resolvedUiTheme();
    return '<div class="theme-settings-list">' + UI_THEMES.map(function(theme){
      var active = current === theme.id;
      return '<button type="button" class="theme-option' + (active ? ' active' : '') + '" data-set-ui-theme="' + attr(theme.id) + '" style="--theme-lamp:' + attr(theme.color) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' +
        '<span class="theme-option-name">' + h(theme.name) + '</span><span class="theme-lamp" aria-hidden="true"></span>' +
      '</button>';
    }).join("") + '</div>';
  }
  function renderSettingsLeft() {
    var s = boot.settings || {};
    var presetId = resolvedModelPreset(s);
    var general = '<form class="settings-form" data-save-settings>' +
      '<input type="hidden" name="uiTheme" value="' + attr(resolvedUiTheme()) + '">' +
      '<label>模式预设<select name="modePreset" data-model-preset-select><option value="balanced"' + (presetId === 'balanced' ? ' selected' : '') + '>⚖️ 平衡模式</option><option value="creative"' + (presetId === 'creative' ? ' selected' : '') + '>🎨 创作模式</option><option value="strict"' + (presetId === 'strict' ? ' selected' : '') + '>🧊 严格模式</option><option value="custom"' + (presetId === 'custom' ? ' selected' : '') + '>🛠️ 自定义模式</option></select></label>' +
      '<label>🌡️ 温度<input name="temperature" data-model-preset-value type="number" step="0.01" value="' + attr(modelNumberValue(s.temperature, 0.85)) + '"></label>' +
      '<div class="two-col"><label>🎯 Top P<input name="topP" data-model-preset-value type="number" step="0.01" value="' + attr(modelNumberValue(s.topP, 0.9)) + '"></label><label>🚫 频率惩罚<input name="frequencyPenalty" data-model-preset-value type="number" step="0.01" value="' + attr(modelNumberValue(s.frequencyPenalty, 0.2)) + '"></label></div>' +
      '<div class="two-col"><label>⌁ 单次最大字数<input name="maxTokens" data-model-preset-value type="number" value="' + attr(modelNumberValue(s.maxTokens, 900)) + '"></label><label>🧠 记忆长度<input name="memoryLength" type="number" value="' + attr(modelNumberValue(s.memoryLength, 4096)) + '"></label></div>' +
      '<div class="two-col"><label>🪟 最近消息窗口<input name="recentMessageLimit" type="number" min="4" max="80" value="' + attr(s.recentMessageLimit || 20) + '"></label><label>🪄 自动概要阈值<input name="autoSummaryMessageThreshold" type="number" min="0" max="2000" value="' + attr(s.autoSummaryMessageThreshold == null ? 200 : s.autoSummaryMessageThreshold) + '"></label></div>' +
      '<p class="field-note">自动概要阈值为 0 时关闭；达到阈值后只压缩较早历史，最近消息窗口仍保留原文。</p>' +
      '<div class="two-col"><label>字号<input name="chatFontSize" type="number" value="' + attr(s.chatFontSize || 16) + '"></label><label>字体<select name="chatFontFamily"><option value="sans"' + (s.chatFontFamily !== 'serif' ? ' selected' : '') + '>衬线体</option><option value="serif"' + (s.chatFontFamily === 'serif' ? ' selected' : '') + '>宋体/衬线</option></select></label></div>' +
      renderStreamSwitch(s) +
      '<label>显示密度<select name="uiDensity"><option value="auto"' + (s.uiDensity === 'auto' || !s.uiDensity ? ' selected' : '') + '>自动</option><option value="compact"' + (s.uiDensity === 'compact' ? ' selected' : '') + '>紧凑</option><option value="normal"' + (s.uiDensity === 'normal' ? ' selected' : '') + '>标准</option><option value="comfortable"' + (s.uiDensity === 'comfortable' ? ' selected' : '') + '>舒适</option></select></label>' +
      '<button class="button primary block">保存常规设置</button></form>';
    return '<div class="dock-content settings-dock">' + renderBrand() +
      '<button class="button block model-btn" data-open-modal="model">⚙️ 模型与API设置</button>' +
      renderSettingsGroup("theme", "主题设置", renderThemeSettings()) +
      renderSettingsGroup("general", "常规设置", general) + renderDialogueRules() + renderRegexRules() + '</div>';
  }

  function renderLeftDrawer() {
    var content = ui.tab === "settings" ? renderSettingsLeft() : (ui.tab === "rooms" ? renderRoomsLeft() : renderSingleLeft());
    return '<aside class="left-drawer ' + (ui.tab === "settings" ? "settings-drawer" : "") + '"><div data-dock-content="' + attr(ui.tab) + '">' + content + '</div></aside>';
  }

  function renderUserSummary() {
    var s = boot.settings || {};
    var open = !!ui.userDrawerOpen;
    return '<section class="inspector-section user-summary' + (open ? ' open' : '') + '"><button type="button" class="section-head user-summary-head" data-open-user aria-expanded="' + (open ? 'true' : 'false') + '"><span>👥 用户设定</span></button>' +
      '<button type="button" class="user-line" data-open-user>' + avatar(s, "large", "user") + '<span>' + h(s.userName || "星殇") + '</span></button>' +
      (open ? renderUserEditor(true) : '') + '</section>';
  }
  function renderCharacterCards() {
    var chars = boot.characters || [];
    var accept = '.json,.txt,.md,.png,.jpg,.jpeg,.webp,application/json,text/plain,text/markdown,image/png,image/jpeg,image/webp';
    var menu = ui.charMenu ? '<div class="plus-menu"><button type="button" data-new-character>新建角色</button><button type="button" data-import-character-picker>导入角色卡</button></div>' : '';
    return '<section class="inspector-section character-cards"><div class="section-head"><span>🎭 角色卡</span><div class="plus-wrap"><button class="plus-btn" data-toggle-character-menu aria-label="添加角色">＋</button>' + menu + '<input class="file-hidden" type="file" data-character-import-input name="cardFile" accept="' + attr(accept) + '"></div></div>' +
      '<div class="card-grid">' + (chars.length ? chars.map(function(ch){
        var active = boot.activeCharacter && boot.activeCharacter.id === ch.id;
        return '<button class="character-tile ' + (active ? 'active' : '') + '" data-character-card="' + attr(ch.id) + '">' + avatar(ch, "large", "character") + '<span>' + h(ch.name) + '</span></button>';
      }).join("") : '<div class="empty slim">暂无角色</div>') + '</div></section>';
  }
  function fold(label, body, open) {
    return '<details class="fold"' + (open ? ' open' : '') + '><summary>' + h(label) + '</summary>' + body + '</details>';
  }
  function characterExportPayload(ch) {
    ch = ch || {};
    return {
      kind: "CharacterCard",
      version: Number(ch.version) || 1,
      id: ch.id || "",
      name: ch.name || "",
      userIdentity: ch.userIdentity || "",
      prompt: ch.prompt || "",
      greeting: ch.greeting || "",
      scenario: ch.scenario || "",
      exampleDialogue: ch.exampleDialogue || "",
      creatorNotes: ch.creatorNotes || "",
      tags: Array.isArray(ch.tags) ? ch.tags : [],
      avatarPath: ch.avatarPath || "",
      avatarUpdatedAt: ch.avatarUpdatedAt || "",
      createdAt: ch.createdAt || "",
      updatedAt: ch.updatedAt || "",
      exportedAt: new Date().toISOString()
    };
  }
  function characterExportJson(payload) {
    return JSON.stringify(payload || {}, null, 2);
  }
  function renderCharacterEditor(ch, isNew) {
    ch = ch || {};
    var actionAttr = isNew ? 'data-create-character' : 'data-save-character';
    var title = isNew ? '新建角色' : (ch.name || '角色');
    var hidden = isNew ? '' : '<input type="hidden" name="id" value="' + attr(ch.id) + '"><input type="hidden" name="characterId" value="' + attr(ch.id) + '">';
    var deletePending = !isNew && ch.id && ui.deleteCharacterConfirmId === ch.id;
    var deleteButton = !isNew && ch.id
      ? '<button type="button" class="button danger character-delete-btn' + (deletePending ? ' confirm-delete' : '') + '" data-delete-character="' + attr(ch.id) + '">' + (deletePending ? '确认删除' : '删除角色') + '</button>'
      : '';
    var exportOpen = !isNew && ch.id && ui.characterExportMenuId === ch.id;
    var exportStatus = exportOpen && ui.characterExportStatus ? '<span class="character-export-status">' + h(ui.characterExportStatus) + '</span>' : '';
    var exportInline = !isNew && ch.id ? '<div class="character-export-wrap"><button type="button" class="upload-line upload-action" data-toggle-character-export="' + attr(ch.id) + '" aria-expanded="' + (exportOpen ? 'true' : 'false') + '">🪪 导出角色卡</button>' +
      (exportOpen ? '<div class="character-export-menu"><button type="button" data-export-character-file="' + attr(ch.id) + '" data-export-format="json">导出 JSON 文件</button><button type="button" data-export-character-file="' + attr(ch.id) + '" data-export-format="png">导出 PNG 文件</button></div>' + exportStatus : '') + '</div>' : '';
    return '<section class="inspector-section character-editor"><form ' + actionAttr + '>' +
      '<div class="editor-title-row">' + (isNew ? '<div class="avatar large initial">?</div>' : avatar(ch, "large", "character")) + '<strong>' + h(title) + '</strong></div>' +
      '<div class="editor-upload-row"><label class="upload-line">🖼️ 上传头像<input class="file-hidden" type="file" name="avatarFile" accept="image/png"></label>' + exportInline + '</div>' + hidden +
      '<label>名称<input name="name" value="' + attr(ch.name || '') + '"></label>' +
      fold('你在ta眼中的身份', '<textarea name="userIdentity" placeholder="例如：学长、长官、主人、同事……">' + h(ch.userIdentity || '') + '</textarea>', false) +
      fold('人设', '<textarea name="prompt">' + h(ch.prompt || '') + '</textarea>', true) +
      fold('开场白', '<textarea name="greeting">' + h(ch.greeting || '') + '</textarea>', false) +
      fold('场景', '<textarea name="scenario">' + h(ch.scenario || '') + '</textarea>', false) +
      fold('示例对话', '<textarea name="exampleDialogue">' + h(ch.exampleDialogue || '') + '</textarea>', false) +
      fold('备注 & 标签', '<textarea name="creatorNotes">' + h(ch.creatorNotes || '') + '</textarea><input name="tags" placeholder="标签，逗号分隔" value="' + attr((ch.tags || []).join('，')) + '">', false) +
      '<div class="button-row"><button class="button primary">保存角色</button>' +
      deleteButton + '</div></form></section>';
  }
  function renderUserEditor(inline) {
    var s = boot.settings || {};
    return '<section class="' + (inline ? 'user-editor-inline' : 'inspector-section user-editor') + '"><form data-save-user>' +
      (inline ? '' : '<div class="editor-title-row">' + avatar(s, "large", "user") + '<strong>' + h(s.userName || "星殇") + '</strong></div>') +
      '<label class="upload-line">🖼️ 上传头像<input class="file-hidden" type="file" name="userAvatarFile" accept="image/*"></label>' +
      '<label>名称<input name="userName" value="' + attr(s.userName || "星殇") + '"></label>' +
      '<details class="fold" open><summary>基础设定</summary><textarea name="userPersona" placeholder="例如:用户的称呼、身份、与角色的关系、对话边界等">' + h(s.userPersona || "") + '</textarea></details>' +
      '<button class="button primary user-save">保存用户</button></form></section>';
  }
  function renderSingleRight() {
    var showEditor = ui.inspector === "character" && ui.characterDetailOpen && boot.activeCharacter;
    var editor = ui.inspector === "newCharacter" ? renderCharacterEditor({}, true) : (showEditor ? renderCharacterEditor(boot.activeCharacter, false) : '');
    return '<aside class="right-inspector"><div data-dock-content="single">' + renderUserSummary() + renderCharacterCards() + editor + '<button class="open-room-btn" data-open-modal="create-room">🏠 开房间</button></div></aside>';
  }

  function renderMembers() {
    var room = boot.activeRoom || {};
    var currentId = room.currentSpeakerId || room.activeSpeakerId || "";
    var nextId = room.nextSpeakerId || "";
    var mutedIds = new Set((room.mutedMemberIds || []).map(String));
    var members = boot.roomMembers || [];
    var generationLock = roomGenerationLock();
    if (!members.length) return '<div class="empty slim">房间没有成员</div>';
    function controlButton(kind, active, title, actionAttrName, id, icon, label, disabled) {
      return '<button type="button" class="member-control-btn ' + kind + (active ? ' active' : '') + '" title="' + attr(title) + '" ' + actionAttrName + '="' + attr(id) + '"' + (disabled ? ' disabled' : '') + '>' +
        '<span class="member-control-icon' + (kind === 'mute' ? ' mic-icon' : '') + '" aria-hidden="true"><span class="member-control-symbol">' + icon + '</span></span>' +
        '<span class="member-control-label">' + h(label) + '</span>' +
      '</button>';
    }
    return members.map(function(m){
      var muted = mutedIds.has(String(m.id));
      var generatingThis = generationLock && String(generationLock.speakerId || "") === String(m.id);
      var status = generatingThis ? '正在发言…' : (muted ? '已闭麦' : (m.id === currentId ? '正在发言' : (m.id === nextId ? '下一位' : '候场')));
      var rowClass = 'inspector-member' + (m.id === currentId ? ' current' : '') + (m.id === nextId ? ' next' : '') + (muted ? ' muted' : '') + (generatingThis ? ' generating' : '');
      return '<div class="' + rowClass + '">' +
        avatar(m, "small", "character") +
        '<div class="member-text"><strong>' + h(m.name) + '</strong><span>' + h(status) + '</span></div>' +
        '<div class="member-controls member-controls-compact">' +
          controlButton('mute', muted, muted ? '解除禁言' : '禁言 / 闭麦', 'data-toggle-mute-member', m.id, '🎙️', muted ? '闭麦' : '禁言', !!generationLock) +
          controlButton('next', m.id === nextId, '设为下一位', 'data-set-next', m.id, '⏭️', '下一位', muted || !!generationLock) +
          controlButton('force', false, '唤醒 / 强制发言', 'data-force-speaker', m.id, '⚡', '发言', !!generationLock) +
        '</div></div>';
    }).join("");
  }
  function renderRoomManage() {
    var room = boot.activeRoom || {};
    var members = boot.roomMembers || [];
    var addOptions = (boot.characters || []).filter(function(ch){ return !(room.memberIds || []).includes(ch.id); }).map(function(ch){ return '<option value="' + attr(ch.id) + '">' + h(ch.name) + '</option>'; }).join("");
    var expanded = !!ui.roomManageOpen;
    var removeMode = !!ui.roomRemoveMode;
    var grid = members.map(function(m){
      var title = removeMode ? '点击移除 ' + (m.name || '成员') : (m.name || '成员');
      return '<button type="button" class="room-manage-avatar' + (removeMode ? ' removable' : '') + '" ' + (removeMode ? 'data-remove-member="' + attr(m.id) + '"' : '') + ' title="' + attr(title) + '">' + avatar(m, "large", "character") + '<span>' + h(m.name) + '</span></button>';
    }).join("");
    grid += '<button type="button" class="room-manage-action" data-toggle-room-add title="添加成员"><span>+</span></button>' +
      '<button type="button" class="room-manage-action remove' + (removeMode ? ' active' : '') + '" data-toggle-room-remove title="移除成员"><span>−</span></button>';
    var addForm = ui.roomAddOpen ? '<form class="room-manage-add" data-add-member><input type="hidden" name="roomId" value="' + attr(room.id) + '"><select name="characterId">' + (addOptions || '<option value="">没有可添加角色</option>') + '</select><button class="button">添加</button></form>' : '';
    var deleteClass = ui.deleteRoomConfirmId === room.id ? ' confirm-delete' : '';
    var deleteText = ui.deleteRoomConfirmId === room.id ? '确认删除房间' : '删除房间';
    return '<div class="room-manage-section' + (expanded ? ' open' : '') + '">' +
      '<button type="button" class="room-manage-summary" data-toggle-room-manage><span>🛠️ 房间管理</span><span class="room-manage-caret">▾</span></button>' +
      '<div class="room-manage-drawer"><div class="room-manage-inner"><div class="room-manage-grid">' + grid + '</div>' + addForm +
      '<button type="button" class="button danger room-delete-btn' + deleteClass + '" data-delete-room-confirm="' + attr(room.id) + '">' + h(deleteText) + '</button></div></div></div>';
  }
  function renderRoomStatusBoard() {
    var room = boot.activeRoom || {};
    var current = roomCurrentSpeaker();
    var next = roomNextSpeaker();
    var mutedIds = new Set((room.mutedMemberIds || []).map(String));
    var generationLock = roomGenerationLock();
    function row(kind, member) {
      var isCurrent = kind === "current";
      var icon = isCurrent ? '⚡' : '⏳';
      var label = isCurrent ? '正在发言' : '下一位';
      var missing = !member;
      var name = missing ? '未指定' : (member.name || '成员');
      var muted = member && mutedIds.has(String(member.id));
      var rowClass = 'room-status-row ' + kind + (missing ? ' empty' : '') + (muted ? ' muted' : '');
      return '<div class="' + rowClass + '"><span class="room-status-icon">' + icon + '</span>' +
        (missing ? '<div class="avatar small initial">?</div>' : avatar(member, "small", "character")) +
        '<div class="room-status-text"><strong>' + h(name) + '</strong><span>' + h(muted ? '已闭麦' : label) + '</span></div></div>';
    }
    var generating = generationLock ? '<div class="room-generation-status" data-room-generation="1"><span class="spinner room-generation-spinner" aria-hidden="true"></span><span>' + h(roomGenerationText(generationLock)) + '</span></div>' : '';
    return '<div class="room-status-board">' + generating + row('current', current) + row('next', next) + '</div>';
  }
  function renderRoomInspector() {
    var room = boot.activeRoom;
    if (!room) return '<aside class="right-inspector"><div data-dock-content="room"><section class="inspector-section"><h3>房间中控台</h3><div class="empty slim">选择一个房间</div></section></div></aside>';
    var current = roomCurrentSpeaker();
    var next = roomNextSpeaker();
    var mode = room.mode || "free";
    var memberCount = (boot.roomMembers || []).length;
    return '<aside class="right-inspector"><div data-dock-content="room">' +
      '<section class="inspector-section room-rename-section"><div class="room-rename-top"><span class="room-rename-kicker">🏠 房间</span><span class="room-rename-count">' + h(memberCount) + ' 人</span></div><form class="room-rename-form" data-rename-room><input type="hidden" name="roomId" value="' + attr(room.id) + '"><input class="room-rename-input" data-room-rename-input name="name" value="' + attr(roomTitle(room)) + '" maxlength="60" placeholder="输入房间名" title="点击编辑房间名，按 Enter 保存"></form></section>' +
      '<section class="inspector-section room-manage-card">' + renderRoomManage() + '</section>' +
      '<section class="inspector-section room-flow-section"><div class="mode-row"><span>发言模式</span><div class="segmented" data-room-mode-buttons><button class="' + (mode === 'free' ? 'active' : '') + '" data-set-room-mode="free">自由</button><button class="' + (mode === 'round_robin' ? 'active' : '') + '" data-set-room-mode="round_robin">轮流</button><button class="' + (mode === 'called' ? 'active' : '') + '" data-set-room-mode="called">点名</button></div></div>' + renderRoomStatusBoard() + '</section>' +
      '<section class="inspector-section member-console"><div class="section-head"><span>👥 成员 (' + h(memberCount) + ')</span></div><div class="member-list">' + renderMembers() + '</div></section></div></aside>';
  }
  function renderRightInspector() {
    if (ui.tab === "rooms" || (ui.tab === "settings" && activeSessionMode() === "room")) return renderRoomInspector();
    return renderSingleRight();
  }

  function renderModal() {
    if (!ui.modal) return "";
    var modal = ui.modal;
    var title = "";
    var body = "";
    if (modal.type === "model") {
      var s = boot.settings || {};
      var selectedModel = modelDraftValue(s, "model", "");
      var systemLanguage = modelDraftValue(s, "systemLanguage", "zh-CN") || "zh-CN";
      var modelList = s.availableModels || [];
      var models = modelList.length ? modelList.map(function(m){
        var id = m.id || m.name || String(m);
        return '<option value="' + attr(id) + '"' + (selectedModel === id ? ' selected' : '') + '>' + h(m.name || id) + '</option>';
      }).join("") : '<option value="' + attr(selectedModel || '') + '">' + h(selectedModel || '未获取模型') + '</option>';
      if (modelList.length && selectedModel && !modelList.some(function(m){ var id = m.id || m.name || String(m); return id === selectedModel; })) {
        models = '<option value="' + attr(selectedModel) + '" selected>' + h(selectedModel) + '</option>' + models;
      }
      title = "⚙️ 模型与API配置";
      body = '<form class="modal-form" data-save-settings>' +
        '<label>Base URL<input name="baseUrl" value="' + attr(modelDraftValue(s, "baseUrl", "")) + '"></label>' +
        '<label>API Key<input name="apiKey" type="password" value="' + attr((ui.modelDraft && hasOwn(ui.modelDraft, "apiKey")) ? ui.modelDraft.apiKey : "") + '" placeholder="已设置,留空则不改"></label>' +
        '<div class="button-row"><button type="button" class="button" data-test-model>测试连接</button><span class="status-dot ' + attr(ui.modelTestStatus || 'idle') + '" title="' + attr(ui.modelTestMessage || '尚未测试') + '"></span><button type="button" class="button" data-refresh-models>刷新(' + h((s.availableModels || []).length || 0) + ')</button></div>' +
        '<label>Model<select name="model">' + models + '</select></label>' +
        '<label>语言<select name="systemLanguage"><option value="zh-CN"' + (systemLanguage !== 'en' ? ' selected' : '') + '>中文</option><option value="en"' + (systemLanguage === 'en' ? ' selected' : '') + '>English</option></select></label>' +
        '<button type="submit" class="button primary block">保存模型设置</button></form>';
    } else if (modal.type === "create-room") {
      title = "🏠 开房间";
      var checks = (boot.characters || []).map(function(ch){ return '<label class="room-check"><input type="checkbox" name="member" value="' + attr(ch.id) + '">' + avatar(ch, "small", "character") + '<span>' + h(ch.name) + '</span></label>'; }).join("") || '<div class="empty slim">先创建角色</div>';
      body = '<form class="modal-form" data-create-room><label>房间名称（可选）<input name="title" placeholder="例如：主线小队、茶会"></label><label>选择成员</label><div class="room-check-list">' + checks + '</div><button class="button primary block">创建房间</button></form>';
    } else if (modal.type === "import-character") {
      title = "导入角色卡";
      body = '<form class="modal-form" data-import-character><label>粘贴 JSON / YAML / 文本角色卡<textarea name="cardText" placeholder="粘贴角色卡内容"></textarea></label><button class="button primary block">导入角色卡</button></form>';
    } else if (modal.type === "dialogue-rule") {
      var rule = modal.id && modal.id !== "new" ? ((boot.settings && boot.settings.dialogueRules) || []).find(function(r){ return r.id === modal.id; }) : null;
      title = rule ? "🧹 编辑规则" : "自定义规则";
      body = '<form class="modal-form" data-dialogue-rule-form>' + (rule ? '<input type="hidden" name="ruleId" value="' + attr(rule.id) + '">' : '') +
        '<label>规则名称<input name="ruleName" value="' + attr(rule && rule.name || '') + '"></label>' +
        '<label>约束内容<textarea name="ruleContent">' + h(rule && rule.content || '') + '</textarea></label>' +
        '<div class="button-row"><button type="button" class="button" data-close-modal>取消</button><button class="button primary">保存设置</button></div></form>';
    } else if (modal.type === "regex-rule") {
      var rr = modal.id && modal.id !== "new" ? ((boot.settings && boot.settings.regexRules) || []).find(function(r){ return r.id === modal.id; }) : null;
      title = rr ? "自定义正则" : "自定义正则";
      body = '<form class="modal-form regex-modal" data-regex-rule-form>' + (rr ? '<input type="hidden" name="ruleId" value="' + attr(rr.id) + '">' : '') +
        '<div class="two-col"><label>规则名称<input name="regexName" value="' + attr(rr && rr.name || '') + '"></label><label>作用范围<select name="regexScope"><option value="ai"' + (!rr || rr.scope === 'ai' ? ' selected' : '') + '>AI回复</option><option value="user"' + (rr && rr.scope === 'user' ? ' selected' : '') + '>用户输入</option><option value="all"' + (rr && rr.scope === 'all' ? ' selected' : '') + '>全部</option></select></label></div>' +
        '<label>正则表达式<input name="regexSearch" value="' + attr(rr && rr.search || '') + '"></label>' +
        '<label>替换内容<input name="regexReplace" value="' + attr(rr && rr.replace || '') + '" placeholder="留空表示删除"></label>' +
        '<label>优先级<input name="regexPriority" type="number" value="' + attr(rr && rr.priority || 10) + '"></label>' +
        '<div class="two-col"><label>输入测试文本<textarea name="testText"></textarea></label><label>实时效果预览<textarea readonly data-regex-preview></textarea></label></div>' +
        '<div class="button-row"><button type="button" class="button" data-close-modal>取消</button><button class="button primary">保存</button></div></form>';
    } else if (modal.type === "context-memory") {
      var ms = boot.settings || {};
      var ctxChar = currentContextCharacter();
      var charId = ctxChar && ctxChar.id || "";
      var summaryStatus = contextSummaryStatus();
      title = "📖 故事概要";
      body = '<form class="modal-form context-memory-form" data-save-context-memory>' +
        '<input type="hidden" name="chatId" value="' + attr(boot.activeChat && boot.activeChat.id || "") + '">' +
        '<input type="hidden" name="roomId" value="' + attr(boot.activeRoom && boot.activeRoom.id || "") + '">' +
        '<section class="context-memory-section story-summary-section"><div class="context-section-head"><strong>📖 故事概要</strong><span>当前聊天/房间 · 用于压缩旧剧情</span></div>' +
        contextSummaryStatusMarkup(summaryStatus) +
        '<label>概要正文<textarea name="storySummary" placeholder="保存到当前聊天/房间，用于压缩当前主线、时间线、核心事件。">' + h(currentStorySummary()) + '</textarea></label>' +
        '<input type="hidden" name="summarizedMessageCount" value="' + attr(summaryStatus.summarizedMessageCount) + '">' +
        '<p class="field-note">AI 生成只读取最近消息窗口之前、且尚未纳入概要的旧消息；生成后会先填入文本框，保存时同步记录本次生成覆盖到的消息边界。</p>' +
        '<div class="context-summary-tools"><button type="button" class="button primary" data-summarize-context>AI 生成概要 / 更新概要</button><span class="context-summary-status" data-context-summary-status></span></div></section>' +
        '<input type="hidden" name="characterId" value="' + attr(charId) + '">' +
        '<section class="context-memory-section"><div class="context-section-head"><strong>👤 角色专属记忆</strong><span>当前上下文 · 只给对应角色</span></div>' +
        (charId ? '<label>当前角色关系 / 好感度 / 核心共同经历' + (ctxChar && ctxChar.name ? '<span class="field-hint">' + h(ctxChar.name) + '</span>' : '') + '<textarea name="characterMemory" placeholder="保存到当前聊天/房间，只注入给该角色。">' + h(currentCharacterMemory()) + '</textarea></label>' : '<div class="empty slim">选择单聊角色或房间发言人后，可以补充角色专属记忆。</div>') +
        '</section><div class="button-row"><button type="button" class="button" data-close-modal>取消</button><button class="button primary">保存故事概要与记忆</button></div></form>';
    } else if (modal.type === "new-act") {
      title = "🪄 时光流转 / 新篇章";
      var scopeText = currentMode() === "room" ? "当前房间" : "当前单聊";
      var actTargetHidden = currentMode() === "room"
        ? '<input type="hidden" name="roomId" value="' + attr(boot.activeRoom && boot.activeRoom.id || "") + '">'
        : '<input type="hidden" name="chatId" value="' + attr(boot.activeChat && boot.activeChat.id || "") + '">';
      var actBusy = !!modal.busy;
      var actSummaryStatus = contextActStatus();
      var actStatus = modal.error ? ('<span class="form-error">' + h(modal.error) + '</span>') : h(modal.status || "");
      body = '<form class="modal-form new-act-form" data-advance-act>' + actTargetHidden +
        '<p class="modal-note">系统会先把' + h(scopeText) + '中尚未纳入故事概要的消息合并进概要，然后在聊天区插入一条居中的篇章分割线。完整历史仍然保留，后续 prompt 会优先使用新的故事概要与分割线之后的最近消息。</p>' +
        contextActStatusMarkup(actSummaryStatus) +
        '<p class="field-note">如果点击后又有新消息进入，本次概要只覆盖点击时已经存在的消息；并发更新时会保留最新概要，只追加分割线。</p>' +
        '<label>上一幕标题 / 分割线文字<input name="actTitle" maxlength="80" placeholder="例如：第一幕：酒馆风波" value="' + attr(modal.actTitle || "") + '"></label>' +
        '<div class="button-row"><button type="button" class="button" data-close-modal' + (actBusy ? ' disabled' : '') + '>取消</button><button class="button primary" data-advance-act-submit' + (actBusy ? ' disabled' : '') + '>' + (actBusy ? '正在总结并开启…' : '总结旧剧情并开启下一幕') + '</button></div>' +
        '<span class="new-act-status" data-advance-act-status>' + actStatus + '</span></form>';
    } else if (modal.type === "world-book") {
      var selectedBookId = selectedWorldBookId();
      var selectedBook = worldBookById(selectedBookId);
      var editingEntry = modal.editId ? worldBookEntryById(modal.editId) : null;
      var editingBook = modal.editBookId ? worldBookById(modal.editBookId) : null;
      var view = modal.view || (modal.editId || modal.newEntry || modal.editBookId ? "book" : "library");
      var loadedNames = loadedWorldBookIds().map(worldBookById).filter(Boolean).map(function(book){ return book.name || "未命名世界书"; }).join("、") || "未加载";
      title = "📖 世界书库";
      if (view === "assist") {
        body = '<div class="world-book-modal compact"><div class="world-book-toolbar"><button type="button" class="small-btn" data-world-book-back-library>← 返回书库</button><span>AI 拆分会先生成草稿，确认后才保存。</span></div>' +
          '<section class="world-book-section"><div class="context-section-head"><strong>AI 辅助拆分</strong><span>保存到书库，手动加载</span></div>' + renderWorldBookAssistForm(selectedBookId) + renderWorldBookAssistDraft(modal.worldBookDraft) + '</section></div>';
      } else if (view === "book" && selectedBook) {
        body = '<div class="world-book-modal compact"><div class="world-book-toolbar"><button type="button" class="small-btn" data-world-book-back-library>← 返回书库</button><span>当前编辑：' + h(selectedBook.name || "未命名世界书") + '</span></div>' +
          '<section class="world-book-section"><div class="context-section-head"><strong>' + h(selectedBook.name || "未命名世界书") + '</strong><span>紧凑条目列表</span></div>' +
          worldBookUsageBadges(selectedBook) + '<p class="world-book-book-desc">' + h(selectedBook.description || "暂无说明") + '</p>' +
          '<div class="button-row compact"><button type="button" class="button" data-toggle-loaded-world-book="' + attr(selectedBook.id) + '">' + (isWorldBookLoaded(selectedBook.id) ? '卸载当前会话' : '加载到当前会话') + '</button><button type="button" class="button" data-edit-world-book-book="' + attr(selectedBook.id) + '">编辑书信息</button><button type="button" class="button" data-new-world-book-entry>新增条目</button></div>' +
          (editingBook ? renderWorldBookBookForm(editingBook) : '') + renderWorldBookList(selectedBookId) + ((editingEntry || modal.newEntry) ? renderWorldBookForm(editingEntry || {}, selectedBookId) : '') + '</section></div>';
      } else {
        body = '<div class="world-book-modal compact"><p class="modal-note">世界书是全局设定包库；当前聊天/房间只保存加载关系，不会写入角色卡。</p>' +
          '<div class="context-summary-meter"><strong>当前' + h(currentMode() === "room" ? "房间" : "聊天") + '：' + h(loadedWorldBookIds().length) + ' 本已加载</strong><span>' + h(loadedNames) + ' · 全库 ' + h(worldBookBooks().length) + ' 本 / ' + h(boot.worldBookTotalCount || 0) + ' 条</span></div>' +
          '<section class="world-book-section"><div class="context-section-head"><strong>导入 / 导出</strong><span>JSON 备份与兼容导入</span></div>' + renderWorldBookImportExportTools(selectedBookId) + '</section>' +
          '<section class="world-book-section"><div class="context-section-head"><strong>世界书库</strong><span>显示当前加载状态和全局使用计数</span></div><div class="button-row compact"><button type="button" class="button primary" data-new-world-book-book>新增世界书</button></div>' + renderWorldBookBookList() + (view === "new-book" ? renderWorldBookBookForm({}) : '') + '</section></div>';
      }
    } else if (modal.type === "character-export") {
      var payload = modal.payload || {};
      var exportJson = characterExportJson(payload);
      title = "🪪 导出角色卡";
      body = '<div class="character-export-modal"><p class="modal-note">如果当前环境拦截下载，可以直接复制下面的 JSON 保存为 .json 文件。</p>' +
        '<label>角色卡 JSON<textarea readonly data-character-export-json>' + h(exportJson) + '</textarea></label>' +
        '<div class="button-row"><button type="button" class="button primary" data-copy-character-export>复制 JSON</button><button type="button" class="button" data-download-character-export>下载 JSON</button></div>' +
        '<span class="field-note" data-character-export-status></span></div>';
    } else if (modal.type === "chat-history") {
      title = "🗂️ 聊天记录";
      if (currentMode() === "room") {
        var room = boot.activeRoom;
        if (room) {
          var roomSessions = roomChatSessions(room);
          var currentRow = '<button type="button" class="history-row active room-history-row" data-select-room-chat="__current"><span class="history-dot">当前</span><div class="history-main"><strong>当前窗口 · ' + h(roomTitle(room)) + '</strong><span>' + h(shortDate(room.updatedAt)) + ' · ' + h((room.messages || []).length) + ' 条</span><small>' + h(chatPreview(room)) + '</small></div></button>';
          var sessionRows = roomSessions.map(function(session){
            return '<button type="button" class="history-row room-history-row" data-select-room-chat="' + attr(session.id) + '"><span class="history-dot">旧</span><div class="history-main"><strong>' + h(roomChatTitle(session)) + '</strong><span>' + h(shortDate(session.updatedAt || session.createdAt)) + ' · ' + h(session.messageCount || ((session.messages || []).length)) + ' 条</span><small>' + h(roomChatPreview(session)) + '</small></div></button>';
          }).join("");
          var roomExportStatus = ui.chatHistoryExportStatus ? '<div class="history-export-status" title="' + attr(ui.chatHistoryExportFullPath || "") + '">✅ ' + h(ui.chatHistoryExportStatus) + '</div>' : '';
          body = '<div class="chat-history-modal room-history-modal"><div class="history-list">' + currentRow + (sessionRows || '<div class="empty slim">暂无归档的旧房间聊天。</div>') + '</div><div class="history-footer"><button type="button" class="button" data-export-room-history>导出当前房间记录</button><button type="button" class="button danger" data-new-room-chat>新建房间聊天</button><button type="button" class="button" data-import-room-history>导入</button><input type="file" hidden accept=".json,application/json,text/json" data-room-history-import-input></div>' + roomExportStatus + '</div>';
        } else {
          body = '<div class="empty slim">请先选择房间。</div>';
        }
      } else {
        var chats = boot.chats || [];
        var rows = chats.map(function(chat){ var active = boot.activeChat && boot.activeChat.id === chat.id; return '<label class="history-row' + (active ? ' active' : '') + '"><input type="checkbox" data-history-chat-check value="' + attr(chat.id) + '"><button type="button" class="history-main" data-select-chat-history="' + attr(chat.id) + '"><strong>' + h(chat.title || "未命名聊天") + '</strong><span>' + h(shortDate(chat.updatedAt || chat.createdAt)) + '</span><small>' + h(chatPreview(chat)) + '</small></button><button type="button" class="history-delete" data-delete-chat-history="' + attr(chat.id) + '">×</button></label>'; }).join("") || '<div class="empty slim">暂无聊天记录。</div>';
        var chatExportStatus = ui.chatHistoryExportStatus ? '<div class="history-export-status" title="' + attr(ui.chatHistoryExportFullPath || "") + '">✅ ' + h(ui.chatHistoryExportStatus) + '</div>' : '';
        body = '<div class="chat-history-modal"><div class="history-list">' + rows + '</div><div class="history-footer"><label class="history-select-all"><input type="checkbox" data-history-select-all> 全选</label><button type="button" class="button" data-export-selected-chats>导出</button><button type="button" class="button danger" data-delete-selected-chats>删除</button><span class="history-spacer"></span><button type="button" class="button" data-import-chat-history>导入</button><input type="file" hidden accept=".json,application/json,text/json" data-chat-history-import-input></div>' + chatExportStatus + '</div>';
      }
    } else if (modal.type === "confirm") {
      title = modal.title || "确认";
      body = '<div class="confirm-body"><p>' + h(modal.message || "") + '</p><div class="button-row"><button type="button" class="button" data-confirm-cancel>取消</button><button type="button" class="button primary" data-confirm-ok>确认</button></div></div>';
    }
    return '<div class="modal-backdrop"><div class="modal-card modal-card-' + attr(modal.type || "default") + '"><div class="modal-head"><h2>' + h(title) + '</h2><button class="modal-close" data-close-modal>×</button></div>' + body + '</div></div>';
  }

  function renderSideDockToggles() {
    return '<button type="button" class="right-dock-toggle' + (ui.rightDockOpen ? ' open' : '') + '" data-toggle-right-dock aria-label="' + (ui.rightDockOpen ? '隐藏右侧面板' : '显示右侧面板') + '" title="' + (ui.rightDockOpen ? '隐藏右侧面板' : '显示右侧面板') + '">' + sidebarLayoutIcon('right-icon') + '</button>';
  }
  function renderShell() {
    if (isWidget) return '<div class="widget-shell">' + renderCenter() + '</div>';
    return '<div class="tavern-shell ' + (ui.leftDockOpen ? 'left-open' : 'left-closed') + ' ' + (ui.rightDockOpen ? 'right-open' : 'right-closed') + '" data-dock="' + attr(ui.tab) + '">' +
      renderGlobalAmbientLayer() +
      '<div class="left-wing">' + renderNavRail() + renderLeftDrawer() + '</div>' +
      renderCenter() +
      '<div class="right-wing">' + renderRightInspector() + '</div>' +
      renderSideDockToggles() + renderModal() + '</div>';
  }
  function capturePanelScroll() {
    if (!app) return null;
    var left = app.querySelector(".left-drawer > [data-dock-content]");
    var right = app.querySelector(".right-inspector > [data-dock-content]");
    return {
      leftKey: left ? left.getAttribute("data-dock-content") : "",
      leftTop: left ? left.scrollTop : 0,
      rightKey: right ? right.getAttribute("data-dock-content") : "",
      rightTop: right ? right.scrollTop : 0
    };
  }
  function restorePanelScroll(state) {
    if (!app || !state) return;
    var left = app.querySelector(".left-drawer > [data-dock-content]");
    if (left && state.leftKey && left.getAttribute("data-dock-content") === state.leftKey) left.scrollTop = state.leftTop || 0;
    var right = app.querySelector(".right-inspector > [data-dock-content]");
    if (right && state.rightKey && right.getAttribute("data-dock-content") === state.rightKey) right.scrollTop = state.rightTop || 0;
  }
  function render() {
    var panelScroll = capturePanelScroll();
    applyDensity();
    if (!app) return;
    app.innerHTML = renderShell();
    if (ui.error) {
      var dock = app.querySelector(".left-drawer [data-dock-content]");
      if (dock) dock.insertAdjacentHTML("afterbegin", '<div class="error-banner">' + h(ui.error) + '</div>');
    }
    bind();
    bindTransientScrollbars(app);
    restorePanelScroll(panelScroll);
    scrollDown(false);
    if (ui.busy) setBusy(true);
  }
  function scrollDown(smooth) {
    var el = document.getElementById("messages");
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }
  function bindTransientScrollbars(root) {
    root = root || app || document;
    var selectors = [
      ".messages",
      ".left-drawer > [data-dock-content]",
      ".right-inspector > [data-dock-content]",
      ".modal-card",
      ".history-list",
      ".room-check-list"
    ];
    root.querySelectorAll(selectors.join(",")).forEach(function(el){
      if (!el || el._hanaTransientScrollbarBound) return;
      el._hanaTransientScrollbarBound = true;
      var timer = 0;
      function showScrollbar() {
        el.classList.add("is-scrolling");
        if (timer) clearTimeout(timer);
        timer = setTimeout(function(){
          el.classList.remove("is-scrolling");
          timer = 0;
        }, 720);
      }
      el.addEventListener("scroll", showScrollbar, { passive: true });
      el.addEventListener("wheel", showScrollbar, { passive: true });
      el.addEventListener("touchmove", showScrollbar, { passive: true });
    });
  }
  async function run(fn) {
    try { ui.error = ""; setBusy(true); await fn(); }
    catch (error) { showError(error); }
    finally { ui.busy = false; setBusy(false); }
  }
  async function runSoft(fn) {
    try { ui.error = ""; await fn(); }
    catch (error) { showError(error); }
  }
  function submitComposer(form) {
    if (!form) return;
    if (typeof form.requestSubmit === "function") form.requestSubmit();
    else form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  }
  function bindEnterToSend(form) {
    var textarea = form && form.querySelector('textarea[name="message"]');
    if (!textarea) return;
    textarea.addEventListener("input", function(){
      if (form.matches("[data-room-composer]")) ui.roomDraft = textarea.value;
      else ui.singleDraft = textarea.value;
    });
    textarea.addEventListener("keydown", function(e){
      if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
      if (ui.busy || (form.matches("[data-room-composer]") && isRoomGenerating(activeRoomId()))) return;
      e.preventDefault();
      submitComposer(form);
    });
  }
  function appendLocalMessage(message, mode) {
    if (mode === "room") {
      boot.activeRoom = boot.activeRoom || { messages: [] };
      boot.activeRoom.messages = (boot.activeRoom.messages || []).concat([message]);
    } else {
      boot.activeChat = boot.activeChat || { messages: [] };
      boot.activeChat.messages = (boot.activeChat.messages || []).concat([message]);
    }
  }
  function removePending(id, mode) {
    if (mode === "room" && boot.activeRoom) boot.activeRoom.messages = (boot.activeRoom.messages || []).filter(function(m){ return m.id !== id; });
    if (mode === "single" && boot.activeChat) boot.activeChat.messages = (boot.activeChat.messages || []).filter(function(m){ return m.id !== id; });
  }

  async function sendSingle(form) {
    var text = (new FormData(form).get("message") || "").toString().trim();
    if (!text || !boot.activeCharacter) return;
    await run(async function(){
      var data = await pageAction("send-message", { message: text, messageKind: ui.inputMode === "narration" ? "narration" : "character" });
      ui.singleDraft = "";
      mergeActionState(data); render(); scrollDown(true);
      var actionData = data.actionData || (data.result && data.result.data) || {};
      var chatId = actionData.chatId || (boot.activeChat && boot.activeChat.id);
      if (boot.settings && boot.settings.streamEnabled !== false) await streamSingle(chatId); else await generateSingle(chatId);
    });
  }
  async function generateSingle(chatId) {
    var data = await pageAction("generate-reply", { chatId: chatId });
    mergeActionState(data); render(); scrollDown(true);
  }
  async function streamSingle(chatId) {
    var pending = { id: "pending-" + Date.now(), role: "assistant", content: "", displayContent: "", status: "pending" };
    appendLocalMessage(pending, "single"); render();
    var accumulated = "";
    await readSse("generate-reply-stream", { chatId: chatId || (boot.activeChat && boot.activeChat.id) }, function(event, data){
      if (event === "delta") { accumulated += data.text || ""; var row = app.querySelector('[data-msg-id="' + pending.id + '"] .message-content'); if (row) row.innerHTML = renderContent(accumulated); scrollDown(true); }
      else if (event === "final") { removePending(pending.id, "single"); appendLocalMessage(data.message, "single"); render(); scrollDown(true); }
      else if (event === "error") { removePending(pending.id, "single"); appendLocalMessage({ id: pending.id + "-error", role: "assistant", content: data.error || "Stream failed.", error: true }, "single"); render(); }
    });
    try { await reload(); } catch (_) {}
  }
  async function continueSingle() {
    if (!boot.activeCharacter) throw new Error("请先选择角色。");
    var chatId = boot.activeChat && boot.activeChat.id;
    if (!chatId) throw new Error("当前没有可继续的聊天。");
    if (boot.settings && boot.settings.streamEnabled !== false) await streamSingle(chatId);
    else await generateSingle(chatId);
  }
  async function streamSingleRegenerate(messageId) {
    var chat = boot.activeChat || {};
    var messages = chat.messages || [];
    var idx = messages.findIndex(function(m){ return m && m.id === messageId; });
    if (idx < 0) { await streamSingle(chat.id); return; }
    var original = messages[idx] || {};
    var working = Object.assign({}, original, { content: "", displayContent: "", status: "pending", error: false });
    messages[idx] = working;
    render();
    var accumulated = "";
    await readSse("regenerate-reply-stream", { chatId: chat.id, messageId: messageId }, function(event, data){
      if (event === "delta") { accumulated += data.text || ""; var row = app.querySelector('[data-msg-id="' + messageId + '"] .message-content'); if (row) row.innerHTML = renderContent(accumulated); scrollDown(true); }
      else if (event === "final") { var current = (boot.activeChat && boot.activeChat.messages) || []; var finalIdx = current.findIndex(function(m){ return m && m.id === messageId; }); if (finalIdx >= 0) current[finalIdx] = data.message; else appendLocalMessage(data.message, "single"); render(); scrollDown(true); }
      else if (event === "error") { var currentErr = (boot.activeChat && boot.activeChat.messages) || []; var errIdx = currentErr.findIndex(function(m){ return m && m.id === messageId; }); if (errIdx >= 0) currentErr[errIdx] = Object.assign({}, original, { content: data.error || "Stream failed.", displayContent: data.error || "Stream failed.", error: true, status: "done" }); render(); }
    });
    try { await reload(); } catch (_) {}
  }
  function makeRequestId(prefix) {
    return prefix + "-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8);
  }
  function activeRoomId() {
    return boot.activeRoom && boot.activeRoom.id || "";
  }
  function isStillActiveRoom(roomId) {
    return !!roomId && activeRoomId() === roomId;
  }
  function roomGenerationSpeaker(extra, messageId) {
    extra = extra || {};
    if (messageId && boot.activeRoom) {
      var original = (boot.activeRoom.messages || []).find(function(m){ return m && String(m.id) === String(messageId); });
      if (original) return roomMemberById(original.speakerId) || { id: original.speakerId || "", name: original.speakerName || "角色" };
    }
    if (extra.targetSpeakerId) return roomMemberById(extra.targetSpeakerId) || { id: extra.targetSpeakerId, name: "角色" };
    return roomCurrentSpeaker() || (boot.roomMembers || [])[0] || { id: "", name: "角色" };
  }
  function beginRoomGeneration(roomId, requestId, speaker, label) {
    if (isRoomGenerating(roomId)) throw new Error(roomGenerationText(ui.roomGeneration));
    speaker = speaker || { id: "", name: "角色" };
    ui.roomGeneration = { roomId: roomId || activeRoomId(), requestId: requestId || "", speakerId: speaker.id || "", speakerName: speaker.name || "角色", label: label || "" };
  }
  function clearRoomGeneration(roomId, requestId) {
    var lock = ui.roomGeneration;
    if (!lock) return;
    if (roomId && lock.roomId && String(lock.roomId) !== String(roomId)) return;
    if (requestId && lock.requestId && String(lock.requestId) !== String(requestId)) return;
    ui.roomGeneration = null;
  }

  async function sendRoom(form) {
    if (isRoomGenerating(activeRoomId())) return showError(new Error(roomGenerationText(ui.roomGeneration)));
    var text = (new FormData(form).get("message") || "").toString().trim();
    if (!text || !boot.activeRoom) return;
    await run(async function(){
      var data = await pageAction("send-room-message", { roomId: activeRoomId(), message: text, messageKind: ui.inputMode === "narration" ? "narration" : "character" });
      ui.roomDraft = "";
      mergeActionState(data); render(); scrollDown(true);
      await runRoomReplyPlan(false, {});
    });
  }
  function roomReplyPlan(extra) {
    extra = extra || {};
    if (extra.targetSpeakerId) return [extra];
    var room = boot.activeRoom || {};
    var mode = room.mode || "free";
    if (mode === "called") return [{}];
    var speakers = roomSpeakableMembers();
    if (!speakers.length) return [];
    if (mode === "free") {
      return speakers.map(function(member){ return { targetSpeakerId: member.id }; });
    }
    if (mode === "round_robin") {
      return speakers.map(function(){ return {}; });
    }
    return [{}];
  }
  async function runRoomReplyPlan(force, extra) {
    if (isRoomGenerating(activeRoomId())) throw new Error(roomGenerationText(ui.roomGeneration));
    var plan = roomReplyPlan(extra);
    for (var i = 0; i < plan.length; i++) {
      var payload = Object.assign({}, plan[i]);
      if (boot.settings && boot.settings.streamEnabled !== false) await streamRoom(force, payload);
      else await generateRoom(force, payload);
      force = false;
    }
  }
  async function generateRoom(force, extra) {
    extra = extra || {};
    var roomId = activeRoomId();
    var requestId = makeRequestId("room-gen");
    beginRoomGeneration(roomId, requestId, roomGenerationSpeaker(extra), "generate");
    render();
    var succeeded = false;
    try {
      var data = await pageAction("generate-room-reply", Object.assign({ roomId: roomId, requestId: requestId, forceContinue: force ? "1" : "" }, extra));
      mergeActionState(data);
      succeeded = true;
    } finally {
      clearRoomGeneration(roomId, requestId);
      render();
      if (succeeded) scrollDown(true);
    }
  }
  async function streamRoom(force, extra) {
    extra = extra || {};
    var roomId = activeRoomId();
    var requestId = makeRequestId("room-stream");
    var current = roomGenerationSpeaker(extra);
    beginRoomGeneration(roomId, requestId, current, "stream");
    var pending = { id: "pending-room-" + Date.now(), type: "message", role: "assistant", speakerId: (current && current.id) || extra.targetSpeakerId || (boot.activeRoom && boot.activeRoom.currentSpeakerId) || "", speakerName: current && current.name || "角色", content: "", displayContent: "", status: "pending" };
    appendLocalMessage(pending, "room"); render();
    var accumulated = "";
    try {
      await readSse("generate-room-reply-stream", Object.assign({ roomId: roomId, requestId: requestId, forceContinue: force ? "1" : "" }, extra), function(event, data){
        if (!isStillActiveRoom(roomId)) return;
        if (event === "delta") { accumulated += data.text || ""; var row = app.querySelector('[data-msg-id="' + pending.id + '"] .message-content'); if (row) row.innerHTML = renderContent(accumulated); scrollDown(true); }
        else if (event === "final") { if (data.roomId && data.roomId !== roomId) return; removePending(pending.id, "room"); appendLocalMessage(data.message, "room"); if (data.renderContext) boot.renderContext = data.renderContext; render(); scrollDown(true); }
        else if (event === "error") { var errorText = data.error || "Stream failed."; clearRoomGeneration(roomId, requestId); removePending(pending.id, "room"); appendLocalMessage({ id: pending.id + "-error", type: "message", role: "assistant", speakerId: pending.speakerId, speakerName: pending.speakerName, content: errorText, error: true }, "room"); ui.error = errorText; render(); }
      });
      try { await reload(); } catch (_) {}
    } finally {
      clearRoomGeneration(roomId, requestId);
      render();
    }
  }

  async function regenerateRoom(messageId) {
    var roomId = activeRoomId();
    var requestId = makeRequestId("room-regen");
    beginRoomGeneration(roomId, requestId, roomGenerationSpeaker({}, messageId), "regenerate");
    render();
    try {
      mergeActionState(await pageAction("regenerate-room-reply", { roomId: roomId, requestId: requestId, messageId: messageId }));
      await reload();
    } finally {
      clearRoomGeneration(roomId, requestId);
      render();
    }
  }

  async function streamRoomRegenerate(messageId) {
    var room = boot.activeRoom || {};
    var roomId = activeRoomId();
    var requestId = makeRequestId("room-regen-stream");
    var messages = room.messages || [];
    var idx = messages.findIndex(function(m){ return m && m.id === messageId; });
    if (idx < 0) { await streamRoom(false, { regenerate: true, messageId: messageId }); return; }
    var original = messages[idx] || {};
    beginRoomGeneration(roomId, requestId, roomGenerationSpeaker({}, messageId), "regenerate");
    messages[idx] = Object.assign({}, original, { content: "", displayContent: "", status: "pending", error: false });
    render();
    var accumulated = "";
    try {
      await readSse("regenerate-room-reply-stream", { roomId: roomId, requestId: requestId, messageId: messageId }, function(event, data){
        if (!isStillActiveRoom(roomId)) return;
        if (event === "delta") {
          accumulated += data.text || "";
          var row = app.querySelector('[data-msg-id="' + messageId + '"] .message-content');
          if (row) row.innerHTML = renderContent(accumulated);
        } else if (event === "final") {
          if (data.roomId && data.roomId !== roomId) return;
          var current = (boot.activeRoom && boot.activeRoom.messages) || [];
          var finalIdx = current.findIndex(function(m){ return m && m.id === messageId; });
          if (finalIdx >= 0) current[finalIdx] = data.message;
          else appendLocalMessage(data.message, "room");
          if (data.renderContext) boot.renderContext = data.renderContext;
          render();
        } else if (event === "error") {
          var errorText = data.error || "Stream failed.";
          var currentErr = (boot.activeRoom && boot.activeRoom.messages) || [];
          var errIdx = currentErr.findIndex(function(m){ return m && m.id === messageId; });
          if (errIdx >= 0) currentErr[errIdx] = Object.assign({}, original, { content: errorText, displayContent: errorText, error: true, status: "done" });
          ui.error = errorText;
          render();
        }
      });
      try { await reload(); } catch (_) {}
    } finally {
      clearRoomGeneration(roomId, requestId);
      render();
    }
  }
  async function readSse(action, data, onEvent) {
    var params = new URLSearchParams();
    Object.keys(data || {}).forEach(function(key){ if (data[key] != null && data[key] !== "") params.set(key, data[key]); });
    params.set("action", action); params.set("ajax", "1");
    var res = await fetch(routeUrl(postPath()), { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: params.toString() });
    if (!res.ok && !(res.headers.get("content-type") || "").includes("text/event-stream")) {
      var json = await res.json().catch(function(){ return null; });
      throw new Error(json && json.error || ("HTTP " + res.status));
    }
    var reader = res.body.getReader();
    var decoder = new TextDecoder();
    var buffer = "";
    function packet(raw) {
      if (!raw.trim()) return;
      var event = "message";
      var lines = [];
      raw.split(/\r?\n/).forEach(function(line){ if (line.indexOf("event:") === 0) event = line.slice(6).trim(); else if (line.indexOf("data:") === 0) lines.push(line.slice(5).trim()); });
      if (!lines.length) return;
      var payload;
      try { payload = JSON.parse(lines.join("\n")); } catch (_) { payload = { text: lines.join("\n") }; }
      onEvent(event, payload);
    }
    while (true) {
      var chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      var parts = buffer.split(/\r?\n\r?\n/);
      buffer = parts.pop() || "";
      parts.forEach(packet);
    }
    buffer += decoder.decode();
    if (buffer.trim()) packet(buffer);
  }

  function ensureFloatingDismissBound() {
    if (ui._floatingDismissBound) return;
    ui._floatingDismissBound = true;
    document.addEventListener("click", function(e){
      var target = e.target;
      var changed = false;
      if (ui.characterExportMenuId && !(target && target.closest && target.closest(".character-export-wrap"))) {
        ui.characterExportMenuId = "";
        ui.characterExportStatus = "";
        changed = true;
      }
      if (ui.worldBookMenuOpen && !(target && target.closest && target.closest(".header-world-book-wrap"))) {
        ui.worldBookMenuOpen = false;
        changed = true;
      }
      if (changed) render();
    });
  }

  function bind() {
    if (!app) return;
    ensureFloatingDismissBound();
    app.querySelectorAll("[data-tab]").forEach(function(btn){
      btn.addEventListener("click", function(){ ui.tab = btn.dataset.tab; ui.charMenu = false; if (ui.tab === "settings") ui.settingsPanel = ui.settingsPanel || "theme"; if (ui.tab === "single") ui.inspector = "character"; render(); });
    });
    app.querySelectorAll("[data-toggle-left-dock]").forEach(function(btn){
      btn.addEventListener("click", function(){ ui.leftDockOpen = !ui.leftDockOpen; render(); });
    });
    app.querySelectorAll("[data-toggle-right-dock]").forEach(function(btn){
      btn.addEventListener("click", function(){ ui.rightDockOpen = !ui.rightDockOpen; render(); });
    });
    app.querySelectorAll("[data-settings-toggle]").forEach(function(btn){
      btn.addEventListener("click", function(){
        var next = btn.dataset.settingsToggle || "general";
        ui.settingsPanel = ui.settingsPanel === next ? "" : next;
        render();
      });
    });
    app.querySelectorAll("[data-open-modal]").forEach(function(btn){
      btn.addEventListener("click", function(){ ui.modal = { type: btn.dataset.openModal }; ui.charMenu = false; render(); });
    });
    app.querySelectorAll("[data-close-modal]").forEach(function(btn){ btn.addEventListener("click", function(){ ui.modal = null; render(); }); });
    var backdrop = app.querySelector(".modal-backdrop");
    if (backdrop) backdrop.addEventListener("click", function(e){ if (e.target === backdrop) { ui.modal = null; render(); } });

    app.querySelectorAll("[data-toggle-composer-menu]").forEach(function(btn){ btn.addEventListener("click", function(e){ e.preventDefault(); e.stopPropagation(); ui.composerMenuOpen = !ui.composerMenuOpen; render(); }); });
    app.querySelectorAll("[data-toggle-world-book-menu]").forEach(function(btn){ btn.addEventListener("click", function(e){ e.preventDefault(); e.stopPropagation(); ui.worldBookMenuOpen = !ui.worldBookMenuOpen; render(); }); });
    app.querySelectorAll("[data-open-world-book-library]").forEach(function(btn){ btn.addEventListener("click", function(e){ e.preventDefault(); e.stopPropagation(); ui.worldBookMenuOpen = false; ui.modal = { type: "world-book", view: "library" }; render(); }); });
    app.querySelectorAll(".composer-popup").forEach(function(menu){ menu.addEventListener("click", function(e){ e.stopPropagation(); }); });
    app.querySelectorAll("[data-set-input-mode]").forEach(function(btn){ btn.addEventListener("click", function(e){ e.preventDefault(); ui.inputMode = btn.dataset.setInputMode === "narration" ? "narration" : "character"; ui.composerMenuOpen = false; render(); }); });
    app.querySelectorAll("[data-open-context-memory]").forEach(function(btn){ btn.addEventListener("click", function(e){ e.preventDefault(); ui.modal = { type: "context-memory" }; ui.composerMenuOpen = false; render(); }); });
    app.querySelectorAll("[data-open-new-act]").forEach(function(btn){ btn.addEventListener("click", function(e){ e.preventDefault(); ui.modal = { type: "new-act" }; ui.composerMenuOpen = false; render(); }); });
    app.querySelectorAll("[data-open-chat-history]").forEach(function(btn){ btn.addEventListener("click", function(e){ e.preventDefault(); ui.modal = { type: "chat-history" }; ui.chatHistoryExportStatus = ""; ui.chatHistoryExportFullPath = ""; ui.composerMenuOpen = false; render(); }); });
    app.querySelectorAll("[data-composer-new-chat]").forEach(function(btn){ btn.addEventListener("click", function(e){ e.preventDefault(); ui.composerMenuOpen = false; run(async function(){ if (currentMode() === "room") { mergeActionState(await pageAction("new-room-chat", { roomId: boot.activeRoom && boot.activeRoom.id || "" })); ui.tab = "rooms"; } else { mergeActionState(await pageAction("new-chat", { characterId: boot.activeCharacter && boot.activeCharacter.id || "" })); ui.tab = "single"; } await reload(); }); }); });
    app.querySelectorAll("[data-single-continue]").forEach(function(btn){ btn.addEventListener("click", function(e){ e.preventDefault(); ui.composerMenuOpen = false; run(async function(){ await continueSingle(); }); }); });

    ;(function(){
      var f = app.querySelector("[data-single-composer]");
      if (f) { f.addEventListener("submit", function(e){ e.preventDefault(); sendSingle(e.currentTarget); }); bindEnterToSend(f); }
    })();
    ;(function(){
      var f = app.querySelector("[data-room-composer]");
      if (f) { f.addEventListener("submit", function(e){ e.preventDefault(); sendRoom(e.currentTarget); }); bindEnterToSend(f); }
    })();
    var cont = app.querySelector("[data-room-continue]");
    if (cont) cont.addEventListener("click", function(){ if (isRoomGenerating(activeRoomId())) return showError(new Error(roomGenerationText(ui.roomGeneration))); run(async function(){ await runRoomReplyPlan(true, {}); }); });

    app.querySelectorAll("[data-select-character]").forEach(function(btn){
      btn.addEventListener("click", function(e){ e.preventDefault(); e.stopPropagation(); run(async function(){ mergeActionState(await pageAction("select-character", { characterId: btn.dataset.selectCharacter })); ui.tab = "single"; ui.inspector = "character"; ui.characterDetailOpen = false; ui.charMenu = false; render(); }); });
    });
    app.querySelectorAll("[data-character-card]").forEach(function(btn){
      btn.addEventListener("click", function(e){
        e.preventDefault();
        e.stopPropagation();
        var characterId = btn.dataset.characterCard;
        var isActive = boot.activeCharacter && String(boot.activeCharacter.id) === String(characterId);
        if (isActive) {
          var wasOpen = ui.tab === "single" && ui.inspector === "character" && ui.characterDetailOpen;
          ui.tab = "single";
          ui.inspector = "character";
          ui.characterDetailOpen = !wasOpen;
          ui.charMenu = false;
          ui.deleteCharacterConfirmId = "";
          render();
          return;
        }
        run(async function(){
          mergeActionState(await pageAction("select-character", { characterId: characterId }));
          ui.tab = "single";
          ui.inspector = "character";
          ui.characterDetailOpen = false;
          ui.charMenu = false;
          ui.deleteCharacterConfirmId = "";
          render();
        });
      });
    });
    app.querySelectorAll("[data-select-room]").forEach(function(btn){
      btn.addEventListener("click", function(){ run(async function(){ mergeActionState(await pageAction("select-room", { roomId: btn.dataset.selectRoom })); ui.tab = "rooms"; render(); }); });
    });
    app.querySelectorAll("[data-open-user]").forEach(function(openUser){
      openUser.addEventListener("click", function(e){ e.preventDefault(); ui.userDrawerOpen = !ui.userDrawerOpen; ui.charMenu = false; if (ui.inspector === "user") ui.inspector = "character"; render(); });
    });
    var toggleCharMenu = app.querySelector("[data-toggle-character-menu]");
    if (toggleCharMenu) toggleCharMenu.addEventListener("click", function(e){ e.stopPropagation(); ui.charMenu = !ui.charMenu; render(); });
    var newChar = app.querySelector("[data-new-character]");
    if (newChar) newChar.addEventListener("click", function(){ ui.inspector = "newCharacter"; ui.characterDetailOpen = false; ui.charMenu = false; render(); });
    var importPicker = app.querySelector("[data-import-character-picker]");
    var importInput = app.querySelector("[data-character-import-input]");
    if (importPicker && importInput) {
      importPicker.addEventListener("click", function(e){ e.preventDefault(); e.stopPropagation(); ui.charMenu = false; importInput.click(); });
      importInput.addEventListener("change", function(){
        if (!importInput.files || !importInput.files[0]) return;
        run(async function(){
          var fd = new FormData();
          fd.set("cardFile", importInput.files[0]);
          mergeActionState(await pageAction("import-character", fd));
          ui.tab = "single";
          ui.inspector = "character";
          ui.characterDetailOpen = false;
          await reload();
        });
      });
    }

    ;(function(){
      var f = app.querySelector("[data-create-character]");
      if (f) f.addEventListener("submit", function(e){ e.preventDefault(); var fd = new FormData(e.currentTarget); run(async function(){ mergeActionState(await pageAction("create-character", fd)); ui.inspector = "character"; ui.characterDetailOpen = false; ui.tab = "single"; await reload(); }); });
    })();
    ;(function(){
      var f = app.querySelector("[data-import-character]");
      if (f) f.addEventListener("submit", function(e){ e.preventDefault(); var fd = new FormData(e.currentTarget); run(async function(){ mergeActionState(await pageAction("import-character", fd)); ui.modal = null; ui.tab = "single"; ui.inspector = "character"; await reload(); }); });
    })();
    ;(function(){
      var f = app.querySelector("[data-save-character]");
      if (f) f.addEventListener("submit", function(e){ e.preventDefault(); var fd = new FormData(e.currentTarget); if (!fd.get("id") && !fd.get("characterId") && boot.activeCharacter && boot.activeCharacter.id) fd.set("id", boot.activeCharacter.id); run(async function(){ mergeActionState(await pageAction("save-character", fd)); ui.inspector = "character"; await reload(); }); });
    })();
    app.querySelectorAll("[data-toggle-character-export]").forEach(function(btn){
      btn.addEventListener("click", function(e){
        e.preventDefault();
        e.stopPropagation();
        var characterId = btn.dataset.toggleCharacterExport;
        ui.characterExportMenuId = ui.characterExportMenuId === characterId ? "" : characterId;
        ui.characterExportStatus = "";
        ui.charMenu = false;
        render();
      });
    });
    app.querySelectorAll(".character-export-menu").forEach(function(menu){ menu.addEventListener("click", function(e){ e.stopPropagation(); }); });
    app.querySelectorAll("[data-export-character-file]").forEach(function(btn){
      btn.addEventListener("click", async function(e){
        e.preventDefault();
        e.stopPropagation();
        var characterId = btn.dataset.exportCharacterFile;
        var format = btn.dataset.exportFormat || "json";
        var ch = byId(boot.characters || [], characterId) || (boot.activeCharacter && boot.activeCharacter.id === characterId ? boot.activeCharacter : null);
        if (!ch) return showError(new Error("导出失败：角色不存在。"));
        try {
          var res = await fetch(routeUrl("/character-export/save"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ charId: characterId, format: format }) });
          var json = await res.json();
          if (json.ok) {
            ui.characterExportStatus = "已保存到 " + json.path;
          } else {
            ui.characterExportStatus = "导出失败：" + (json.error || "未知错误");
          }
        } catch (error) {
          showError(error);
          return;
        }
        render();
      });
    });
    app.querySelectorAll("[data-delete-character]").forEach(function(btn){
      btn.addEventListener("click", function(e){
        e.preventDefault();
        e.stopPropagation();
        var characterId = btn.dataset.deleteCharacter;
        if (ui.deleteCharacterConfirmId !== characterId) {
          ui.deleteCharacterConfirmId = characterId;
          btn.classList.add("confirm-delete");
          btn.textContent = "确认删除";
          return;
        }
        run(async function(){
          mergeActionState(await pageAction("delete-character", { characterId: characterId }));
          ui.inspector = "character";
          ui.deleteCharacterConfirmId = "";
          if (Object.prototype.hasOwnProperty.call(ui, "characterDetailOpen")) ui.characterDetailOpen = false;
          await reload();
        });
      });
    });
    app.querySelectorAll("[data-confirm-ok]").forEach(function(btn){ btn.addEventListener("click", function(){ if (typeof ui._confirm === "function") ui._confirm(); ui._confirm = null; ui.modal = null; render(); }); });
    app.querySelectorAll("[data-confirm-cancel]").forEach(function(btn){ btn.addEventListener("click", function(){ ui._confirm = null; ui.modal = null; render(); }); });

    ;(function(){
      var f = app.querySelector("[data-create-room]");
      if (f) f.addEventListener("submit", function(e){ e.preventDefault(); var form = e.currentTarget; var fd = new FormData(form); var ids = Array.from(form.querySelectorAll('input[name="member"]:checked')).map(function(x){ return x.value; }); fd.set("memberIds", ids.join(",")); run(async function(){ mergeActionState(await pageAction("create-room", fd)); ui.modal = null; ui.tab = "rooms"; await reload(); }); });
    })();
    ;(function(){
      var f = app.querySelector("[data-rename-room]");
      if (f) f.addEventListener("submit", function(e){ e.preventDefault(); var fd = new FormData(e.currentTarget); run(async function(){ mergeActionState(await pageAction("rename-room", fd)); render(); }); });
    })();
    app.querySelectorAll("[data-delete-room]").forEach(function(btn){ btn.addEventListener("click", function(e){ e.stopPropagation(); confirmAction("删除房间", "删除该房间？", function(){ run(async function(){ mergeActionState(await pageAction("delete-room", { roomId: btn.dataset.deleteRoom })); await reload(); }); }); }); });
    app.querySelectorAll("[data-toggle-room-manage]").forEach(function(btn){ btn.addEventListener("click", function(){ ui.roomManageOpen = !ui.roomManageOpen; if (!ui.roomManageOpen) { ui.roomAddOpen = false; ui.roomRemoveMode = false; ui.deleteRoomConfirmId = ""; } render(); }); });
    app.querySelectorAll("[data-toggle-room-add]").forEach(function(btn){ btn.addEventListener("click", function(){ ui.roomManageOpen = true; ui.roomAddOpen = !ui.roomAddOpen; ui.roomRemoveMode = false; ui.deleteRoomConfirmId = ""; render(); }); });
    app.querySelectorAll("[data-toggle-room-remove]").forEach(function(btn){ btn.addEventListener("click", function(){ ui.roomManageOpen = true; ui.roomRemoveMode = !ui.roomRemoveMode; ui.roomAddOpen = false; ui.deleteRoomConfirmId = ""; render(); }); });
    app.querySelectorAll("[data-delete-room-confirm]").forEach(function(btn){ btn.addEventListener("click", function(e){
      e.preventDefault();
      e.stopPropagation();
      var roomId = btn.dataset.deleteRoomConfirm;
      if (ui.deleteRoomConfirmId !== roomId) {
        ui.deleteRoomConfirmId = roomId;
        btn.classList.add("confirm-delete");
        btn.textContent = "确认删除房间";
        return;
      }
      run(async function(){
        mergeActionState(await pageAction("delete-room", { roomId: roomId }));
        ui.deleteRoomConfirmId = "";
        ui.roomManageOpen = false;
        await reload();
      });
    }); });
    app.querySelectorAll("[data-set-current]").forEach(function(btn){ btn.addEventListener("click", function(){ if (isRoomGenerating(activeRoomId())) return; run(async function(){ mergeActionState(await pageAction("set-room-current-speaker", { roomId: boot.activeRoom && boot.activeRoom.id, speakerId: btn.dataset.setCurrent })); render(); }); }); });
    app.querySelectorAll("[data-set-next]").forEach(function(btn){ btn.addEventListener("click", function(){ if (isRoomGenerating(activeRoomId())) return; run(async function(){ mergeActionState(await pageAction("set-room-next-speaker", { roomId: boot.activeRoom && boot.activeRoom.id, speakerId: btn.dataset.setNext })); render(); }); }); });
    app.querySelectorAll("[data-force-speaker]").forEach(function(btn){ btn.addEventListener("click", function(){ if (isRoomGenerating(activeRoomId())) return showError(new Error(roomGenerationText(ui.roomGeneration))); var speakerId = btn.dataset.forceSpeaker; run(async function(){ mergeActionState(await pageAction("set-room-current-speaker", { roomId: boot.activeRoom && boot.activeRoom.id, speakerId: speakerId })); await runRoomReplyPlan(true, { targetSpeakerId: speakerId }); }); }); });
    app.querySelectorAll("[data-set-room-mode]").forEach(function(btn){ btn.addEventListener("click", function(){ run(async function(){ mergeActionState(await pageAction("update-room-mode", { roomId: boot.activeRoom && boot.activeRoom.id, mode: btn.dataset.setRoomMode })); render(); }); }); });
    ;(function(){
      var f = app.querySelector("[data-add-member]");
      if (f) f.addEventListener("submit", function(e){ e.preventDefault(); var fd = new FormData(e.currentTarget); run(async function(){ mergeActionState(await pageAction("add-room-member", fd)); ui.roomAddOpen = false; ui.roomManageOpen = true; render(); }); });
    })();
    app.querySelectorAll("[data-remove-member]").forEach(function(btn){ btn.addEventListener("click", function(){ run(async function(){ mergeActionState(await pageAction("remove-room-member", { roomId: boot.activeRoom && boot.activeRoom.id, characterId: btn.dataset.removeMember })); ui.roomManageOpen = true; ui.roomRemoveMode = true; render(); }); }); });
    app.querySelectorAll("[data-toggle-mute-member]").forEach(function(btn){ btn.addEventListener("click", function(){
      if (isRoomGenerating(activeRoomId())) return;
      var roomId = boot.activeRoom && boot.activeRoom.id;
      var characterId = btn.dataset.toggleMuteMember;
      if (!roomId || !characterId) return;
      run(async function(){
        var previousMuted = ((boot.activeRoom && boot.activeRoom.mutedMemberIds) || []).slice();
        var muted = new Set(previousMuted.map(String));
        if (muted.has(String(characterId))) muted.delete(String(characterId));
        else muted.add(String(characterId));
        if (boot.activeRoom) boot.activeRoom.mutedMemberIds = Array.from(muted);
        render();
        try {
          mergeActionState(await pageAction("toggle-room-member-muted", { roomId: roomId, characterId: characterId }));
        } catch (error) {
          if (boot.activeRoom && boot.activeRoom.id === roomId) boot.activeRoom.mutedMemberIds = previousMuted;
          throw error;
        }
        render();
      });
    }); });

    app.querySelectorAll("[data-delete-msg]").forEach(function(btn){ btn.addEventListener("click", function(e){ e.preventDefault(); e.stopPropagation(); run(async function(){ mergeActionState(await pageAction("delete-message", {
  chatId: btn.dataset.chatId || "",
  roomId: btn.dataset.roomId || "",
  messageId: btn.dataset.deleteMsg
})); await reload(); }); }); });
    app.querySelectorAll("[data-regenerate-msg]").forEach(function(btn){ btn.addEventListener("click", function(e){ e.preventDefault(); e.stopPropagation(); runSoft(async function(){ if (boot.settings && boot.settings.streamEnabled !== false) await streamSingleRegenerate(btn.dataset.regenerateMsg); else { mergeActionState(await pageAction("regenerate-last", { messageId: btn.dataset.regenerateMsg })); await reload(); } }); }); });
    app.querySelectorAll("[data-room-regenerate]").forEach(function(btn){ btn.addEventListener("click", function(e){ e.preventDefault(); e.stopPropagation(); if (isRoomGenerating(activeRoomId())) return showError(new Error(roomGenerationText(ui.roomGeneration))); runSoft(async function(){ if (boot.settings && boot.settings.streamEnabled !== false) await streamRoomRegenerate(btn.dataset.roomRegenerate); else await regenerateRoom(btn.dataset.roomRegenerate); }); }); });
    app.querySelectorAll("[data-switch-version]").forEach(function(btn){ btn.addEventListener("click", function(){ if (btn.disabled || Number(btn.dataset.versionIdx) < 0) return; var target = currentMessageTarget(); run(async function(){ mergeActionState(await pageAction("switch-version", { chatId: target.type === "single" ? target.chatId : "", roomId: target.type === "room" ? target.roomId : "", messageId: btn.dataset.switchVersion, versionIdx: btn.dataset.versionIdx })); await reload(); }); }); });
    app.querySelectorAll("[data-edit-msg]").forEach(function(btn){ btn.addEventListener("click", function(e){ e.preventDefault(); e.stopPropagation(); ui.editingMessageId = btn.dataset.editMsg; render(); }); });
    var cancelEdit = app.querySelector("[data-cancel-edit]");
    if (cancelEdit) cancelEdit.addEventListener("click", function(){ ui.editingMessageId = ""; render(); });
    ;(function(){
      var f = app.querySelector("[data-edit-message-form]");
      if (f) f.addEventListener("submit", function(e){
        e.preventDefault();
        var fd = new FormData(e.currentTarget);
        run(async function(){
          mergeActionState(await pageAction("edit-message", fd));
          ui.editingMessageId = "";
          await reload();
        });
      });
    })();

    ;(function(){
      var f = app.querySelector("[data-advance-act]");
      if (f) f.addEventListener("submit", function(e){
        e.preventDefault();
        if (ui.busy) return;
        var fd = new FormData(e.currentTarget);
        var actTitle = String(fd.get("actTitle") || "");
        var mode = currentMode();
        var activeId = mode === "room" ? (boot.activeRoom && boot.activeRoom.id) : (boot.activeChat && boot.activeChat.id);
        var pendingText = "—— 正在总结上一幕并开启新篇章… ——";
        ui.pendingActDivider = {
          type: mode,
          id: activeId || "",
          message: {
            id: "pending-act-divider",
            role: "user",
            content: pendingText,
            speakerId: "__narration",
            speakerName: "旁白",
            kind: "act-divider",
            createdAt: new Date().toISOString()
          }
        };
        ui.modal = {
          type: "new-act",
          actTitle: actTitle,
          busy: true,
          status: "正在压缩上一幕并写入篇章分割线，请等待结果返回。"
        };
        render();
        ui.error = "";
        setBusy(true);
        (async function(){
          try {
            mergeActionState(await pageAction("advance-act", fd));
            ui.pendingActDivider = null;
            ui.modal = null;
            await reload();
            scrollDown(true);
          } catch (error) {
            ui.pendingActDivider = null;
            ui.modal = {
              type: "new-act",
              actTitle: actTitle,
              error: error && (error.message || String(error)) || "新篇章开启失败。"
            };
            render();
          } finally {
            ui.busy = false;
            setBusy(false);
          }
        })();
      });
    })();

    ;(function(){
      var f = app.querySelector("[data-save-context-memory]");
      var summarizeBtn = app.querySelector("[data-summarize-context]");
      if (summarizeBtn && f) summarizeBtn.addEventListener("click", function(e){
        e.preventDefault();
        if (ui.busy) return;
        var status = app.querySelector("[data-context-summary-status]");
        var originalText = summarizeBtn.textContent;
        summarizeBtn.textContent = "生成中…";
        summarizeBtn.disabled = true;
        if (status) status.textContent = "正在生成故事概要…";
        run(async function(){
          try {
            var data = await pageAction("summarize-context", new FormData(f));
            mergeActionState(data);
            var payload = (data && data.actionData) || {};
            var target = f.querySelector('textarea[name="storySummary"]');
            if (target && typeof payload.storySummary === "string") target.value = payload.storySummary;
            var boundary = f.querySelector('input[name="summarizedMessageCount"]');
            var payloadStatus = payload.summaryStatus || null;
            if (boundary && typeof payload.splitIndex === "number") boundary.value = String(payload.splitIndex);
            if (boundary && payloadStatus && typeof payloadStatus.summarizedMessageCount === "number") boundary.value = String(payloadStatus.summarizedMessageCount);
            var meter = f.querySelector('[data-context-summary-meter]');
            if (meter && payloadStatus) meter.outerHTML = contextSummaryStatusMarkup(payloadStatus);
            if (status) status.textContent = payload.skipped ? (payload.reason || "没有需要压缩的旧消息。") : "已填入概要，可继续手动微调后保存。";
          } finally {
            summarizeBtn.textContent = originalText;
            summarizeBtn.disabled = false;
          }
        });
      });
      if (f) f.addEventListener("submit", function(e){ e.preventDefault(); var fd = new FormData(e.currentTarget); run(async function(){ mergeActionState(await pageAction("save-context-memory", fd)); ui.modal = null; await reload(); }); });
    })();
    ;(function(){
      var bookForm = app.querySelector("[data-world-book-book-form]");
      if (bookForm) bookForm.addEventListener("submit", function(e){
        e.preventDefault();
        var fd = new FormData(e.currentTarget);
        var selectedId = fd.get("bookId") || selectedWorldBookId();
        run(async function(){
          mergeActionState(await pageAction("save-world-book-book", fd));
          await reload();
          ui.deleteWorldBookConfirmId = "";
          ui.modal = { type: "world-book", view: selectedId ? "book" : "library", selectedBookId: selectedId || selectedWorldBookId() };
          render();
        });
      });
      var entryForm = app.querySelector("[data-world-book-form]");
      if (entryForm) entryForm.addEventListener("submit", function(e){
        e.preventDefault();
        var fd = new FormData(e.currentTarget);
        var selectedId = fd.get("bookId") || selectedWorldBookId();
        run(async function(){
          mergeActionState(await pageAction("save-world-book-entry", fd));
          ui.deleteWorldBookConfirmId = "";
          await reload();
          ui.modal = { type: "world-book", view: "book", selectedBookId: selectedId };
          render();
        });
      });
    })();
    app.querySelectorAll("[data-select-world-book]").forEach(function(btn){ btn.addEventListener("click", function(e){ e.preventDefault(); ui.deleteWorldBookConfirmId = ""; ui.modal = { type: "world-book", view: "book", selectedBookId: btn.dataset.selectWorldBook }; render(); }); });
    app.querySelectorAll("[data-toggle-loaded-world-book]").forEach(function(btn){ btn.addEventListener("click", function(e){
      e.preventDefault();
      e.stopPropagation();
      var id = btn.dataset.toggleLoadedWorldBook;
      if (!id) return;
      runSoft(async function(){
        mergeActionState(await pageAction("toggle-loaded-world-book", { bookId: id }));
        if (ui.modal && ui.modal.type === "world-book") ui.modal = Object.assign({}, ui.modal, { selectedBookId: id });
        render();
      });
    }); });
    app.querySelectorAll("[data-edit-world-book-book]").forEach(function(btn){ btn.addEventListener("click", function(e){ e.preventDefault(); var id = btn.dataset.editWorldBookBook; ui.deleteWorldBookConfirmId = ""; ui.modal = { type: "world-book", view: "book", selectedBookId: id, editBookId: id }; render(); }); });
    app.querySelectorAll("[data-delete-world-book-book]").forEach(function(btn){ btn.addEventListener("click", function(e){
      e.preventDefault();
      var id = btn.dataset.deleteWorldBookBook;
      if (ui.deleteWorldBookConfirmId !== id) {
        ui.deleteWorldBookConfirmId = id;
        app.querySelectorAll("[data-delete-world-book-book].confirm-delete, [data-delete-world-book-entry].confirm-delete").forEach(function(node){
          node.classList.remove("confirm-delete");
          node.textContent = "删除";
        });
        btn.classList.add("confirm-delete");
        btn.textContent = "确认删除";
        return;
      }
      run(async function(){ mergeActionState(await pageAction("delete-world-book-book", { bookId: id })); ui.deleteWorldBookConfirmId = ""; await reload(); ui.modal = { type: "world-book", view: "library" }; render(); });
    }); });
    app.querySelectorAll("[data-edit-world-book-entry]").forEach(function(btn){ btn.addEventListener("click", function(e){ e.preventDefault(); var entry = worldBookEntryById(btn.dataset.editWorldBookEntry); ui.deleteWorldBookConfirmId = ""; ui.modal = { type: "world-book", view: "book", selectedBookId: entry && entry.bookId || selectedWorldBookId(), editId: btn.dataset.editWorldBookEntry }; render(); }); });
    app.querySelectorAll("[data-toggle-world-book-entry]").forEach(function(btn){ btn.addEventListener("click", function(e){ e.preventDefault(); var entry = worldBookEntryById(btn.dataset.toggleWorldBookEntry); var selectedId = entry && entry.bookId || selectedWorldBookId(); run(async function(){ mergeActionState(await pageAction("toggle-world-book-entry", { entryId: btn.dataset.toggleWorldBookEntry })); await reload(); ui.modal = { type: "world-book", view: "book", selectedBookId: selectedId }; render(); }); }); });
    app.querySelectorAll("[data-delete-world-book-entry]").forEach(function(btn){ btn.addEventListener("click", function(e){
      e.preventDefault();
      var id = btn.dataset.deleteWorldBookEntry;
      var entry = worldBookEntryById(id);
      var selectedId = entry && entry.bookId || selectedWorldBookId();
      if (ui.deleteWorldBookConfirmId !== id) {
        ui.deleteWorldBookConfirmId = id;
        app.querySelectorAll("[data-delete-world-book-book].confirm-delete, [data-delete-world-book-entry].confirm-delete").forEach(function(node){
          node.classList.remove("confirm-delete");
          node.textContent = "删除";
        });
        btn.classList.add("confirm-delete");
        btn.textContent = "确认";
        return;
      }
      run(async function(){ mergeActionState(await pageAction("delete-world-book-entry", { entryId: id })); ui.deleteWorldBookConfirmId = ""; await reload(); ui.modal = { type: "world-book", view: "book", selectedBookId: selectedId }; render(); });
    }); });
    var cancelWorldBookEdit = app.querySelector("[data-cancel-world-book-edit]");
    if (cancelWorldBookEdit) cancelWorldBookEdit.addEventListener("click", function(){ ui.modal = { type: "world-book", view: "book", selectedBookId: selectedWorldBookId() }; render(); });
    var cancelWorldBookBookEdit = app.querySelector("[data-cancel-world-book-book-edit]");
    if (cancelWorldBookBookEdit) cancelWorldBookBookEdit.addEventListener("click", function(){ ui.modal = { type: "world-book", view: worldBookById(selectedWorldBookId()) ? "book" : "library", selectedBookId: selectedWorldBookId() }; render(); });
    ;(function(){
      var f = app.querySelector("[data-world-book-assist-form]");
      if (f) f.addEventListener("submit", function(e){
        e.preventDefault();
        var fd = new FormData(e.currentTarget);
        run(async function(){
          var data = await pageAction("draft-world-book-from-text", fd);
          mergeActionState(data);
          var draft = data.actionData && data.actionData.worldBookDraft;
          ui.modal = {
            type: "world-book",
            view: "assist",
            selectedBookId: (draft && draft.book && draft.book.id) || String(fd.get("bookId") || selectedWorldBookId()),
            worldBookDraft: draft,
            assistSourceText: String(fd.get("sourceText") || "")
          };
          render();
        });
      });
    })();
    ;(function(){
      var btn = app.querySelector("[data-save-world-book-draft]");
      if (btn) btn.addEventListener("click", function(e){
        e.preventDefault();
        var modal = ui.modal || {};
        if (!modal.worldBookDraft) return;
        run(async function(){
          var fd = new FormData();
          fd.set("draftJson", JSON.stringify(modal.worldBookDraft));
          if (modal.worldBookDraft.book && modal.worldBookDraft.book.id) fd.set("bookId", modal.worldBookDraft.book.id);
          fd.set("loadAfterSave", "0");
          var data = await pageAction("save-world-book-draft", fd);
          mergeActionState(data);
          var saved = data.actionData && data.actionData.worldBookDraftSaved;
          ui.modal = { type: "world-book", view: "book", selectedBookId: saved && saved.book && saved.book.id || selectedWorldBookId() };
          render();
        });
      });
    })();
    ;(function(){
      var btn = app.querySelector("[data-clear-world-book-draft]");
      if (btn) btn.addEventListener("click", function(e){ e.preventDefault(); ui.modal = { type: "world-book", view: "assist", selectedBookId: selectedWorldBookId() }; render(); });
    })();

    app.querySelectorAll("[data-world-book-back-library]").forEach(function(btn){ btn.addEventListener("click", function(e){ e.preventDefault(); ui.deleteWorldBookConfirmId = ""; ui.modal = { type: "world-book", view: "library", selectedBookId: selectedWorldBookId() }; render(); }); });
    app.querySelectorAll("[data-new-world-book-book]").forEach(function(btn){ btn.addEventListener("click", function(e){ e.preventDefault(); ui.deleteWorldBookConfirmId = ""; ui.modal = { type: "world-book", view: "new-book", selectedBookId: selectedWorldBookId() }; render(); }); });
    app.querySelectorAll("[data-new-world-book-entry]").forEach(function(btn){ btn.addEventListener("click", function(e){ e.preventDefault(); ui.deleteWorldBookConfirmId = ""; ui.modal = { type: "world-book", view: "book", selectedBookId: selectedWorldBookId(), newEntry: true }; render(); }); });
    app.querySelectorAll("[data-open-world-book-assist]").forEach(function(btn){ btn.addEventListener("click", function(e){ e.preventDefault(); ui.modal = { type: "world-book", view: "assist", selectedBookId: selectedWorldBookId() }; render(); }); });
    app.querySelectorAll("[data-export-world-book-book]").forEach(function(btn){ btn.addEventListener("click", function(e){
      e.preventDefault();
      var bookId = btn.dataset.exportWorldBookBook;
      var book = worldBookById(bookId);
      if (!book) return;
      run(async function(){
        var res = await fetch(routeUrl("/world-book-export/save"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookId: bookId }) });
        var json = await res.json();
        if (json.ok) {
          ui.worldBookExportStatus = "已保存到 " + json.path;
        } else {
          ui.worldBookExportStatus = "导出失败：" + (json.error || "未知错误");
        }
        render();
      });
    }); });

    ;(function(){
      var btn = app.querySelector("[data-export-world-book-all]");
      if (btn) btn.addEventListener("click", function(e){
        e.preventDefault();
        run(async function(){
          var res = await fetch(routeUrl("/world-book-export/save"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookId: "" }) });
          var json = await res.json();
          if (json.ok) {
            ui.worldBookExportStatus = "已保存全库到 " + json.path;
          } else {
            ui.worldBookExportStatus = "导出失败：" + (json.error || "未知错误");
          }
          render();
        });
      });
    })();
    ;(function(){
      var btn = app.querySelector("[data-import-world-book]");
      var input = app.querySelector("[data-world-book-import-input]");
      if (btn && input) {
        btn.addEventListener("click", function(e){ e.preventDefault(); input.click(); });
        input.addEventListener("change", function(){
          if (!input.files || !input.files[0]) return;
          run(async function(){
            var fd = new FormData();
            fd.set("worldBookJson", await readTextFile(input.files[0]));
            fd.set("loadAfterImport", "0");
            var data = await pageAction("import-world-book", fd);
            mergeActionState(data);
            input.value = "";
            var imported = data.actionData && data.actionData.worldBookImportResult;
            var firstBook = imported && imported.importedBooks && imported.importedBooks[0];
            ui.modal = { type: "world-book", view: "library", selectedBookId: firstBook && firstBook.id || selectedWorldBookId() };
            render();
          });
        });
      }
    })();

    app.querySelectorAll("[data-select-room-chat]").forEach(function(btn){ btn.addEventListener("click", function(e){ e.preventDefault(); run(async function(){ mergeActionState(await pageAction("select-room-chat", { roomId: boot.activeRoom && boot.activeRoom.id || "", roomChatId: btn.dataset.selectRoomChat })); ui.modal = null; ui.tab = "rooms"; await reload(); }); }); });
    app.querySelectorAll("[data-select-chat-history]").forEach(function(btn){ btn.addEventListener("click", function(e){ e.preventDefault(); run(async function(){ mergeActionState(await pageAction("select-chat", { chatId: btn.dataset.selectChatHistory })); ui.modal = null; ui.tab = "single"; await reload(); }); }); });
    app.querySelectorAll("[data-delete-chat-history]").forEach(function(btn){ btn.addEventListener("click", function(e){ e.preventDefault(); e.stopPropagation(); run(async function(){ mergeActionState(await pageAction("delete-chat", { chatId: btn.dataset.deleteChatHistory })); await reload(); ui.modal = { type: "chat-history" }; render(); }); }); });
    ;(function(){
      var all = app.querySelector("[data-history-select-all]");
      if (all) all.addEventListener("change", function(){ app.querySelectorAll("[data-history-chat-check]").forEach(function(cb){ cb.checked = all.checked; }); });
    })();
    ;(function(){
      var btn = app.querySelector("[data-export-selected-chats]");
      if (btn) btn.addEventListener("click", function(){
        var ids = Array.from(app.querySelectorAll("[data-history-chat-check]:checked")).map(function(cb){ return cb.value; });
        if (!ids.length && boot.activeChat) ids = [boot.activeChat.id];
        if (!ids.length) { ui.chatHistoryExportStatus = "请选择要导出的聊天记录。"; render(); return; }
        run(async function(){
          var res = await fetch(routeUrl("/chat-export/save"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chatIds: ids }) });
          var json = await res.json();
          if (json.ok) {
            ui.chatHistoryExportStatus = "已保存到 " + (json.fileName || "导出目录");
            ui.chatHistoryExportFullPath = json.path;
          } else {
            ui.chatHistoryExportStatus = "导出失败：" + (json.error || "未知错误");
          }
          render();
        });
      });
    })();
    ;(function(){
      var btn = app.querySelector("[data-delete-selected-chats]");
      if (btn) btn.addEventListener("click", function(){ run(async function(){ var ids = Array.from(app.querySelectorAll("[data-history-chat-check]:checked")).map(function(cb){ return cb.value; }); for (var i = 0; i < ids.length; i++) await pageAction("delete-chat", { chatId: ids[i] }); await reload(); ui.modal = { type: "chat-history" }; render(); }); });
    })();
    ;(function(){
      var btn = app.querySelector("[data-import-chat-history]");
      var input = app.querySelector("[data-chat-history-import-input]");
      if (btn && input) {
        btn.addEventListener("click", function(e){ e.preventDefault(); input.click(); });
        input.addEventListener("change", function(){
          if (!input.files || !input.files[0]) return;
          run(async function(){
            var data = await pageAction("import-chat", { chatJson: await readTextFile(input.files[0]) });
            mergeActionState(data);
            input.value = "";
            var result = data.actionData && data.actionData.importResult;
            var count = result && Number(result.count) || 0;
            ui.chatHistoryExportStatus = count ? ("已导入 " + count + " 条聊天记录。") : "导入完成。";
            ui.chatHistoryExportFullPath = "";
            ui.modal = { type: "chat-history" };
            ui.tab = "single";
            await reload();
          });
        });
      }
    })();
    ;(function(){
      var btn = app.querySelector("[data-export-room-history]");
      if (btn) btn.addEventListener("click", function(){
        if (!boot.activeRoom) { ui.chatHistoryExportStatus = "请先选择房间。"; render(); return; }
        run(async function(){
          var res = await fetch(routeUrl("/room-export/save"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ roomId: boot.activeRoom.id }) });
          var json = await res.json();
          if (json.ok) {
            ui.chatHistoryExportStatus = "已保存到 " + (json.fileName || "导出目录");
            ui.chatHistoryExportFullPath = json.path;
          } else {
            ui.chatHistoryExportStatus = "导出失败：" + (json.error || "未知错误");
          }
          render();
        });
      });
    })();
    ;(function(){
      var btn = app.querySelector("[data-new-room-chat]");
      if (btn) btn.addEventListener("click", function(){ run(async function(){ mergeActionState(await pageAction("new-room-chat", { roomId: boot.activeRoom && boot.activeRoom.id || "" })); ui.modal = null; await reload(); }); });
    })();
    ;(function(){
      var btn = app.querySelector("[data-import-room-history]");
      var input = app.querySelector("[data-room-history-import-input]");
      if (btn && input) {
        btn.addEventListener("click", function(e){ e.preventDefault(); input.click(); });
        input.addEventListener("change", function(){ if (!input.files || !input.files[0]) return; run(async function(){ mergeActionState(await pageAction("import-room-messages", { roomId: boot.activeRoom && boot.activeRoom.id || "", roomJson: await readTextFile(input.files[0]) })); input.value = ""; ui.modal = null; await reload(); }); });
      }
    })();

    app.querySelectorAll("[data-set-ui-theme]").forEach(function(btn){
      btn.addEventListener("click", function(e){
        e.preventDefault();
        var theme = normalizeUiTheme(btn.dataset.setUiTheme);
        ui.pendingTheme = theme;
        setBootTheme(theme);
        render();
        (async function(){
          try {
            var data = await pageAction("save-ui-theme", { uiTheme: theme });
            mergeActionState(data);
            var savedTheme = normalizeUiTheme((data.actionData && data.actionData.uiTheme) || theme);
            ui.pendingTheme = "";
            setBootTheme(savedTheme);
            render();
          } catch (error) {
            ui.pendingTheme = "";
            showError(error);
            await reload();
          }
        })();
      });
    });
    app.querySelectorAll("[data-toggle-stream]").forEach(function(btn){ btn.addEventListener("click", function(){
      run(async function(){
        mergeActionState(await pageAction("save-settings", { streamEnabled: btn.dataset.toggleStream === "1" ? "1" : "0" }));
        render();
      });
    }); });
    ;(function(){
      app.querySelectorAll("[data-model-preset-select]").forEach(function(select){
        var form = select.closest("form");
        if (!form) return;
        select.addEventListener("change", function(){
          var preset = MODEL_MODE_PRESETS[select.value];
          if (!preset) return;
          Object.keys(preset).forEach(function(name){
            var input = form.querySelector('[name="' + name + '"]');
            if (input) input.value = preset[name];
          });
        });
        form.querySelectorAll("[data-model-preset-value]").forEach(function(input){
          input.addEventListener("input", function(){ select.value = "custom"; });
        });
      });
    })();
    ;(function(){
      app.querySelectorAll("[data-save-settings]").forEach(function(f){
        f.addEventListener("submit", function(e){
          e.preventDefault();
          e.stopPropagation();
          captureModelSettingsForm(e.currentTarget);
          var fd = new FormData(e.currentTarget);
          run(async function(){
            mergeActionState(await pageAction("save-settings", fd));
            ui.modelDraft = null;
            ui.modal = null;
            await reload();
          });
        });
      });
    })();
    ;(function(){
      var f = app.querySelector("[data-save-user]");
      if (f) f.addEventListener("submit", function(e){ e.preventDefault(); var fd = new FormData(e.currentTarget); run(async function(){ mergeActionState(await pageAction("save-user-profile", fd)); ui.userDrawerOpen = true; await reload(); ui.userDrawerOpen = true; }); });
    })();
    ;(function(){
      var btn = app.querySelector("[data-test-model]");
      if (btn) btn.addEventListener("click", function(e){
        e.preventDefault();
        e.stopPropagation();
        var f = e.currentTarget.closest("form");
        if (!f) return;
        captureModelSettingsForm(f);
        var fd = new FormData(f);
        run(async function(){
          ui.modelTestStatus = "testing";
          ui.modelTestMessage = "正在测试连接…";
          render();
          try {
            var data = await pageAction("test-model", fd);
            ui.modelTestStatus = "ok";
            ui.modelTestMessage = (data && data.actionData && data.actionData.message) || "连接成功。";
          } catch (error) {
            ui.modelTestStatus = "fail";
            ui.modelTestMessage = error && (error.message || String(error)) || "连接失败。";
          }
          render();
        });
      });
    })();
    ;(function(){
      var btn = app.querySelector("[data-refresh-models]");
      if (btn) btn.addEventListener("click", function(e){
        e.preventDefault();
        e.stopPropagation();
        var f = e.currentTarget.closest("form");
        if (!f) return;
        captureModelSettingsForm(f);
        var fd = new FormData(f);
        run(async function(){
          ui.modelTestStatus = "testing";
          ui.modelTestMessage = "正在刷新模型列表…";
          render();
          try {
            var data = await pageAction("refresh-models", fd);
            mergeActionState(data);
            ui.modelTestStatus = "ok";
            ui.modelTestMessage = (data.actionData && data.actionData.text) || "模型列表已刷新。";
            if (ui.modelDraft) ui.modelDraft.apiKey = "";
            ui.modal = { type: "model" };
            render();
          } catch (error) {
            ui.modelTestStatus = "fail";
            ui.modelTestMessage = error && (error.message || String(error)) || "刷新失败。";
            render();
          }
        });
      });
    })();

    app.querySelectorAll("[data-toggle-dialogue-rule]").forEach(function(btn){ btn.addEventListener("click", function(e){
      e.preventDefault();
      e.stopPropagation();
      var id = btn.dataset.toggleDialogueRule;
      btn.classList.toggle("on");
      runSoft(async function(){
        mergeActionState(await pageAction("toggle-dialogue-rule", { ruleId: id }));
        var rule = ((boot.settings && boot.settings.dialogueRules) || []).find(function(r){ return String(r.id) === String(id); });
        if (rule) btn.classList.toggle("on", rule.enabled !== false);
      });
    }); });
    app.querySelectorAll("[data-delete-dialogue-rule]").forEach(function(btn){ btn.addEventListener("click", function(){ run(async function(){ mergeActionState(await pageAction("delete-dialogue-rule", { ruleId: btn.dataset.deleteDialogueRule })); await reload(); }); }); });
    app.querySelectorAll("[data-edit-dialogue-rule]").forEach(function(btn){ btn.addEventListener("click", function(){ ui.modal = { type: "dialogue-rule", id: btn.dataset.editDialogueRule }; render(); }); });
    var openDialogue = app.querySelector("[data-open-dialogue-rule]");
    if (openDialogue) openDialogue.addEventListener("click", function(){ ui.modal = { type: "dialogue-rule", id: "new" }; render(); });
    var openDialogueImport = app.querySelector("[data-open-dialogue-import]");
    var dialogueImportInput = app.querySelector("[data-dialogue-import-input]");
    if (openDialogueImport && dialogueImportInput) {
      openDialogueImport.addEventListener("click", function(e){ e.preventDefault(); dialogueImportInput.click(); });
      dialogueImportInput.addEventListener("change", function(){
        if (!dialogueImportInput.files || !dialogueImportInput.files[0]) return;
        run(async function(){
          var fd = new FormData();
          fd.set("rulesJson", await readTextFile(dialogueImportInput.files[0]));
          mergeActionState(await pageAction("import-dialogue-rules", fd));
          dialogueImportInput.value = "";
          await reload();
        });
      });
    }
    ;(function(){
      var f = app.querySelector("[data-dialogue-rule-form]");
      if (f) f.addEventListener("submit", function(e){ e.preventDefault(); var fd = new FormData(e.currentTarget); var action = fd.get("ruleId") ? "update-dialogue-rule" : "add-dialogue-rule"; run(async function(){ mergeActionState(await pageAction(action, fd)); ui.modal = null; await reload(); }); });
    })();

    app.querySelectorAll("[data-toggle-regex-rule]").forEach(function(btn){ btn.addEventListener("click", function(e){
      e.preventDefault();
      e.stopPropagation();
      var id = btn.dataset.toggleRegexRule;
      btn.classList.toggle("on");
      runSoft(async function(){
        mergeActionState(await pageAction("toggle-regex-rule", { ruleId: id }));
        var rule = ((boot.settings && boot.settings.regexRules) || []).find(function(r){ return String(r.id) === String(id); });
        if (rule) btn.classList.toggle("on", rule.enabled !== false);
      });
    }); });
    app.querySelectorAll("[data-delete-regex-rule]").forEach(function(btn){ btn.addEventListener("click", function(){ run(async function(){ mergeActionState(await pageAction("delete-regex-rule", { ruleId: btn.dataset.deleteRegexRule })); await reload(); }); }); });
    app.querySelectorAll("[data-edit-regex-rule]").forEach(function(btn){ btn.addEventListener("click", function(){ ui.modal = { type: "regex-rule", id: btn.dataset.editRegexRule }; render(); }); });
    var openRegex = app.querySelector("[data-open-regex-rule]");
    if (openRegex) openRegex.addEventListener("click", function(){ ui.modal = { type: "regex-rule", id: "new" }; render(); });
    var openRegexImport = app.querySelector("[data-open-regex-import]");
    var regexImportInput = app.querySelector("[data-regex-import-input]");
    if (openRegexImport && regexImportInput) {
      openRegexImport.addEventListener("click", function(e){ e.preventDefault(); regexImportInput.click(); });
      regexImportInput.addEventListener("change", function(){
        if (!regexImportInput.files || !regexImportInput.files[0]) return;
        run(async function(){
          var fd = new FormData();
          fd.set("rulesJson", await readTextFile(regexImportInput.files[0]));
          mergeActionState(await pageAction("import-regex-rules", fd));
          regexImportInput.value = "";
          await reload();
        });
      });
    }
    ;(function(){
      var f = app.querySelector("[data-regex-rule-form]");
      if (f) {
        bindRegexRulePreview(f);
        f.addEventListener("submit", function(e){ e.preventDefault(); var fd = new FormData(e.currentTarget); var action = fd.get("ruleId") ? "update-regex-rule" : "add-regex-rule"; run(async function(){ mergeActionState(await pageAction(action, fd)); ui.modal = null; await reload(); }); });
      }
    })();

    var menu = app.querySelector(".plus-menu");
    if (menu) menu.addEventListener("click", function(e){ e.stopPropagation(); });
    document.onclick = function(e){
      var target = e && e.target;
      var changed = false;
      if (ui.charMenu) { ui.charMenu = false; changed = true; }
      if (ui.composerMenuOpen && !(target && target.closest && target.closest(".composer-tools"))) {
        ui.composerMenuOpen = false;
        changed = true;
      }
      if (changed) render();
    };
  }

  window.addEventListener("resize", function(){ applyDensity(); }, { passive: true });
  applyDensity();
  render();
})();
