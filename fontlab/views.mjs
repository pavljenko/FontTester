// Data for editor clients. No widgets, platform font registration or filesystem access.
import { english, locale, tr } from "../src/locale.js";
import { samplesForFont } from "../src/overview.js";
import { featureInfo, featureNotes, featureGroups, displayTag } from "../src/feature-labels.js";
import { catalogEntries } from "../src/features.js";
import { licenseCaption, scopeNote } from "../src/license.js";
import { decodeFont, parseDirectory } from "../src/sfnt.js";
import { readSubstitutions } from "../src/layout.js";
import { buildGlyphInventory, searchGlyphs, formatCodepoint, GLYPH_SECTIONS } from "../src/glyphs/glyph-inventory.js";
import { analyzeLanguageCoverage } from "../src/languages/coverage.js";
import { loadHarfBuzz } from "../engines/browser/harfbuzz.mjs";

const languageNames = new Intl.DisplayNames(locale, { type: "language", fallback: "none" });
const scriptNames = new Intl.DisplayNames(locale, { type: "script", fallback: "none" });
const bounded = (n, low, high) => Math.min(high, Math.max(low, Math.trunc(Number(n)) || 0));

function display(names, code, fallback) {
  try { return names.of(code) || fallback; } catch { return fallback; }
}

// Build short editable samples only from direct, encoded GSUB inputs. An
// alternate guessed from a glyph name is useful in the grid, never here.
async function examplesFromFile(model, bytes) {
  const examples = new Map();
  if (!model.features.entries.some(row => row.tables.includes("GSUB"))) return examples;
  const tables = parseDirectory((await decodeFont(bytes)).bytes);
  const { ligatures } = readSubstitutions(tables.get("GSUB"), model.glyphs.length);
  function add(tag, sequence) {
    const list = examples.get(tag) || [];
    if (list.length >= 5 || sequence.length > 12) return;
    const codes = sequence.map(id => model.glyphs[id]?.codepoints[0]);
    if (codes.some(cp => !cp || cp > 0x10ffff)) return;
    const text = String.fromCodePoint(...codes);
    if (!/^[\p{L}\p{N}\p{P}\p{S}][\p{L}\p{N}\p{P}\p{S}\p{M}]*$/u.test(text)) return;
    if (!list.includes(text)) list.push(text);
    examples.set(tag, list);
  }
  for (const [tag, sequences] of ligatures) {
    for (const sequence of sequences) add(tag, sequence);
  }
  for (const [id, links] of model.alternates) {
    for (const link of links) if (link.source === "GSUB") add(link.feature, [id]);
  }
  return examples;
}

// A deliberately narrow subset of FontLab 9's generation conventions.
// Only suggest a rule with all of its inputs. Never infer compiled behaviour.
const suffixes = new Map([
  ...["case", "swsh", "sups", "subs", "sinf", "smcp", "c2sc", "init", "medi", "fina",
    "onum", "tnum", "pnum", "lnum"].map(tag => [tag, tag]),
  ["alt", "salt"], ["1", "salt"], ["cap", "case"], ["superior", "sups"], ["inferior", "sinf"],
]);
const standardLigatures = new Set("f_i f_l f_f f_f_i f_f_l f_b f_f_b f_f_h f_f_j f_f_k f_f_t f_h f_j f_k f_t".split(" "));

export function generationHints(model) {
  const hints = new Map();
  if (model.features.incomplete || model.layoutIncomplete) return hints;
  const present = new Set(model.features.entries.map(r => r.tag));
  const names = new Map(model.glyphs.filter(g => g.name && g.name !== ".notdef").map(g => [g.name, g]));
  function offer(tag, inputs, output) {
    if (!tag || present.has(tag) || !inputs.every(n => names.has(n))) return;
    const list = hints.get(tag) || [];
    if (list.length < 5) list.push(inputs.join(" + ") + " → " + output);
    hints.set(tag, list);
  }
  for (const name of names.keys()) {
    if (name.length > 128) continue;
    const ligature = /^([^.]+_[^.]+)\.(liga|dlig|rlig|hlig)$/.exec(name);
    if (ligature) offer(ligature[2], ligature[1].split("_"), name);
    else if (standardLigatures.has(name)) offer("liga", name.split("_"), name);
    else if (/^(fi|fl|ff|ffi|ffl)$/.test(name)) offer("liga", [...name], name);
    const dot = name.lastIndexOf(".");
    if (dot < 1) continue;
    const base = name.slice(0, dot).replace(/\.$/, "");
    if (!names.has(base)) continue;
    const suffix = name.slice(dot + 1);
    let tag = suffixes.get(suffix);
    if (/^ss(0[1-9]|1\d|20)$/.test(suffix)) tag = suffix;
    if (/^alt([1-9]|1\d|20)$/.test(suffix)) tag = "ss" + suffix.slice(3).padStart(2, "0");
    if (/^locl[A-Z]{3}$/.test(suffix)) tag = "locl";
    if (suffix === "sc" || suffix === "small") {
      const cp = names.get(base).codepoints?.[0];
      const letter = cp ? String.fromCodePoint(cp) : base;
      if (/^\p{Ll}$/u.test(letter)) tag = "smcp";
      if (/^\p{Lu}$/u.test(letter)) tag = "c2sc";
    }
    offer(tag, [base], name);
  }
  return hints;
}

