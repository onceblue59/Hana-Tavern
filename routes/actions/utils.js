const { mkdirSync, writeFileSync } = await import("node:fs");
const { extname, join } = await import("node:path");

export function field(body, name) {
  const value = body?.[name];
  if (Array.isArray(value)) return String(value[0] || "").trim();
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return String(value);
  return "";
}

export function hasField(body, name) {
  return Object.prototype.hasOwnProperty.call(body || {}, name);
}

function safeImageExt(value) {
  const ext = String(value || "").toLowerCase();
  return [".png", ".jpg", ".jpeg", ".webp", ".gif"].includes(ext) ? ext : "";
}

function avatarFileName(file, fallbackName = "avatar.png") {
  const byType = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/webp": ".webp",
    "image/gif": ".gif"
  }[file?.type];
  const byName = safeImageExt(extname(file?.name || ""));
  const fallbackExt = safeImageExt(extname(fallbackName)) || ".png";
  return `avatar${byType || byName || fallbackExt}`;
}

function backgroundFileName(file, fallbackName = "background.png") {
  const byType = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/webp": ".webp",
    "image/gif": ".gif"
  }[file?.type];
  const byName = safeImageExt(extname(file?.name || ""));
  const fallbackExt = safeImageExt(extname(fallbackName)) || ".png";
  return `background${byType || byName || fallbackExt}`;
}

export function saveAvatarBuffer({ buffer, dir, fileName }) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, fileName), buffer);
  return { fileName };
}

export async function saveAvatarFile({ file, dir, fallbackName }) {
  const buffer = Buffer.from(await file.arrayBuffer());
  const fileName = avatarFileName(file, fallbackName);
  return saveAvatarBuffer({ buffer, dir, fileName });
}

export async function saveBackgroundFile({ file, dir, fallbackName }) {
  const buffer = Buffer.from(await file.arrayBuffer());
  const fileName = backgroundFileName(file, fallbackName);
  return saveAvatarBuffer({ buffer, dir, fileName });
}

export function isPng(buf) {
  return buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
}

export function extractAvatarFromZip(buf) {
  let offset = 0;
  const avatarName = Buffer.from("avatar.png");
  const cardName = Buffer.from("card.png");
  while (offset + 30 < buf.length) {
    if (buf.readUInt32LE(offset) !== 0x04034b50) break;
    const nameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const compMethod = buf.readUInt16LE(offset + 8);
    const compSize = buf.readUInt32LE(offset + 18);
    const uncompSize = buf.readUInt32LE(offset + 22);
    const nameBuf = buf.subarray(offset + 30, offset + 30 + nameLen);
    const dataOffset = offset + 30 + nameLen + extraLen;
    const isAvatar = nameBuf.equals(avatarName) || nameBuf.includes(avatarName);
    const isCard = nameBuf.equals(cardName) || nameBuf.includes(cardName);
    if ((isAvatar || isCard) && compMethod === 0) {
      return buf.subarray(dataOffset, dataOffset + uncompSize);
    }
    offset = dataOffset + compSize;
  }
  return null;
}
