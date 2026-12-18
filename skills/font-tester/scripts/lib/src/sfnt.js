import { tr, english } from "./locale.js";
const DECODED_LIMIT = 256 * 1024 * 1024;
const SFNT_FLAVORS = new Set(["\u0000\u0001\u0000\u0000", "OTTO", "true", "typ1"]);
const UNICODE_PLATFORMS = ["3:10", "0:6", "0:4", "3:1", "0:3", "0:2", "0:1", "0:0"];
const MAX_GLYPH_ALIASES = 64;

export function dataView(bytes) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

export function readTag(view, offset) {
  return String.fromCharCode(view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3));
}

function align4(length) {
  return Math.ceil(length / 4) * 4;
}

async function inflateTable(payload, length) {
  const output = new Uint8Array(length);
  let position = 0;
  function append(chunk) {
    if (chunk.length > output.length - position) throw new Error(tr("Таблица WOFF превышает объявленный размер.", "WOFF table exceeds its declared size."));
    output.set(chunk, position);
    position += chunk.length;
  }
  if (typeof DecompressionStream === "function") {
    const stream = new Blob([payload]).stream().pipeThrough(new DecompressionStream("deflate"));
    const reader = stream.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        append(value);
      }
    } catch (error) {
      await reader.cancel().catch(() => {});
      throw error;
    } finally {
      reader.releaseLock();
    }
  } else {
    const Inflater = globalThis.pako?.Inflate;
    if (typeof Inflater !== "function") throw new Error(tr("Распаковщик WOFF недоступен.", "WOFF decompressor unavailable."));
    const inflater = new Inflater();
    inflater.onData = append;
    if (!inflater.push(payload, true) || inflater.err) throw new Error(tr("Не удалось распаковать таблицу WOFF.", "Could not decompress the WOFF table."));
  }
  if (position !== length) throw new Error(tr("Размер таблицы WOFF не совпал с объявленным.", "WOFF table size differs from the declared size."));
  return output;
}

// Reassembles the SFNT directory as in FTSP's transcodeWoffToSfnt. The original bytes are retained for preview and QA.
async function unpackWoff(bytes, view) {
  const tableCount = view.getUint16(12);
  const headerSize = 12 + tableCount * 16;
  if (!tableCount || tableCount > 4095 || 44 + tableCount * 20 > bytes.length) {
    throw new Error(tr("Повреждён каталог WOFF.", "Invalid WOFF directory."));
  }
  const rows = [];
  let size = headerSize;
  for (let index = 0; index < tableCount; index++) {
    const record = 44 + index * 20;
    const tag = view.getUint32(record);
    const offset = view.getUint32(record + 4);
    const compressed = view.getUint32(record + 8);
    const length = view.getUint32(record + 12);
    if (offset > bytes.length || compressed > bytes.length - offset || compressed > length) {
      throw new Error(tr("Таблица WOFF выходит за границы файла.", "WOFF table outside the file."));
    }
    size += align4(length);
    if (size > DECODED_LIMIT) throw new Error(tr("Распакованный WOFF превышает 256 МБ.", "Decompressed WOFF exceeds 256 MB."));
    rows.push({ tag, offset, compressed, length, checksum: view.getUint32(record + 16) });
  }
  rows.sort((a, b) => a.tag - b.tag);
  const result = new Uint8Array(size);
  const output = dataView(result);
  const entrySelector = Math.floor(Math.log2(tableCount));
  const searchRange = 2 ** entrySelector * 16;
  output.setUint32(0, view.getUint32(4));
  output.setUint16(4, tableCount);
  output.setUint16(6, searchRange);
  output.setUint16(8, entrySelector);
  output.setUint16(10, tableCount * 16 - searchRange);
  let cursor = headerSize;
  for (const [index, row] of rows.entries()) {
    const record = 12 + index * 16;
    const payload = bytes.subarray(row.offset, row.offset + row.compressed);
    const table = row.compressed === row.length ? payload : await inflateTable(payload, row.length);
    output.setUint32(record, row.tag);
    output.setUint32(record + 4, row.checksum);
    output.setUint32(record + 8, cursor);
    output.setUint32(record + 12, row.length);
    result.set(table, cursor);
    cursor += align4(row.length);
  }
  return result;
}

