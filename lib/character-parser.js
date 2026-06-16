import { inflateRawSync, inflateSync } from "node:zlib";

import { normalizeCharacter } from "./character-normalize.js";

export function parseCharacterInput(input, fallbackName = "Imported Character") {
  const buffer = toBuffer(input);

  if (buffer && isPng(buffer)) {
    return parseCharacterPng(buffer, fallbackName);
  }

  if (buffer && isZip(buffer)) {
    return parseCharacterZip(buffer, fallbackName);
  }

  return parseCharacterText(buffer ? buffer.toString("utf8") : input, fallbackName);
}

export function parseCharacterText(raw, fallbackName = "Imported Character") {
  const text = String(raw || "").trim();
  if (!text) {
    throw new Error("Empty character card.");
  }

  const json = tryJson(text);
  if (json) return normalizeCharacter(json);

  const yml = tryYamlish(text);
  if (yml) {
    const normalized = normalizeCharacter({
      ...yml,
      name: firstText(yml.name, yml.displayName, yml.character_name, yml.title, extractNameFromText(text), fallbackName)
    });
    if (!normalized.prompt) normalized.prompt = text;
    return normalized;
  }

  const maybeName = extractNameFromText(text);
  return normalizeCharacter({
    name: maybeName || fallbackName,
    prompt: text
  });
}

function parseCharacterPng(buffer, fallbackName) {
  const chunks = extractPngTextChunks(buffer);
  const preferredKeywords = ["chara", "ccv3", "character", "card", "json"];
  const candidates = [
    ...preferredKeywords.flatMap((keyword) => chunks.filter((chunk) => chunk.keyword.toLowerCase() === keyword)),
    ...chunks.filter((chunk) => !preferredKeywords.includes(chunk.keyword.toLowerCase()))
  ];

  for (const chunk of candidates) {
    const parsed = parseEmbeddedCardPayload(chunk.text);
    if (parsed) return normalizeCharacter(parsed);
  }

  throw new Error(`PNG character card did not contain readable Tavern metadata. Import it as text or JSON, or name it "${fallbackName}".`);
}

function parseCharacterZip(buffer, fallbackName) {
  const entries = listZipEntries(buffer)
    .filter((entry) => !entry.name.endsWith("/"))
    .map((entry) => ({ ...entry, score: zipEntryScore(entry.name) }))
    .filter((entry) => entry.score < 100)
    .sort((a, b) => a.score - b.score || a.name.localeCompare(b.name));

  for (const entry of entries) {
    const data = readZipEntry(buffer, entry);
    if (!data) continue;

    try {
      return parseCharacterInput(data, fallbackName);
    } catch {
      // Try the next candidate file.
    }
  }

  throw new Error("ZIP package did not contain a readable character card. Expected card.json, character JSON/YAML/text, or embedded PNG metadata.");
}

function zipEntryScore(name) {
  const normalized = name.replace(/\\/g, "/").toLowerCase();
  const basename = normalized.split("/").pop() || "";
  const isRoot = !normalized.includes("/");

  if (normalized.startsWith("skills/")) return 100;
  if (basename === "card.json") return 0;
  if (/^(character|chara|chara_card|character_card)\.json$/.test(basename)) return 1;
  if (isRoot && basename.endsWith(".json")) return 2;
  if (isRoot && /\.(ya?ml|md|txt)$/.test(basename)) return 3;
  if (/\/(card|character|chara)[^/]*\.(json|ya?ml|md|txt)$/.test(normalized)) return 4;
  if (/\.(png)$/.test(basename)) return 8;
  return 100;
}

function isZip(buffer) {
  return buffer.length > 4 && buffer[0] === 0x50 && buffer[1] === 0x4b;
}

function listZipEntries(buffer) {
  const eocd = findEndOfCentralDirectory(buffer);
  if (eocd < 0) return [];

  const totalEntries = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  const entries = [];

  for (let index = 0; index < totalEntries && offset + 46 <= buffer.length; index += 1) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) break;

    const flags = buffer.readUInt16LE(offset + 8);
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localHeaderOffset = buffer.readUInt32LE(offset + 42);
    const nameStart = offset + 46;
    const nameEnd = nameStart + nameLength;

    if (nameEnd > buffer.length) break;

    entries.push({
      name: decodeZipName(buffer.subarray(nameStart, nameEnd), flags),
      method,
      compressedSize,
      uncompressedSize,
      localHeaderOffset
    });

    offset = nameEnd + extraLength + commentLength;
  }

  return entries;
}

