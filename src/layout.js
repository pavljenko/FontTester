import { tr } from "./locale.js";
import { dataView, readTag } from "./sfnt.js";
import { featureInfo } from "./feature-labels.js";

function exampleCharacter(glyph, allowMark = false) {
  const cp = glyph?.codepoints[0];
  if (!cp || cp > 0x10ffff) return "";
  const char = String.fromCodePoint(cp);
  return /[\p{L}\p{N}\p{P}\p{S}]/u.test(char) || (allowMark && /\p{M}/u.test(char)) ? char : "";
}

// FeatureList is shared by GSUB and GPOS. A tag can occur repeatedly for
// different languages, with different lookups, and even in both tables.
export function readOpenTypeFeatures(tables, names = new Map(), alternates = new Map(), glyphs = [], ligatures = new Map()) {
  const found = new Map();
  let incomplete = false;
  for (const source of ["GSUB", "GPOS"]) {
    const bytes = tables.get(source);
    if (!bytes) continue;
    const view = dataView(bytes);
    try {
      const start = view.getUint16(6);
      if (!start && !view.getUint16(8) && view.getUint16(0) === 1) continue;
      if (view.getUint16(0) !== 1 || start < 10) { incomplete = true; continue; }
      const count = view.getUint16(start);
      const end = start + 2 + count * 6;
      if (end > view.byteLength) { incomplete = true; continue; }
      const users = new Map();
      const lookupList = view.getUint16(8);
      const lookupCount = lookupList ? view.getUint16(lookupList) : 0;
      let references = 0;
      for (let record = start + 2; record < end; record += 6) {
        const tag = readTag(view, record);
        const table = start + view.getUint16(record + 4);
        if (!/^[\x20-\x7e]{4}$/.test(tag) || table < end || table + 4 > view.byteLength ||
            table + 4 + view.getUint16(table + 2) * 2 > view.byteLength) {
          incomplete = true;
          continue;
        }
        if (!found.has(tag)) found.set(tag, { tag, tables: [], label: "", examples: [], sharedWith: [] });
        const entry = found.get(tag);
        if (!entry.tables.includes(source)) entry.tables.push(source);
        const length = view.getUint16(table + 2);
        references += length;
        if (references > 1_000_000) { incomplete = true; break; }
        for (let i = 0; i < length; i++) {
          const index = view.getUint16(table + 4 + 2 * i);
          if (index >= lookupCount) { incomplete = true; continue; }
          if (!users.has(index)) users.set(index, new Set());
          users.get(index).add(tag);
        }
        // Stylistic sets and character variants may carry a designer's UI label.
        const params = view.getUint16(table);
        if (params && source === "GSUB" && /^(ss|cv)\d\d$/.test(tag) && featureInfo(tag).group !== "custom") {
          const pos = table + params;
          if (pos + 4 > view.byteLength) { incomplete = true; continue; }
          const id = view.getUint16(pos + 2);
          const label = names.get(id);
          if (view.getUint16(pos) === 0 && id >= 256 && id < 32768 && label && !/^name\s*:?$/i.test(label)) entry.label ||= label;
        }
      }
      // Lookup indices are local to one table. Sharing a lookup does not
      // imply that the two tags have the same behavior in every context.
      for (const tags of users.values()) {
        if (tags.size < 2) continue;
        for (const tag of tags) {
          const links = found.get(tag).sharedWith;
          for (const other of tags) {
            if (links.length >= 8) break;
            if (tag !== other && !links.includes(other)) links.push(other);
          }
        }
      }
    } catch { incomplete = true; }
  }
  // Only direct substitutions from the file qualify as examples. A suffix
  // such as ".ss01" on a glyph name does not establish a feature.
  const custom = new Set([...found.keys()].filter(tag => featureInfo(tag).group === "custom"));
  for (const tag of custom) {
    const entry = found.get(tag);
    if (!entry.tables.includes("GSUB")) continue;
    for (const ids of ligatures.get(tag) || []) {
      const chars = ids.map((id, i) => exampleCharacter(glyphs[id], i > 0));
      if (!chars.every(Boolean)) continue;
      const values = entry.ligatures ||= [];
      const sequence = chars.join("");
      if (!values.includes(sequence)) values.push(sequence);
      if (values.length === 3) break;
    }
  }
  for (const [gid, substitutions] of alternates) {
    const char = exampleCharacter(glyphs[gid]);
    if (!char) continue;
    for (const row of substitutions) {
      if (row.source !== "GSUB" || !(custom.has(row.feature) || /^(ss\d\d|cv\d\d|salt|swsh)$/.test(row.feature))) continue;
      const list = found.get(row.feature)?.examples;
      if (list && list.length < 8 && !list.includes(char)) list.push(char);
    }
  }
  return { entries: [...found.values()].sort((a, b) => a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0), incomplete };
}

