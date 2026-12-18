import { tr } from "./locale.js";
import { addNamedAlternates, readLayoutSummary, readOpenTypeFeatures, readSubstitutions } from "./layout.js";
import { dataView, decodeFont, parseDirectory, readNames, readUnicodeMap } from "./sfnt.js";
import { readLicense } from "./license.js";

const SERVICE_NAMES = new Set([".notdef", "space", "nbspace", "null", "cr", "nonmarkingreturn"]);
const SERVICE_CODEPOINTS = new Set([0, 13, 32, 160]);
const VECTOR_LIMIT = 512;

// Coordinates in the default instance, in design units above (+) or below (−) the baseline.
export function readSpecimenMetrics(tables, unitsPerEm, cmap, outline) {
  const os2 = tables.get("OS/2");
  const hhea = tables.get("hhea");
  const version = os2?.length >= 2 ? dataView(os2).getUint16(0) : 0;
  const valid = value => value > 0 && value <= 2 * unitsPerEm;
  function metric(table, offset, sign = 1) {
    if (!table || table.length < offset + 2) return null;
    const value = dataView(table).getInt16(offset);
    return valid(value * sign) ? value : null;
  }
  function height(offset, letters) {
    const declared = version >= 2 && metric(os2, offset);
    if (declared) return declared;
    // Flat letters avoid the optical overshoot of round shapes. Never measure a fallback font.
    for (const letter of letters) {
      const gid = cmap.get(letter.codePointAt(0));
      if (!gid) continue;
      const top = outline(gid)?.yMax;
      if (valid(top)) return top;
    }
    return null;
  }
  return {
    ascender: metric(os2, 68) ?? metric(hhea, 4),
    capHeight: height(88, "HНIП"),
    xHeight: height(86, "xхн"),
    baseline: 0,
    descender: metric(os2, 70, -1) ?? metric(hhea, 6, -1),
  };
}

function advances(tables, glyphCount) {
  const hhea = tables.get("hhea");
  const hmtx = tables.get("hmtx");
  const width = new Array(glyphCount).fill(null);
  if (!hhea || hhea.length < 36 || !hmtx) return width;
  const count = dataView(hhea).getUint16(34);
  if (!count || count > glyphCount || count * 4 > hmtx.length) return width;
  const metrics = dataView(hmtx);
  for (let gid = 0; gid < glyphCount; gid++) width[gid] = metrics.getUint16(Math.min(gid, count - 1) * 4);
  return width;
}

// Reuses the glyf/loca distinction made by the original inventory. The model stores facts for display, without audit rules.
function readTrueTypeGlyphs(tables, head, glyphCount, referenced) {
  const glyf = tables.get("glyf");
  const loca = tables.get("loca");
  const format = head.getInt16(50);
  const step = format === 0 ? 2 : 4;
  if (!glyf || !loca || ![0, 1].includes(format) || loca.length < (glyphCount + 1) * step) return null;
  const positions = dataView(loca);
  const offset = gid => format === 0 ? 2 * positions.getUint16(gid * step) : positions.getUint32(gid * step);
  const glyphs = new Array(glyphCount);
  const composites = new Map();
  for (let gid = 0; gid < glyphCount; gid++) {
    const start = offset(gid);
    const end = offset(gid + 1);
    if (start > end || end > glyf.length || (start !== end && end - start < 10)) {
      glyphs[gid] = { isComposite: null, hasOutline: null };
      continue;
    }
    if (start === end) {
      glyphs[gid] = { isComposite: false, hasOutline: false };
      continue;
    }
    const view = dataView(glyf.subarray(start, end));
    const count = view.getInt16(0);
    if (count < 0) {
      const components = [];
      let valid = false;
      for (let position = 10; position + 4 <= view.byteLength;) {
        const flags = view.getUint16(position);
        const id = view.getUint16(position + 2);
        if (id < glyphCount) {
          referenced.add(id);
          components.push(id);
        }
        position += 4 + (flags & 1 ? 4 : 2);
        if (flags & 0x80) position += 8;
        else if (flags & 0x40) position += 4;
        else if (flags & 0x08) position += 2;
        if (position > view.byteLength) break;
        if (!(flags & 0x20)) {
          valid = true;
          break;
        }
      }
      glyphs[gid] = { isComposite: true, hasOutline: null };
      if (valid) composites.set(gid, components);
    } else {
      glyphs[gid] = { isComposite: false, hasOutline: count > 0 };
    }
  }
  const visiting = new Set();
  function resolve(gid, depth) {
    const row = glyphs[gid];
    if (row.hasOutline !== null || !composites.has(gid)) return row.hasOutline;
    if (depth >= 64 || visiting.has(gid)) return null;
    visiting.add(gid);
    let result = false;
    for (const component of composites.get(gid)) {
      const child = resolve(component, depth + 1);
      if (child === true) {
        result = true;
        break;
      }
      if (child === null) result = null;
    }
    visiting.delete(gid);
    row.hasOutline = result;
    return result;
  }
  for (const gid of composites.keys()) resolve(gid, 0);
  return glyphs;
}