export async function decodeFont(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 12) throw new Error(tr("Файл слишком короткий для шрифта OpenType.", "File too short for an OpenType font."));
  const view = dataView(bytes);
  const signature = readTag(view, 0);
  if (SFNT_FLAVORS.has(signature)) return { bytes, format: signature === "OTTO" ? "OTF" : "TTF" };
  if (signature !== "wOFF" && signature !== "wOF2") throw new Error(tr("Поддерживаются отдельные шрифты TTF, OTF, WOFF и WOFF2.", "Open individual TTF, OTF, WOFF or WOFF2 fonts."));
  const format = signature === "wOFF" ? "WOFF" : "WOFF2";
  if (bytes.length < (format === "WOFF" ? 44 : 48) || !SFNT_FLAVORS.has(readTag(view, 4))) {
    throw new Error((english ? `Invalid ${format} header or a font collection was selected.` : `Повреждён заголовок ${format} или загружена шрифтовая коллекция.`));
  }
  if (view.getUint32(16) > DECODED_LIMIT) throw new Error((english ? `Decompressed ${format} exceeds 256 MB.` : `Распакованный ${format} превышает 256 МБ.`));
  if (format === "WOFF") return { bytes: await unpackWoff(bytes, view), format };
  const { default: decompress } = await import("../engines/browser/woff2/decompress.mjs");
  const decoded = await decompress(bytes);
  if (!(decoded instanceof Uint8Array) || decoded.length < 12 || decoded.length > DECODED_LIMIT) {
    throw new Error(tr("Распаковщик WOFF2 вернул некорректный результат.", "Invalid WOFF2 decompression result."));
  }
  return { bytes: decoded, format };
}

export function parseDirectory(bytes) {
  const view = dataView(bytes);
  if (!SFNT_FLAVORS.has(readTag(view, 0))) throw new Error(tr("Файл содержит неподдерживаемый тип OpenType.", "Unsupported OpenType format."));
  const count = view.getUint16(4);
  if (!count || 12 + count * 16 > bytes.length) throw new Error(tr("Каталог таблиц OpenType повреждён.", "Invalid OpenType table directory."));
  const tables = new Map();
  for (let index = 0; index < count; index++) {
    const record = 12 + index * 16;
    const tag = readTag(view, record);
    const offset = view.getUint32(record + 8);
    const length = view.getUint32(record + 12);
    if (offset > bytes.length || length > bytes.length - offset || tables.has(tag)) {
      throw new Error((english ? `Invalid ${tag} table record.` : `Некорректная запись таблицы ${tag}.`));
    }
    tables.set(tag, bytes.subarray(offset, offset + length));
  }
  return tables;
}

function decodeCmapEntries(view, format, store) {
  if (format === 4) {
    const count = view.getUint16(6) / 2;
    if (!Number.isInteger(count) || count === 0 || 16 + 8 * count > view.byteLength) throw new Error(tr("Некорректные сегменты cmap.", "Invalid cmap segments."));
    let previousEnd = -1;
    for (let segment = 0; segment < count; segment++) {
      const end = view.getUint16(14 + segment * 2);
      const start = view.getUint16(16 + count * 2 + segment * 2);
      const delta = view.getInt16(16 + count * 4 + segment * 2);
      const position = 16 + count * 6 + segment * 2;
      const range = view.getUint16(position);
      if (start > end || start <= previousEnd) throw new Error(tr("Сегменты cmap пересекаются или не упорядочены.", "Overlapping or unsorted cmap segments."));
      previousEnd = end;
      for (let cp = start; cp <= end; cp++) {
        if (range === 0) {
          store(cp, (cp + delta) & 0xFFFF);
        } else {
          const gid = view.getUint16(position + range + (cp - start) * 2);
          if (gid) store(cp, (gid + delta) & 0xFFFF);
        }
      }
    }
  } else if (format === 12 || format === 13) {
    const groups = view.getUint32(12);
    if (groups > Math.floor((view.byteLength - 16) / 12)) throw new Error(tr("Группы cmap выходят за границы таблицы.", "cmap groups extend beyond the table."));
    let previousEnd = -1;
    for (let group = 0; group < groups; group++) {
      const row = 16 + group * 12;
      const start = view.getUint32(row);
      const end = view.getUint32(row + 4);
      const gid = view.getUint32(row + 8);
      if (start > end || start <= previousEnd || end > 0x10FFFF) throw new Error(tr("Некорректные диапазоны cmap.", "Invalid cmap ranges."));
      previousEnd = end;
      for (let cp = start; cp <= end; cp++) store(cp, gid + (format === 12 ? cp - start : 0));
    }
  } else if (format === 0) {
    for (let cp = 0; cp < 256; cp++) store(cp, view.getUint8(6 + cp));
  } else {
    const wide = format === 10;
    const start = wide ? view.getUint32(12) : view.getUint16(6);
    const count = wide ? view.getUint32(16) : view.getUint16(8);
    const startData = wide ? 20 : 10;
    if (start + count > 0x110000 || count > Math.floor((view.byteLength - startData) / 2)) {
      throw new Error(tr("Некорректная индексированная таблица cmap.", "Invalid indexed cmap table."));
    }
    for (let offset = 0; offset < count; offset++) store(start + offset, view.getUint16(startData + offset * 2));
  }
}

