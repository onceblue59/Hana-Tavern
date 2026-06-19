// Asset serving routes: avatars, backgrounds

const { readSettings, paths } = await import("../lib/store.js");
const { getCharacter } = await import("../lib/characters.js");
const { getChat } = await import("../lib/chats.js");
const { characterExportJsonBuffer, characterExportPngBuffer, safeExportFileName } = await import("../lib/character-export.js");
const { getRoom } = await import("../lib/rooms.js");
const { getWorldBookBook, listWorldBookEntries, listWorldBooks } = await import("../lib/world-book.js");
const { readFile, mkdir, writeFile } = await import("node:fs/promises");
const { basename, join, dirname } = await import("node:path");
const { readAvatarDataUri, imageContentType } = await import("./page-data.js");

function worldBookExportJsonBuffer(books = [], entries = []) {
  return Buffer.from(JSON.stringify({
    kind: "HanaWorldBookExport",
    version: 1,
    exportedAt: new Date().toISOString(),
    books,
    entries
  }, null, 2), "utf8");
}

function exportStamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

function chatExportJsonBuffer(chats = []) {
  return Buffer.from(JSON.stringify({
    kind: "HanaChatExport",
    version: 1,
    exportedAt: new Date().toISOString(),
    chats
  }, null, 2), "utf8");
}

function roomMessagesExportJsonBuffer(room = {}) {
  return Buffer.from(JSON.stringify({
    kind: "HanaRoomMessagesExport",
    version: 1,
    exportedAt: new Date().toISOString(),
    room,
    messages: Array.isArray(room.messages) ? room.messages : []
  }, null, 2), "utf8");
}

async function writeExportFile(ctx, fileName, buffer) {
  const exportDir = join(paths(ctx).root, "exports");
  await mkdir(exportDir, { recursive: true });
  const filePath = join(exportDir, fileName);
  await writeFile(filePath, buffer);
  return filePath;
}

