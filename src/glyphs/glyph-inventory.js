import { tr } from "../locale.js";
export const GLYPH_SECTIONS = [
  ["unicode", "Unicode"],
  ["pua", tr("Область частного использования (PUA)", "Private Use Area (PUA)")],
  ["unencoded", tr("Без Unicode", "Unencoded")],
  ["service", tr("Служебные", "Specials")],
  ["unreferenced", tr("Без найденной привязки", "No mapping found")],
];

const SERVICE_NAMES = new Set([".notdef", "space", "nbspace", "null", ".null", "cr", "nonmarkingreturn"]);
const SERVICE_POINTS = new Set([0, 13, 32, 160]);

function isUnicodeScalar(value) {
  return Number.isInteger(value) && value >= 0 && value <= 0x10FFFF && (value < 0xD800 || value > 0xDFFF);
}

function isPrivateUse(value) {
  return (value >= 0xE000 && value <= 0xF8FF)
    || (value >= 0xF0000 && value <= 0xFFFFD)
    || (value >= 0x100000 && value <= 0x10FFFD);
}

export function formatCodepoint(value) {
  return `U+${value.toString(16).toUpperCase().padStart(4, "0")}`;
}

function firstVisibleCharacter(codepoints) {
  for (const cp of codepoints) {
    const character = String.fromCodePoint(cp);
    if (!/[\p{C}\p{Z}]/u.test(character) || isPrivateUse(cp)) return character;
  }
  return "";
}

function classify(glyph) {
  if (glyph.isService) return "service";
  if (glyph.codepoints.length) return glyph.codepoints.every(isPrivateUse) ? "pua" : "unicode";
  if (glyph.isReferenced === false) return "unreferenced";
  return "unencoded";
}

export function buildGlyphInventory(model) {
  const glyphs = [];
  const byCodepoint = new Map();
  const byGid = new Map();
  const counts = {
    unicode: 0, pua: 0, unencoded: 0, service: 0, unreferenced: 0,
    outlined: 0, outlineUnknown: 0, composite: 0, compositeUnknown: 0,
  };

  for (const row of model.glyphs) {
    const { gid } = row;
    if (!Number.isInteger(gid) || gid < 0 || byGid.has(gid)) continue;
    const name = row.name || `gid${gid}`;
    const codepoints = Array.from(new Set((row.codepoints ?? []).filter(isUnicodeScalar)));
    const isService = row.isService ?? (gid === 0 || SERVICE_NAMES.has(name.toLowerCase())
      || codepoints.some(cp => SERVICE_POINTS.has(cp)));
    const glyph = { ...row, name, codepoints, isService, character: firstVisibleCharacter(codepoints) };
    glyph.section = classify(glyph);
    glyphs.push(glyph);
    byGid.set(gid, glyph);

    for (const cp of codepoints) {
      if (!byCodepoint.has(cp)) byCodepoint.set(cp, glyph);
    }
    if (codepoints.length) counts.unicode++;
    else counts.unencoded++;
    if (codepoints.some(isPrivateUse)) counts.pua++;
    if (isService) counts.service++;
    if (glyph.section === "unreferenced") counts.unreferenced++;
    if (glyph.hasOutline) counts.outlined++;
    if (glyph.hasOutline == null) counts.outlineUnknown++;
    if (glyph.isComposite) counts.composite++;
    if (glyph.isComposite == null) counts.compositeUnknown++;
  }

  glyphs.sort((a, b) => a.gid - b.gid);
  return { glyphs, byGid, byCodepoint, counts };
}

export function searchGlyphs(inventory, rawQuery, section) {
  const query = rawQuery.trim();
  const gidMatch = /^(?:gid\s*|#)\s*(\d+)$/i.exec(query);
  const codepointMatch = /^(?:u\+|0x)([0-9a-f]{1,6})$/i.exec(query);
  const codepoint = codepointMatch ? Number.parseInt(codepointMatch[1], 16) : query.codePointAt(0);
  const isCharacter = [...query].length === 1 && inventory.byCodepoint.has(codepoint);
  const nameQuery = query.toLowerCase();

  return inventory.glyphs.filter(glyph => {
    if (section && glyph.section !== section) return false;
    if (!query) return true;
    if (gidMatch) return glyph.gid === Number(gidMatch[1]);
    if (codepointMatch || isCharacter) return glyph.codepoints.includes(codepoint);
    return glyph.name.toLowerCase().includes(nameQuery);
  });
}

export function getAlternatives(inventory, model, glyph) {
  const alternatives = new Map();
  for (const row of model.alternates?.get(glyph.gid) ?? []) {
    const target = inventory.byGid.get(row.gid);
    if (target && target !== glyph && !alternatives.has(target.gid)) {
      alternatives.set(target.gid, { glyph: target, feature: row.feature });
    }
  }
  return [...alternatives.values()];
}