function featureRows(model, catalog, samples, hints) {
  const groups = featureGroups.map(([key, ru, en]) => [key, english ? en : ru]);
  const incomplete = Boolean(model.features.incomplete || model.layoutIncomplete);
  const registry = catalogEntries({ entries: model.features.entries, incomplete });
  const describe = entry => {
    const { group, title, description } = featureInfo(entry);
    return {
      tag: entry.tag, label: displayTag(entry.tag), group, title, description,
      tables: entry.tables.join(" · "), presence: entry.presence,
      note: entry.presence ? "" : featureNotes(entry), name: entry.label || "",
      evidence: hints.get(entry.tag) || [],
      examples: (samples.get(entry.tag) || []).join(" "),
    };
  };
  const rows = (catalog ? registry : model.features.entries).map(describe);
  return { groups, rows, incomplete, presentCount: model.features.entries.length, registryCount: registry.length,
    hints: registry.filter(r => hints.has(r.tag)).map(describe) };
}

function visibleCharacter(cp) {
  const ch = String.fromCodePoint(cp);
  return (/\p{M}/u.test(ch) ? "◌" : "") + ch;
}

export function languageRows(coverage) {
  // A second orthography can complete another row without adding a new language.
  // Determine that before the window applies search and script filters.
  const covered = new Set(coverage.rows.filter(r => r.status === "SUPPORTED").map(r => r.language));
  return {
    counts: coverage.counts, status: coverage.status,
    rows: coverage.rows.map(({ id, language, name, script, scriptName, hits, codepoints, status, missing }) => ({
      id, language, name, script, hits, status, total: codepoints.length,
      ...(missing.length === 1 && coverage.status === "ready" ? {
        lastGap: { cp: missing[0], code: formatCodepoint(missing[0]), character: visibleCharacter(missing[0]),
          newLanguage: !covered.has(language) },
      } : {}),
      title: display(languageNames, language, name),
      writing: display(scriptNames, script, scriptName), scriptName,
    })),
  };
}

function repertoire(coverage, id) {
  const row = coverage.rows.find(r => r.id === id);
  if (!row) throw Error("Unknown language");
  const missing = new Set(row.missing);
  const describe = cp => visibleCharacter(cp) + "\u00a0\u00a0" + formatCodepoint(cp);
  const present = row.codepoints.filter(cp => !missing.has(cp));
  return {
    missingCodes: row.missing.map(formatCodepoint),
    missing: row.missing.map(describe),
    present: present.map(describe),
    presentChars: present.map(visibleCharacter).join(" "),
    sample: present.filter(cp => /\p{L}/u.test(String.fromCodePoint(cp)))
      .slice(0, 15).map(cp => String.fromCodePoint(cp)).join(""),
  };
}

function glyphInfo(model, g) {
  const { name, gid, advanceWidth, isComposite, section, character } = g;
  const outline = model.getGlyphOutline(gid);
  return {
    name, gid, advanceWidth, isComposite, section, character, outline,
    codes: g.codepoints.map(formatCodepoint).join(" "),
    reason: outline ? "" : g.hasOutline === false
      ? tr("Глиф без контура", "Glyph without an outline") : tr("Контур недоступен", "Outline unavailable"),
  };
}

function glyphPage(model, inventory, { query = "", section, offset, limit, target }) {
  const matches = searchGlyphs(inventory, query.slice(0, 128), section);
  const size = bounded(limit, 1, 100);
  const index = Number.isInteger(target) ? matches.findIndex(g => g.gid === target) : -1;
  const anchor = bounded(index < 0 ? offset : index, 0, Math.max(0, matches.length - 1));
  const start = anchor - (anchor % size);
  const rows = matches.slice(start, start + size).map(g => glyphInfo(model, g));
  const cmap = model.codepointToGlyphIndex;
  const pair = ["HO", "НО", "no", "но"].find(s => [...s].every(c => cmap.has(c.codePointAt(0))));
  return {
    start, total: matches.length, rows, sections: GLYPH_SECTIONS, incomplete: model.codepointMapTruncated,
    upm: model.unitsPerEm, metrics: model.specimenMetrics, context: pair ? [...pair].join("|") : "|",
  };
}