function findEndOfCentralDirectory(buffer) {
  const minOffset = Math.max(0, buffer.length - 0xffff - 22);
  for (let offset = buffer.length - 22; offset >= minOffset; offset -= 1) {
    if (buffer.readUInt32LE(offset) === 0x06054b50) return offset;
  }
  return -1;
}

function decodeZipName(buffer, flags) {
  return buffer.toString(flags & 0x0800 ? "utf8" : "utf8");
}

function readZipEntry(buffer, entry) {
  if (entry.uncompressedSize > 10 * 1024 * 1024) return null;
  const header = entry.localHeaderOffset;
  if (header + 30 > buffer.length || buffer.readUInt32LE(header) !== 0x04034b50) return null;

  const nameLength = buffer.readUInt16LE(header + 26);
  const extraLength = buffer.readUInt16LE(header + 28);
  const dataStart = header + 30 + nameLength + extraLength;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataStart < 0 || dataEnd > buffer.length) return null;

  const compressed = buffer.subarray(dataStart, dataEnd);
  if (entry.method === 0) return compressed;
  if (entry.method === 8) {
    try {
      return inflateRawSync(compressed);
    } catch {
      return null;
    }
  }
  return null;
}

function parseEmbeddedCardPayload(text) {
  const trimmed = String(text || "").trim();
  if (!trimmed) return null;

  const json = tryJson(trimmed);
  if (json) return json;

  const decodedUri = tryDecodeUri(trimmed);
  if (decodedUri) {
    const decodedJson = tryJson(decodedUri);
    if (decodedJson) return decodedJson;
  }

  const decodedBase64 = tryDecodeBase64(trimmed);
  if (decodedBase64) {
    const decodedJson = tryJson(decodedBase64);
    if (decodedJson) return decodedJson;
  }

  return null;
}

function toBuffer(input) {
  if (Buffer.isBuffer(input)) return input;
  if (input instanceof ArrayBuffer) return Buffer.from(input);
  if (ArrayBuffer.isView(input)) {
    return Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  }
  return null;
}

const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function isPng(buffer) {
  return buffer.length > pngSignature.length && buffer.subarray(0, pngSignature.length).equals(pngSignature);
}

function extractPngTextChunks(buffer) {
  const chunks = [];
  let offset = pngSignature.length;

  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const typeStart = offset + 4;
    const dataStart = typeStart + 4;
    const dataEnd = dataStart + length;
    const crcEnd = dataEnd + 4;

    if (length < 0 || crcEnd > buffer.length) break;

    const type = buffer.toString("latin1", typeStart, dataStart);
    const data = buffer.subarray(dataStart, dataEnd);

    if (type === "tEXt") {
      const chunk = parseTextChunk(data);
      if (chunk) chunks.push(chunk);
    } else if (type === "zTXt") {
      const chunk = parseCompressedTextChunk(data);
      if (chunk) chunks.push(chunk);
    } else if (type === "iTXt") {
      const chunk = parseInternationalTextChunk(data);
      if (chunk) chunks.push(chunk);
    }

    offset = crcEnd;
    if (type === "IEND") break;
  }

  return chunks;
}

function parseTextChunk(data) {
  const separator = data.indexOf(0);
  if (separator < 1) return null;
  return {
    keyword: data.toString("latin1", 0, separator),
    text: data.subarray(separator + 1).toString("utf8")
  };
}

function parseCompressedTextChunk(data) {
  const separator = data.indexOf(0);
  if (separator < 1 || data.length <= separator + 2) return null;
  if (data[separator + 1] !== 0) return null;

  const inflated = safeInflate(data.subarray(separator + 2));
  if (!inflated) return null;

  return {
    keyword: data.toString("latin1", 0, separator),
    text: inflated.toString("utf8")
  };
}