function layoutRecords(view) {
  const scripts = new Set();
  const languages = new Set();
  const start = view.getUint16(4);
  if (!start) return { scripts, languages };
  const count = view.getUint16(start);
  for (let index = 0; index < count; index++) {
    const record = start + 2 + index * 6;
    const script = readTag(view, record);
    const scriptTable = start + view.getUint16(record + 4);
    scripts.add(script);
    if (view.getUint16(scriptTable)) languages.add(`${script}/dflt`);
    const languageCount = view.getUint16(scriptTable + 2);
    for (let lang = 0; lang < languageCount; lang++) {
      languages.add(`${script}/${readTag(view, scriptTable + 4 + lang * 6)}`);
    }
  }
  return { scripts, languages };
}

export function readLayoutSummary(tables) {
  const scripts = new Set();
  const languages = new Set();
  let present = false;
  let incomplete = false;
  for (const tag of ["GSUB", "GPOS"]) {
    const bytes = tables.get(tag);
    if (!bytes) continue;
    try {
      const entries = layoutRecords(dataView(bytes));
      entries.scripts.forEach(script => scripts.add(script));
      entries.languages.forEach(language => languages.add(language));
      present = true;
    } catch {
      incomplete = true;
    }
  }
  return !present || incomplete ? null : { scriptRecordCount: scripts.size, langSysCount: languages.size };
}

function coverageGlyphs(view, offset, glyphCount) {
  const format = view.getUint16(offset);
  const count = view.getUint16(offset + 2);
  const glyphs = [];
  if (format === 1) {
    if (count > glyphCount) throw new Error(tr("Некорректное покрытие GSUB.", "Invalid GSUB coverage."));
    for (let index = 0; index < count; index++) glyphs.push(view.getUint16(offset + 4 + index * 2));
  } else if (format === 2) {
    for (let index = 0; index < count; index++) {
      const record = offset + 4 + index * 6;
      const start = view.getUint16(record);
      const end = view.getUint16(record + 2);
      const firstIndex = view.getUint16(record + 4);
      if (end < start || end >= glyphCount || firstIndex !== glyphs.length) throw new Error(tr("Некорректный диапазон GSUB.", "Invalid GSUB range."));
      for (let gid = start; gid <= end; gid++) glyphs.push(gid);
    }
  }
  return glyphs;
}

function featuresByLookup(view) {
  const features = new Map();
  const list = view.getUint16(6);
  if (!list) return features;
  const count = view.getUint16(list);
  for (let index = 0; index < count; index++) {
    const record = list + 2 + index * 6;
    const tag = readTag(view, record);
    const table = list + view.getUint16(record + 4);
    const lookupCount = view.getUint16(table + 2);
    for (let offset = 0; offset < lookupCount; offset++) {
      const key = view.getUint16(table + 4 + offset * 2);
      if (!features.has(key)) features.set(key, new Set());
      features.get(key).add(tag);
    }
  }
  return features;
}