function alternatives(model, inventory, gid) {
  const links = model.alternates.get(gid) || [];
  return links.flatMap(({ gid: target, feature, source }) => {
    const glyph = inventory.byGid.get(target);
    if (!glyph || target === gid) return [];
    return [{ gid: target, name: glyph.name, feature, source }];
  });
}

// Advance, offsets and contours all refer to the very same face. Use design units
// and downward-positive y on the wire so clients need only scale and translate.
function compose(model, face, { text = "", tag, enabled, gid, language }) {
  const settings = { language: language || undefined };
  if (tag) settings.features = { [tag]: enabled ? 1 : 0 };
  const shape = content => face.shape(content, settings).glyphs;
  const preview = Array.from(text).slice(0, 128).join("");
  const focus = Number.isInteger(gid) ? model.glyphs[gid] : null;
  let items;
  if (focus) {
    const pos = preview.indexOf("|");
    items = [...shape(pos < 0 ? preview : preview.slice(0, pos)),
      { gid, xAdvance: focus.advanceWidth ?? model.unitsPerEm, yAdvance: 0, xOffset: 0, yOffset: 0, exact: true },
      ...shape(pos < 0 ? "" : preview.slice(pos + 1))];
  } else {
    items = shape(preview);
  }
  let comparison;
  if (tag && !focus && preview) {
    const other = face.shape(preview, { ...settings, features: { [tag]: enabled ? 0 : 1 } }).glyphs;
    const [off, on] = enabled ? [other, items] : [items, other];
    const substituted = off.length !== on.length || off.some((g, i) => g.gid !== on[i].gid);
    const moved = !substituted && off.some((g, i) =>
      ["xAdvance", "yAdvance", "xOffset", "yOffset"].some(key => g[key] !== on[i][key]));
    comparison = { off: off.length, on: on.length, effect: substituted ? "substitution" : moved ? "position" : "same" };
  }
  const paths = {}, positions = [];
  let x = 0, y = 0, left = 0, right = 0, top = 0, bottom = 0, missing = 0;
  for (const { gid: id, xAdvance, yAdvance, xOffset, yOffset, exact } of items) {
    if (!id && !exact) missing++;
    const outline = model.getGlyphOutline(id);
    if (outline) {
      const px = x + xOffset, py = y - yOffset;
      const [x0, y0, w, h] = outline.viewBox.split(" ").map(Number);
      positions.push([id, px, py, Boolean(exact)]);
      paths[id] = outline.d;
      left = Math.min(left, px + x0);
      right = Math.max(right, px + x0 + w);
      top = Math.min(top, py + y0);
      bottom = Math.max(bottom, py + y0 + h);
    }
    x += xAdvance;
    y -= yAdvance;
  }
  return {
    paths, positions, missing, comparison, context: Boolean(focus), upm: model.unitsPerEm, metrics: model.specimenMetrics,
    bounds: [Math.min(left, x), top, Math.max(right, x), bottom],
  };
}

export class Viewer {
  constructor(model, bytes, coverage) {
    this.model = model;
    this.bytes = bytes;
    this.coverage = { relaxed: coverage };
  }

  release() {
    this.face?.dispose();
    this.face = null;
    this.model.releaseOutlines();
  }

  dispose() {
    this.release();
    this.model.dispose();
  }

  async read(panel, request) {
    const m = this.model;
    if (panel === "overview") {
      const { familyName, styleName, unitsPerEm, license, layout, specimenMetrics } = m;
      return {
        familyName, styleName, unitsPerEm, license, layout, metrics: specimenMetrics,
        caption: licenseCaption(license), scopeNote, samples: samplesForFont(m.codepointToGlyphIndex),
      };
    }
    if (panel === "languages" || panel === "repertoire") {
      const mode = request.mode === "strict" ? "strict" : "relaxed";
      const coverage = this.coverage[mode] ??= analyzeLanguageCoverage(m, { mode });
      return panel === "languages" ? languageRows(coverage) : repertoire(coverage, request.id);
    }
    if (panel === "features") {
      this.examples ??= await examplesFromFile(m, this.bytes);
      this.hints ??= generationHints(m);
      return featureRows(m, request.catalog, this.examples, this.hints);
    }
    if (panel === "glyphs" || panel === "alternates") {
      this.inventory ??= buildGlyphInventory(m);
      return panel === "glyphs" ? glyphPage(m, this.inventory, request)
        : { rows: alternatives(m, this.inventory, request.gid) };
    }
    if (panel === "proof") {
      if (!this.face) {
        const hb = await loadHarfBuzz();
        this.face = hb.createFont((await decodeFont(this.bytes)).bytes);
      }
      return compose(m, this.face, request);
    }
    throw Error("Unknown view");
  }
}