function parseInternationalTextChunk(data) {
  const keywordEnd = data.indexOf(0);
  if (keywordEnd < 1 || data.length <= keywordEnd + 3) return null;

  const compressionFlag = data[keywordEnd + 1];
  const compressionMethod = data[keywordEnd + 2];
  if (compressionFlag && compressionMethod !== 0) return null;

  const languageEnd = data.indexOf(0, keywordEnd + 3);
  if (languageEnd < 0) return null;

  const translatedKeywordEnd = data.indexOf(0, languageEnd + 1);
  if (translatedKeywordEnd < 0) return null;

  const textBuffer = data.subarray(translatedKeywordEnd + 1);
  const text = compressionFlag ? safeInflate(textBuffer) : textBuffer;
  if (!text) return null;

  return {
    keyword: data.toString("latin1", 0, keywordEnd),
    text: text.toString("utf8")
  };
}

function safeInflate(buffer) {
  try {
    return inflateSync(buffer);
  } catch {
    return null;
  }
}

function tryDecodeUri(text) {
  if (!/%[0-9a-f]{2}/i.test(text)) return null;
  try {
    return decodeURIComponent(text);
  } catch {
    return null;
  }
}

function tryDecodeBase64(text) {
  const compact = text.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  if (!/^[A-Za-z0-9+/]+=*$/.test(compact) || compact.length < 8) return null;

  const padded = compact.padEnd(Math.ceil(compact.length / 4) * 4, "=");
  try {
    const decoded = Buffer.from(padded, "base64").toString("utf8").trim();
    return decoded && decoded !== text ? decoded : null;
  } catch {
    return null;
  }
}

function tryJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function tryYamlish(text) {
  const result = {};
  const lines = text.split(/\r?\n/);
  let currentKey = null;

  for (const line of lines) {
    const match = /^([A-Za-z_][\w -]*)\s*[:：]\s*(.*)$/.exec(line);
    if (match) {
      currentKey = match[1].trim().replace(/\s+/g, "_");
      result[currentKey] = match[2].trim();
      continue;
    }

    if (currentKey && /^\s+/.test(line)) {
      result[currentKey] = `${result[currentKey]}\n${line.trim()}`.trim();
    }
  }

  return Object.keys(result).length ? result : null;
}

function firstText(...values) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
    if (Array.isArray(value) && value.length) return value.map(String).join("\n").trim();
  }
  return "";
}

function extractNameFromText(text) {
  const source = String(text);
  const preferred = [
    source.match(/^\s*displayName\s*[:：]\s*(.+?)\s*$/im),
    source.match(/^agent\s*[:：]\s*[\s\S]*?^\s+name\s*[:：]\s*(.+?)\s*$/im),
    source.match(/^\s*(?:character_name|title)\s*[:：]\s*(.+?)\s*$/im),
    source.match(/^\s*name\s*[:：]\s*(.+?)\s*$/im)
  ].filter(Boolean);

  for (const match of preferred) {
    const cleaned = cleanPossibleName(match[1]);
    if (cleaned) return cleaned;
  }

  const lines = source.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  for (const line of lines.slice(0, 40)) {
    const heading = /^#{1,3}\s+(.+)$/.exec(line);
    if (!heading) continue;
    const cleaned = cleanPossibleName(heading[1]);
    if (cleaned && !isGenericHeading(cleaned)) return cleaned;
  }

  for (const line of lines.slice(0, 12)) {
    const cleaned = cleanPossibleName(line.replace(/^#+\s*/, "").replace(/^name\s*[:：]\s*/i, ""));
    if (cleaned && !isGenericHeading(cleaned) && cleaned.length <= 80) return cleaned;
  }

  return "";
}

function cleanPossibleName(value) {
  return String(value || "")
    .replace(/\s+#.*$/, "")
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
    .replace(/[：:]\s*$/, "")
    .trim();
}

function isGenericHeading(value) {
  const normalized = String(value || "")
    .toLowerCase()
    .replace(/[\s:：\-_*()[\]（）【】]/g, "");
  return [
    "个人简介",
    "简介",
    "人格定义",
    "角色设定",
    "角色卡",
    "设定",
    "profile",
    "description",
    "persona",
    "character"
  ].includes(normalized);
}