export function readUnicodeMap(bytes, glyphCount) {
  if (!bytes) return { map: new Map(), truncated: true };
  const view = dataView(bytes);
  const count = view.getUint16(2);
  if (4 + count * 8 > bytes.length) throw new Error(tr("Каталог cmap выходит за границы таблицы.", "cmap directory exceeds the table."));
  const candidates = [];
  for (let index = 0; index < count; index++) {
    const record = 4 + index * 8;
    const rank = UNICODE_PLATFORMS.indexOf(`${view.getUint16(record)}:${view.getUint16(record + 2)}`);
    const offset = view.getUint32(record + 4);
    if (rank >= 0 && offset <= view.byteLength - 4) candidates.push({ rank, offset });
  }
  candidates.sort((a, b) => a.rank - b.rank);
  let unavailable = false;
  for (const { offset } of candidates) {
    try {
      const format = view.getUint16(offset);
      if (![0, 4, 6, 10, 12, 13].includes(format)) {
        unavailable = true;
        continue;
      }
      const length = format >= 10 ? view.getUint32(offset + 4) : view.getUint16(offset + 2);
      if (length > bytes.length - offset) throw new Error(tr("Подтаблица cmap выходит за границы.", "cmap subtable out of bounds."));
      const subtable = dataView(bytes.subarray(offset, offset + length));
      const map = new Map();
      const aliases = new Uint16Array(glyphCount);
      let truncated = unavailable;
      decodeCmapEntries(subtable, format, (cp, gid) => {
        if (!gid || (cp >= 0xD800 && cp <= 0xDFFF) || cp === 0xFFFF) return;
        if (gid >= glyphCount || aliases[gid] >= MAX_GLYPH_ALIASES) {
          truncated = true;
          return;
        }
        map.set(cp, gid);
        aliases[gid]++;
      });
      return { map, truncated };
    } catch {
      unavailable = true;
    }
  }
  return { map: new Map(), truncated: true };
}

const utf16 = new TextDecoder("utf-16be");
const macRoman = new TextDecoder("macintosh");

export function readNames(bytes) {
  const entries = new Map();
  if (!bytes || bytes.length < 6) return new Map();
  const view = dataView(bytes);
  const count = view.getUint16(2);
  const storage = view.getUint16(4);
  for (let index = 0; index < count && 18 + index * 12 <= bytes.length; index++) {
    const record = 6 + index * 12;
    const platform = view.getUint16(record);
    const encoding = view.getUint16(record + 2);
    const language = view.getUint16(record + 4);
    const nameId = view.getUint16(record + 6);
    const length = view.getUint16(record + 8);
    const offset = storage + view.getUint16(record + 10);
    const unicode = platform === 0 || (platform === 3 && [0, 1, 10].includes(encoding));
    if ((!unicode && !(platform === 1 && encoding === 0)) || (unicode && length % 2 !== 0) || offset + length > bytes.length) continue;
    const rank = platform === 3 && language === 0x0409 ? 0 : platform === 0 ? 1 : platform === 3 ? 2 : 3;
    if (entries.has(nameId) && entries.get(nameId).rank <= rank) continue;
    const text = (unicode ? utf16 : macRoman).decode(bytes.subarray(offset, offset + length)).replaceAll("\u0000", "").trim();
    if (text) entries.set(nameId, { rank, text });
  }
  return new Map(Array.from(entries, ([id, entry]) => [id, entry.text]));
}
