import { tr } from "./locale.js";
import { dataView } from "./sfnt.js";

const fields = [
  [13, tr("Текст лицензии", "License text")], [14, tr("Адрес лицензии", "License URL")],
  [0, tr("Авторские права", "Copyright")], [7, tr("Товарный знак", "Trademark")],
  [8, tr("Изготовитель", "Manufacturer")], [11, tr("Сайт поставщика", "Vendor website")],
  [9, tr("Дизайнер", "Designer")], [12, tr("Сайт дизайнера", "Designer website")], [10, tr("Описание шрифта", "Font description")],
];
const modes = new Map([
  [0, tr("Встраивание с возможностью установки шрифта у получателя.", "Installable embedding. The recipient may install the font.")],
  [2, tr("Для встраивания, изменения или передачи шрифта нужно отдельное разрешение правообладателя.", "Separate permission from the rights holder is required to embed, modify or transfer the font.")],
  [4, tr("Только просмотр и печать. Редактировать документ со встроенным шрифтом нельзя.", "Preview and print only. Documents with the embedded font cannot be edited.")],
  [8, tr("Просмотр, печать и редактирование документа. Шрифт загружается временно.", "Preview, print and edit. The font is loaded temporarily.")],
]);
export const scopeNote = tr("Настройки встраивания относятся к документам. Условия для сайта, приложений и коммерческих работ уточняйте в лицензии правообладателя.", "Embedding settings apply to documents. Check the rights holder’s license for websites, apps and commercial use.");
const hex = n => "0x" + n.toString(16).padStart(4, "0").toUpperCase();

// https://learn.microsoft.com/en-us/typography/opentype/spec/os2#fstype
function embedding(tables) {
  const os2 = tables.get("OS/2");
  if (!os2 || os2.length < 10) return {
    code: os2 ? tr("Неполная таблица OS/2", "Incomplete OS/2 table") : tr("Таблица OS/2 отсутствует", "No OS/2 table"),
    lines: [tr("Режим встраивания не указан.", "Embedding mode not specified.")],
  };
  const view = dataView(os2);
  const version = view.getUint16(0);
  const flags = view.getUint16(8);
  const code = hex(flags) + " · OS/2 v" + version;
  const level = flags & 14;
  const rasterOnly = version >= 2 && Boolean(flags & 512);
  const hasRaster = ["EBDT", "CBDT", "bdat", "sbix"].some(tag => tables.get(tag)?.length > 4);
  const lines = [];
  if (flags & (version < 2 ? 1 : 0xfcf1)) {
    lines.push(tr("Заданы зарезервированные биты. Режим встраивания нельзя определить надёжно.", "Reserved bits are set. The embedding mode cannot be determined reliably."));
  } else if (!modes.has(level)) {
    if (version <= 2) {
      lines.push(tr("Указано несколько режимов. По старым правилам действует наименее строгий вариант.", "Several modes are set. Legacy rules apply the least restrictive mode."),
        modes.get(level & 8 ? 8 : 4));
    } else {
      lines.push(tr("Указаны несовместимые режимы встраивания. Уточните условия у правообладателя.", "Conflicting embedding settings. Check the terms with the rights holder."));
    }
  } else if (!rasterOnly || level !== 0) {
    lines.push(modes.get(level));
  }
  if (version < 2 && flags & 0xfff0) lines.push(tr("В этой версии OS/2 биты с 4-го по 15-й не применяются.", "Bits 4 to 15 are unused in this version of OS/2."));
  if (rasterOnly) lines.push(hasRaster
    ? tr("В файле установлено ограничение на встраивание только растровых изображений букв, без контуров.", "Only glyph bitmaps may be embedded. Outlines cannot be embedded.")
    : tr("Встраивание невозможно. Допускаются только растровые изображения букв, а в файле они не найдены.", "Embedding is unavailable. Only bitmaps are allowed and none were found in this file."));
  if (version >= 2 && flags & 256) lines.push(tr("Перед встраиванием нельзя сокращать набор глифов.", "The font must not be subset before embedding."));
  return { code, lines };
}

export function readLicense(names, tables) {
  const records = [];
  for (const [id, label] of fields) {
    const value = names.get(id);
    if (value) records.push({ label, value, source: "name ID " + id });
  }
  const os2 = tables.get("OS/2");
  if (os2?.length >= 62) {
    const vendor = String.fromCharCode(...os2.subarray(58, 62)).trim();
    if (/^[ -~]+$/.test(vendor)) records.push({ label: tr("Код поставщика", "Vendor ID"), value: vendor, source: "OS/2 achVendID" });
  }
  return { text: names.get(13) || "", url: names.get(14) || "", records, embedding: embedding(tables) };
}

// Keep arbitrary metadata inert. Never look up a URL while opening a font.
export function licenseLink(value) {
  if (!/^https?:\/\//i.test(value) || /[\s\\\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(value)) return null;
  try {
    const url = new URL(value);
    return url.username || url.password ? null : url;
  } catch { return null; }
}

export function licenseCaption({ text, url }) {
  if (!text) return url ? tr("В файле указан только адрес лицензии.", "Only a license URL is present.") : tr("В файле нет текста и адреса лицензии.", "No license text or URL in this file.");
  const line = text.replace(/\s+/gu, " ").trim();
  // Only abbreviate explicit license names. Keep the original in the disclosure and download.
  const known = line.match(/^(?:This Font Software is licensed under the |Licensed under the )?((?:SIL )?Open Font License|Apache License),? (?:Version )?(\d+\.\d+)\b/i);
  if (known) return known[1] + " " + known[2];
  return line.length > 155 ? line.slice(0, 152).trimEnd() + "…" : line;
}

export function bundledOfl(license) {
  if (!/(?:Open Font License|OFL)[^\d]{0,20}1\.1(?![\d.]?\d)/i.test(license.text)) return false;
  const url = licenseLink(license.url);
  if (!url || url.search || url.port) return false;
  const path = url.pathname.toLowerCase().replace(/\/$/, "");
  return (url.hostname === "scripts.sil.org" && path === "/ofl") ||
    (["openfontlicense.org", "www.openfontlicense.org"].includes(url.hostname) &&
      ["", "/open-font-license-official-text", "/documents/ofl.txt"].includes(path));
}

export function remoteLicenseURL(value) {
  const url = licenseLink(value);
  if (!url || url.protocol !== "https:" || url.port || url.search || value.length > 2000) return null;
  if (!/\.[a-z]{2,}$/i.test(url.hostname) || /\.(localhost|local|internal|lan|home|arpa|test|invalid)$/i.test(url.hostname)) return null;
  return url;
}