export default function registerAssetRoutes(app, ctx = {}) {

  app.get("/avatar/user", async (c) => {
    const settings = await readSettings(ctx);
    if (!settings.userAvatarPath) return c.body(null, 404);
    const p = join(paths(ctx).assets, settings.userAvatarPath);
    try {
      const buf = await readFile(p);
      return new Response(buf, { status: 200, headers: { "Content-Type": imageContentType(p), "Cache-Control": "no-store" } });
    } catch { return c.body(null, 404); }
  });

  app.get("/avatar/:charId", async (c) => {
    const charId = c.req.param("charId");
    const char = await getCharacter(charId, ctx);
    if (!char?.avatarPath) return c.body(null, 404);
    const p = join(paths(ctx).assets, "characters", charId, basename(char.avatarPath));
    try {
      const buf = await readFile(p);
      return new Response(new Uint8Array(buf), { status: 200, headers: { "Content-Type": imageContentType(p), "Cache-Control": "no-store" } });
    } catch (e) { return c.json({ error: e?.message, path: p, charId, avatarPath: char.avatarPath }, 404); }
  });

  app.get("/background/:charId", async (c) => {
    const charId = c.req.param("charId");
    const char = await getCharacter(charId, ctx);
    if (!char?.backgroundPath) return c.body(null, 404);
    const p = join(paths(ctx).assets, "characters", charId, basename(char.backgroundPath));
    try {
      const buf = await readFile(p);
      return new Response(new Uint8Array(buf), { status: 200, headers: { "Content-Type": imageContentType(p), "Cache-Control": "no-store" } });
    } catch (e) { return c.body(null, 404); }
  });

  app.post("/character-export/save", async (c) => {
    try {
      const body = await c.req.json();
      const charId = body?.charId || "";
      const format = String(body?.format || "json").toLowerCase();
      if (format !== "json" && format !== "png") return c.json({ ok: false, error: "不支持的导出格式" }, 400);
      const character = await getCharacter(charId, ctx);
      if (!character) return c.json({ ok: false, error: "角色不存在" }, 404);
      const safeName = safeExportFileName(character.name || character.id, "character");
      const fileName = `${safeName}.${format}`;
      const buf = format === "png"
        ? await characterExportPngBuffer(character, ctx)
        : characterExportJsonBuffer(character);
      const exportDir = join(paths(ctx).root, "exports");
      await mkdir(exportDir, { recursive: true });
      const filePath = join(exportDir, fileName);
      await writeFile(filePath, buf);
      ctx.log?.info?.("[tavern] character export saved", filePath);
      return c.json({ ok: true, path: filePath, fileName });
    } catch (error) {
      ctx.log?.error?.("[tavern] character export save failed", error?.stack || error?.message || String(error));
      return c.json({ ok: false, error: String(error?.message || error) }, 500);
    }
  });

  app.get("/character-export/:charId/:format", async (c) => {
    const charId = c.req.param("charId");
    const format = String(c.req.param("format") || "json").toLowerCase();
    if (format !== "json" && format !== "png") return c.body("Unsupported export format", 400);
    const character = await getCharacter(charId, ctx);
    if (!character) return c.body("Character not found", 404);
    const safeName = safeExportFileName(character.name || character.id, "character");
    const fileName = `${safeName}.${format}`;
    try {
      const body = format === "png"
        ? await characterExportPngBuffer(character, ctx)
        : characterExportJsonBuffer(character);
      return new Response(new Uint8Array(body), {
        status: 200,
        headers: {
          "Content-Type": format === "png" ? "image/png" : "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="${encodeURIComponent(fileName)}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
          "Cache-Control": "no-store"
        }
      });
    } catch (error) {
      ctx.log?.error?.("[tavern] character export failed", error?.stack || error?.message || String(error));
      return c.body("Character export failed", 500);
    }
  });

  app.post("/chat-export/save", async (c) => {
    try {
      const body = await c.req.json();
      const rawIds = Array.isArray(body?.chatIds) ? body.chatIds : [body?.chatId];
      const chatIds = [...new Set(rawIds.map((id) => String(id || "").trim()).filter(Boolean))];
      if (!chatIds.length) return c.json({ ok: false, error: "请选择要导出的聊天记录" }, 400);
      const chats = [];
      for (const chatId of chatIds) {
        const chat = await getChat(chatId, ctx);
        if (chat) chats.push(chat);
      }
      if (!chats.length) return c.json({ ok: false, error: "未找到可导出的聊天记录" }, 404);
      const names = [...new Set(chats.map(c => c.characterName).filter(Boolean))];
      const nameString = names.length ? safeExportFileName(names.join("-"), "chat") : `${chats.length}条`;
      const fileName = chats.length === 1
        ? `hana-chat-${safeExportFileName(chats[0].title || chats[0].characterName || chats[0].id, "chat")}.json`
        : `hana-chat-${nameString}-${chats.length}条-${exportStamp()}.json`;
      const filePath = await writeExportFile(ctx, fileName, chatExportJsonBuffer(chats));
      ctx.log?.info?.("[tavern] chat export saved", filePath);
      return c.json({ ok: true, path: filePath, fileName, count: chats.length });
    } catch (error) {
      ctx.log?.error?.("[tavern] chat export save failed", error?.stack || error?.message || String(error));
      return c.json({ ok: false, error: String(error?.message || error) }, 500);
    }
  });

  app.post("/room-export/save", async (c) => {
    try {
      const body = await c.req.json();
      const roomId = String(body?.roomId || "").trim();
      if (!roomId) return c.json({ ok: false, error: "参数不完整：roomId" }, 400);
      const room = await getRoom(roomId, ctx);
      if (!room) return c.json({ ok: false, error: "房间不存在" }, 404);
      const fileName = `hana-room-${safeExportFileName(room.name || room.title || room.id, "room")}.json`;
      const filePath = await writeExportFile(ctx, fileName, roomMessagesExportJsonBuffer(room));
      ctx.log?.info?.("[tavern] room export saved", filePath);
      return c.json({ ok: true, path: filePath, fileName, count: Array.isArray(room.messages) ? room.messages.length : 0 });
    } catch (error) {
      ctx.log?.error?.("[tavern] room export save failed", error?.stack || error?.message || String(error));
      return c.json({ ok: false, error: String(error?.message || error) }, 500);
    }
  });

  app.post("/world-book-export/save", async (c) => {
    try {
      const body = await c.req.json();
      const bookId = body?.bookId || "";
      let books;
      let entries;
      let fileName;
      if (!bookId) {
        books = await listWorldBooks(ctx);
        entries = await listWorldBookEntries(ctx);
        fileName = "hana-world-book-export.json";
      } else {
        const book = await getWorldBookBook(bookId, ctx);
        if (!book) return c.json({ ok: false, error: "世界书不存在" }, 404);
        books = [book];
        entries = await listWorldBookEntries(ctx, { bookId });
        const safeName = safeExportFileName(book.name || book.id, "world-book");
        fileName = `hana-world-book-${safeName}.json`;
      }
      const buf = worldBookExportJsonBuffer(books, entries);
      const exportDir = join(paths(ctx).root, "exports");
      await mkdir(exportDir, { recursive: true });
      const filePath = join(exportDir, fileName);
      await writeFile(filePath, buf);
      ctx.log?.info?.("[tavern] world book export saved", filePath);
      return c.json({ ok: true, path: filePath, fileName });
    } catch (error) {
      ctx.log?.error?.("[tavern] world book export save failed", error?.stack || error?.message || String(error));
      return c.json({ ok: false, error: String(error?.message || error) }, 500);
    }
  });

  app.get("/world-book-export/:scope", async (c) => {
    const scope = String(c.req.param("scope") || "all");
    try {
      let books;
      let entries;
      let fileName;
      if (scope === "all") {
        books = await listWorldBooks(ctx);
        entries = await listWorldBookEntries(ctx);
        fileName = "hana-world-book-export.json";
      } else {
        const book = await getWorldBookBook(scope, ctx);
        if (!book) return c.body("World book not found", 404);
        books = [book];
        entries = await listWorldBookEntries(ctx, { bookId: scope });
        const safeName = safeExportFileName(book.name || book.id, "world-book");
        fileName = `hana-world-book-${safeName}.json`;
      }
      const body = worldBookExportJsonBuffer(books, entries);
      return new Response(new Uint8Array(body), {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="${encodeURIComponent(fileName)}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
          "Cache-Control": "no-store"
        }
      });
    } catch (error) {
      ctx.log?.error?.("[tavern] world book export failed", error?.stack || error?.message || String(error));
      return c.body("World book export failed", 500);
    }
  });

  app.get("/room-background/:roomId", async (c) => {
    const roomId = c.req.param("roomId");
    const room = await getRoom(roomId, ctx);
    if (!room?.ambientBackgroundPath) return c.body(null, 404);
    const p = join(paths(ctx).assets, "rooms", roomId, basename(room.ambientBackgroundPath));
    try {
      const buf = await readFile(p);
      return new Response(new Uint8Array(buf), { status: 200, headers: { "Content-Type": imageContentType(p), "Cache-Control": "no-store" } });
    } catch (e) { return c.body(null, 404); }
  });

  app.get("/debug/avatar/:charId", async (c) => {
    const charId = c.req.param("charId");
    const char = await getCharacter(charId, ctx);
    const assets = paths(ctx).assets;
    const p = join(assets, "characters", charId, basename(char?.avatarPath || "x"));
    let exists = false;
    let size = 0;
    try { const s = await readFile(p); exists = true; size = s.length; } catch {}
    return c.json({ assets, charId, avatarPath: char?.avatarPath, resolvedPath: p, exists, size });
  });

}