function parseWithOpenType(bytes, openType) {
  if (typeof openType?.parse !== "function") return null;
  try {
    const buffer = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
      ? bytes.buffer
      : bytes.slice().buffer;
    return openType.parse(buffer, { lowMemory: true });
  } catch {
    return null;
  }
}

function pathPreview(commands, scaleY = 1) {
  if (commands.length === 0) return null;
  let xMin = Infinity;
  let yMin = Infinity;
  let xMax = -Infinity;
  let yMax = -Infinity;
  function pair(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error(tr("Некорректная координата контура.", "Invalid outline coordinate."));
    y *= scaleY;
    xMin = Math.min(xMin, x);
    yMin = Math.min(yMin, y);
    xMax = Math.max(xMax, x);
    yMax = Math.max(yMax, y);
    return `${Math.round(x * 100) / 100} ${Math.round(y * 100) / 100}`;
  }
  const paths = [];
  for (const command of commands) {
    const { type, x, y, x1, y1, x2, y2 } = command;
    if (type === "M" || type === "L") paths.push(`${type}${pair(x, y)}`);
    else if (type === "Q") paths.push(`Q${pair(x1, y1)} ${pair(x, y)}`);
    else if (type === "C") paths.push(`C${pair(x1, y1)} ${pair(x2, y2)} ${pair(x, y)}`);
    else if (type === "Z") paths.push("Z");
  }
  if (!Number.isFinite(xMin)) return null;
  const width = Math.max(1, xMax - xMin);
  const height = Math.max(1, yMax - yMin);
  return { d: paths.join(" "), viewBox: `${xMin} ${yMin} ${width} ${height}`, yMax: -yMin };
}

async function browserHarfBuzz() {
  const { loadHarfBuzz } = await import("../engines/browser/harfbuzz.mjs");
  return loadHarfBuzz();
}