function registerSubtable(view, offset, type, ctx, tags) {
  const format = view.getUint16(offset);
  if (![1, 2, 3, 4, 8].includes(type)) return;
  const coverage = coverageGlyphs(view, offset + view.getUint16(offset + 2), ctx.glyphCount);
  coverage.forEach(ctx.mark);
  if (type === 1) {
    if (format === 1) {
      const delta = view.getInt16(offset + 4);
      coverage.forEach(from => ctx.alternate(from, (from + delta) & 0xFFFF, tags));
    } else if (format === 2) {
      const count = Math.min(coverage.length, view.getUint16(offset + 4));
      for (let index = 0; index < count; index++) {
        ctx.alternate(coverage[index], view.getUint16(offset + 6 + index * 2), tags);
      }
    }
  } else if (type === 8 && format === 1) {
    const backtrack = offset + 4;
    const lookahead = backtrack + 2 + view.getUint16(backtrack) * 2;
    const outputs = lookahead + 2 + view.getUint16(lookahead) * 2;
    const count = view.getUint16(outputs);
    for (let index = 0; index < count; index++) ctx.mark(view.getUint16(outputs + 2 + index * 2));
  } else if (format === 1) {
    const count = Math.min(coverage.length, view.getUint16(offset + 4));
    for (let index = 0; index < count; index++) {
      const set = offset + view.getUint16(offset + 6 + index * 2);
      const itemCount = view.getUint16(set);
      for (let item = 0; item < itemCount; item++) {
        const value = view.getUint16(set + 2 + item * 2);
        if (type === 3) ctx.alternate(coverage[index], value, tags);
        if (type === 2) ctx.mark(value);
        if (type === 4) {
          const ligature = set + value;
          const output = view.getUint16(ligature);
          ctx.mark(output);
          const components = view.getUint16(ligature + 2);
          const sequence = [coverage[index]];
          for (let component = 1; component < components; component++) {
            const gid = view.getUint16(ligature + 2 + component * 2);
            ctx.mark(gid);
            if (components <= 8) sequence.push(gid);
          }
          if (components >= 2 && components <= 8 && output > 0 && output < ctx.glyphCount &&
              sequence.every(gid => gid > 0 && gid < ctx.glyphCount)) ctx.ligature(sequence, tags);
        }
      }
    }
  }
}

// Reuses the original Explorer's distinction between single/alternate substitutions and contextual substitutions.
export function readSubstitutions(bytes, glyphCount) {
  const byGlyph = new Map();
  const ligatures = new Map();
  function ligature(sequence, tags) {
    for (const tag of tags || []) {
      if (!ligatures.has(tag)) ligatures.set(tag, []);
      const rows = ligatures.get(tag);
      if (rows.length < 12) rows.push(sequence);
    }
  }
  const referenced = new Set();
  let incomplete = false;
  const mark = gid => { if (gid >= 0 && gid < glyphCount) referenced.add(gid); };
  function alternate(from, to, tags) {
    if (from <= 0 || from >= glyphCount || to <= 0 || to >= glyphCount || from === to) return;
    mark(to);
    if (!tags?.size) return;
    if (!byGlyph.has(from)) byGlyph.set(from, new Map());
    const rows = byGlyph.get(from);
    for (const feature of tags) {
      const key = `${to}/${feature}`;
      rows.set(key, { gid: to, feature, source: "GSUB" });
    }
  }
  if (bytes) {
    const view = dataView(bytes);
    try {
      const features = featuresByLookup(view);
      const list = view.getUint16(8);
      if (!list) throw new Error(tr("В GSUB отсутствует список подстановок.", "Missing GSUB lookup list."));
      const count = view.getUint16(list);
      for (let index = 0; index < count; index++) {
        const lookup = list + view.getUint16(list + 2 + index * 2);
        const type = view.getUint16(lookup);
        const subtables = view.getUint16(lookup + 4);
        for (let sub = 0; sub < subtables; sub++) {
          const offset = lookup + view.getUint16(lookup + 6 + sub * 2);
          const ctx = { glyphCount, mark, alternate, ligature };
          try {
            if (type === 7 && view.getUint16(offset) === 1) {
              registerSubtable(view, offset + view.getUint32(offset + 4), view.getUint16(offset + 2), ctx, features.get(index));
            } else {
              registerSubtable(view, offset, type, ctx, features.get(index));
            }
          } catch {
            incomplete = true;
          }
        }
      }
    } catch {
      incomplete = true;
    }
  }
  const alternates = new Map(Array.from(byGlyph, ([gid, rows]) => [gid, Array.from(rows.values())]));
  return { alternates, referenced, incomplete, ligatures };
}

export function addNamedAlternates(alternates, glyphs) {
  const ids = new Map(glyphs.filter(glyph => glyph.name).map(glyph => [glyph.name, glyph.gid]));
  for (const glyph of glyphs) {
    const variant = /^(.*?)\.(?:alt\d*|salt\d*|swsh|locl|liga|smcp|c2sc|ss\d{2}|cv\d{2})(?:\.|$)/i.exec(glyph.name || "");
    const base = variant ? ids.get(variant[1]) : undefined;
    if (base === undefined || base === glyph.gid) continue;
    const rows = alternates.get(base) || [];
    if (!rows.some(row => row.gid === glyph.gid)) {
      rows.push({ gid: glyph.gid, source: "name" });
      alternates.set(base, rows);
    }
  }
}
