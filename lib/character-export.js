import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { deflateSync } from "node:zlib";

import { paths } from "./store.js";

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function safeExportFileName(value, fallback = "character") {
  const name = String(value || fallback || "character").trim() || "character";
  return name
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, "_")
    .slice(0, 60) || "character";
}

export function buildCharacterExportPayload(character = {}) {
  return {
    kind: "CharacterCard",
    version: Number(character.version) || 1,
    id: character.id || "",
    name: character.name || "",
    userIdentity: character.userIdentity || "",
    prompt: character.prompt || "",
    greeting: character.greeting || "",
    scenario: character.scenario || "",
    exampleDialogue: character.exampleDialogue || "",
    creatorNotes: character.creatorNotes || "",
    tags: Array.isArray(character.tags) ? character.tags : [],
    avatarPath: character.avatarPath || "",
    avatarUpdatedAt: character.avatarUpdatedAt || "",
    backgroundPath: character.backgroundPath || "",
    backgroundBlur: Number(character.backgroundBlur) || 0,
    createdAt: character.createdAt || "",
    updatedAt: character.updatedAt || "",
    exportedAt: new Date().toISOString()
  };
}

export function characterExportJson(character = {}) {
  return JSON.stringify(buildCharacterExportPayload(character), null, 2);
}

export function characterExportJsonBuffer(character = {}) {
  return Buffer.from(characterExportJson(character), "utf8");
}

function isPng(buffer) {
  return Buffer.isBuffer(buffer) && buffer.length > PNG_SIGNATURE.length && buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE);
}

function crc32(buffer) {
  if (!crc32.table) {
    crc32.table = Array.from({ length: 256 }, (_, n) => {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      return c >>> 0;
    });
  }
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    c = crc32.table[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data = Buffer.alloc(0)) {
  const typeBuffer = Buffer.from(type, "latin1");
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  typeBuffer.copy(out, 4);
  data.copy(out, 8);
  const checksumInput = Buffer.concat([typeBuffer, data]);
  out.writeUInt32BE(crc32(checksumInput), 8 + data.length);
  return out;
}

function pngTextChunk(keyword, text) {
  return pngChunk("tEXt", Buffer.concat([
    Buffer.from(String(keyword || "chara"), "latin1"),
    Buffer.from([0]),
    Buffer.from(String(text || ""), "utf8")
  ]));
}

function insertTextChunkIntoPng(buffer, keyword, text) {
  if (!isPng(buffer)) return null;
  const firstLength = buffer.readUInt32BE(8);
  const firstType = buffer.toString("latin1", 12, 16);
  if (firstType !== "IHDR") return null;
  const insertAt = 8 + 12 + firstLength;
  if (insertAt <= 8 || insertAt >= buffer.length) return null;
  return Buffer.concat([buffer.subarray(0, insertAt), pngTextChunk(keyword, text), buffer.subarray(insertAt)]);
}

function hashText(text) {
  let hash = 2166136261;
  for (const char of String(text || "Hana")) {
    hash ^= char.codePointAt(0) || 0;
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

function generatedCardPng(json, character = {}) {
  const width = 640;
  const height = 900;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  const seed = hashText(character.name || character.id || "Hana");
  const accentA = [95 + (seed & 63), 76 + ((seed >> 6) & 63), 154 + ((seed >> 12) & 55)];
  const accentB = [142 + ((seed >> 18) & 55), 68 + ((seed >> 3) & 63), 82 + ((seed >> 9) & 63)];
  let offset = 0;
  for (let y = 0; y < height; y += 1) {
    raw[offset++] = 0;
    const fy = y / Math.max(1, height - 1);
    for (let x = 0; x < width; x += 1) {
      const fx = x / Math.max(1, width - 1);
      const vignette = Math.max(0, 1 - Math.hypot(fx - 0.5, fy - 0.42) * 1.55);
      const glowA = Math.max(0, 1 - Math.hypot(fx - 0.24, fy - 0.20) * 2.4);
      const glowB = Math.max(0, 1 - Math.hypot(fx - 0.78, fy - 0.76) * 2.2);
      const base = 18 + Math.round(18 * vignette);
      raw[offset++] = Math.min(255, base + Math.round(accentA[0] * glowA * 0.42 + accentB[0] * glowB * 0.30));
      raw[offset++] = Math.min(255, base + Math.round(accentA[1] * glowA * 0.34 + accentB[1] * glowB * 0.24));
      raw[offset++] = Math.min(255, base + Math.round(accentA[2] * glowA * 0.48 + accentB[2] * glowB * 0.32));
      raw[offset++] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk("IHDR", ihdr),
    pngTextChunk("chara", json),
    pngChunk("IDAT", deflateSync(raw, { level: 6 })),
    pngChunk("IEND")
  ]);
}

export async function characterExportPngBuffer(character = {}, ctx = {}) {
  const json = characterExportJson(character);
  if (character.id && character.avatarPath) {
    try {
      const avatarPath = join(paths(ctx).assets, "characters", character.id, basename(character.avatarPath));
      const avatar = await readFile(avatarPath);
      const embedded = insertTextChunkIntoPng(avatar, "chara", json);
      if (embedded) return embedded;
    } catch {
      // Fall back to generated PNG below.
    }
  }
  return generatedCardPng(json, character);
}