export async function inspectFont(sourceBytes, { openType = globalThis.opentype, loadHarfBuzz = browserHarfBuzz } = {}) {
  const font = await decodeFont(sourceBytes);
  const tables = parseDirectory(font.bytes);
  const headBytes = tables.get("head");
  const maxp = tables.get("maxp");
  if (!headBytes || headBytes.length < 54 || !maxp || maxp.length < 6) {
    throw new Error(tr("В шрифте отсутствуют данные head или maxp.", "Missing head or maxp data."));
  }
  const head = dataView(headBytes);
  const glyphCount = dataView(maxp).getUint16(4);
  const unitsPerEm = head.getUint16(18);
  if (!glyphCount || unitsPerEm < 16 || unitsPerEm > 16384) throw new Error(tr("В шрифте неверно заданы число глифов или UPM.", "Invalid glyph count or units per em."));

  const names = readNames(tables.get("name"));
  const unicode = readUnicodeMap(tables.get("cmap"), glyphCount);
  const byGlyph = Array.from({ length: glyphCount }, () => []);
  for (const [cp, gid] of unicode.map) byGlyph[gid].push(cp);
  const substitutions = readSubstitutions(tables.get("GSUB"), glyphCount);
  const tt = readTrueTypeGlyphs(tables, head, glyphCount, substitutions.referenced);
  const widths = advances(tables, glyphCount);
  const legacy = parseWithOpenType(font.bytes, openType);
  const hb = await loadHarfBuzz().catch(() => null);
  let handle = null;
  let triedHarfBuzz = false;

  function glyphFace() {
    if (!hb) return null;
    if (!triedHarfBuzz) {
      triedHarfBuzz = true;
      try { handle = hb.createFont(font.bytes); } catch { handle = null; }
    }
    return handle;
  }

  function legacyGlyph(gid) {
    try { return legacy?.glyphs?.get(gid) || null; } catch { return null; }
  }

  function glyphName(gid) {
    const fromLegacy = legacyGlyph(gid)?.name;
    if (fromLegacy) return fromLegacy;
    try { return glyphFace()?.getGlyphName?.(gid) || null; } catch { return null; }
  }

  function drawGlyph(gid) {
    const hbFace = glyphFace();
    if (hbFace) {
      try { return pathPreview(hbFace.getGlyphPath(gid).commands, -1); } catch { /* Try the local outline parser. */ }
    }
    try { return pathPreview(legacyGlyph(gid)?.getPath(0, 0, unitsPerEm).commands || []); } catch { return null; }
  }

  const glyphs = Array.from({ length: glyphCount }, (_, gid) => {
    const name = glyphName(gid) || (gid === 0 ? ".notdef" : `gid${gid}`);
    const codepoints = byGlyph[gid];
    const hasOutline = tt ? tt[gid].hasOutline : glyphCount <= 4096 && (hb || legacy) ? Boolean(drawGlyph(gid)) : null;
    return {
      gid,
      name,
      codepoints,
      advanceWidth: widths[gid],
      isComposite: tt ? tt[gid].isComposite : (tables.has("CFF ") || tables.has("CFF2") ? false : null),
      hasOutline,
      isService: gid === 0 || SERVICE_NAMES.has(name.toLowerCase()) || codepoints.some(cp => SERVICE_CODEPOINTS.has(cp)),
      isReferenced: substitutions.referenced.has(gid),
    };
  });

  addNamedAlternates(substitutions.alternates, glyphs);
  const previews = new Map();
  function getGlyphOutline(gid) {
    if (!Number.isInteger(gid) || gid < 0 || gid >= glyphCount) return null;
    if (!previews.has(gid)) {
      if (previews.size >= VECTOR_LIMIT) previews.delete(previews.keys().next().value);
      previews.set(gid, drawGlyph(gid));
    }
    return previews.get(gid);
  }

  function releaseOutlines() {
    handle?.dispose();
    handle = null;
    triedHarfBuzz = false;
  }

  const specimenMetrics = readSpecimenMetrics(tables, unitsPerEm, unicode.map, getGlyphOutline);
  releaseOutlines();
  return {
    format: font.format,
    specimenMetrics,
    familyName: names.get(16) || names.get(1) || "",
    styleName: names.get(17) || names.get(2) || "",
    fullName: names.get(4) || "",
    version: names.get(5) || "",
    license: readLicense(names, tables),
    unitsPerEm,
    glyphs,
    codepointToGlyphIndex: unicode.map,
    codepointMapTruncated: unicode.truncated,
    layout: readLayoutSummary(tables),
    features: readOpenTypeFeatures(tables, names, substitutions.alternates, glyphs, substitutions.ligatures),
    layoutIncomplete: substitutions.incomplete,
    alternates: substitutions.alternates,
    getGlyphOutline,
    releaseOutlines,
    dispose() {
      releaseOutlines();
      previews.clear();
    },
  };
}
