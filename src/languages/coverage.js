import data from "./data/google-fonts-language-data.js";

const ESCAPE_ARTIFACTS = [0x005C, 0x002F, 0x0060];
const APOSTROPHES = [0x0027, 0x2019, 0x02BC, 0x02BB];
const NEAR_MISS_LIMIT = 3;
const STATUS_RANK = { UNSUPPORTED: 0, PARTIAL: 1, SUPPORTED: 2 };

function isScalarValue(value) {
  return Number.isInteger(value) && value >= 0 && value <= 0x10FFFF
    && (value < 0xD800 || value > 0xDFFF);
}

function readCodepoints(ranges) {
  const codepoints = new Set();
  for (const range of (ranges ?? "").split(",")) {
    if (!range) continue;
    const [startHex, endHex = startHex] = range.split("-");
    const start = Number.parseInt(startHex, 16);
    const end = Number.parseInt(endHex, 16);
    if (!isScalarValue(start) || !isScalarValue(end)) continue;
    for (let codepoint = start; codepoint <= end; codepoint++) {
      if (isScalarValue(codepoint)) codepoints.add(codepoint);
    }
  }
  return codepoints;
}

function sortedCodepoints(codepoints) {
  return Object.freeze([...codepoints].sort((a, b) => a - b));
}

function prepareLanguage(entry) {
  const required = readCodepoints(entry.base);
  for (const codepoint of readCodepoints(entry.not_required)) {
    required.delete(codepoint);
  }
  // The old FTSP removes leaked CLDR escape characters in apostrophe-bearing sets.
  if (APOSTROPHES.some(codepoint => required.has(codepoint))) {
    for (const codepoint of ESCAPE_ARTIFACTS) required.delete(codepoint);
  }
  if (!required.size) return null;

  const strict = new Set(required);
  for (const codepoint of readCodepoints(entry.auxiliary)) strict.add(codepoint);
  for (const codepoint of readCodepoints(entry.marks)) strict.add(codepoint);

  return {
    id: entry.id,
    language: entry.language,
    name: entry.name || entry.id,
    script: entry.script,
    scriptName: data.scripts[entry.script] || entry.script || "—",
    population: entry.population || 0,
    required: sortedCodepoints(required),
    strict: sortedCodepoints(strict),
  };
}

const languages = data.languages.map(prepareLanguage).filter(Boolean)
  .sort((a, b) => b.population - a.population || a.id.localeCompare(b.id));

export const languageDataset = Object.freeze({
  version: data.version,
  generatedAt: data.generatedAt,
  commit: data.source.commit,
  url: `https://github.com/google/fonts/tree/${data.source.commit}/${data.source.dataPath}`,
  sourceLanguageCount: data.languageCount,
  sourceScriptCount: data.scriptCount,
  evaluatedLanguageCount: languages.length,
});

export function formatCodepoint(codepoint) {
  return `U+${codepoint.toString(16).toUpperCase().padStart(4, "0")}`;
}

export function summarizeRows(rows) {
  const counts = { SUPPORTED: 0, PARTIAL: 0, UNSUPPORTED: 0 };
  for (const row of rows) counts[row.status]++;
  return counts;
}

function mappedCodepoints(cmap) {
  const entries = cmap instanceof Map ? cmap : Object.entries(cmap);
  const codepoints = new Set();
  for (const [key, glyphId] of entries) {
    const codepoint = Number(key);
    if (isScalarValue(codepoint) && Number.isInteger(glyphId) && glyphId > 0) {
      codepoints.add(codepoint);
    }
  }
  return codepoints;
}

/**
 * Evaluate the Google Fonts repertoire against one font's Unicode cmap.
 * The parser supplies a full Map<number, number> or a plain object of codepoint
 * keys and positive glyph IDs. An explicitly truncated map has no verdicts.
 */
export function analyzeLanguageCoverage(model, { mode = "relaxed" } = {}) {
  const coverageMode = mode === "strict" ? "strict" : "relaxed";
  const out = {
    status: model ? "no-cmap" : "no-font",
    mode: coverageMode,
    codepointCount: 0,
    rows: [],
    counts: summarizeRows([]),
    gaps: [],
    nearMiss: { limit: NEAR_MISS_LIMIT, count: 0, rows: [], blockers: [] },
    dataset: languageDataset,
  };
  const cmap = model?.codepointToGlyphIndex;
  if (!cmap || typeof cmap !== "object" || Array.isArray(cmap)) return out;

  const mapped = mappedCodepoints(cmap);
  out.codepointCount = mapped.size;
  if (model.codepointMapTruncated === true) {
    out.status = "partial-cmap";
    return out;
  }
  if (!mapped.size) return out;

  const rows = [];
  const nearRows = [];
  const blockers = new Map();
  let nearMissCount = 0;
  for (const { id, language, name, script, scriptName, population, required, strict } of languages) {
    const codepoints = coverageMode === "strict" ? strict : required;
    const missing = codepoints.filter(codepoint => !mapped.has(codepoint));
    const hits = codepoints.length - missing.length;
    let status = "SUPPORTED";
    if (hits === 0) status = "UNSUPPORTED";
    else if (missing.length) status = "PARTIAL";
    const row = {
      id, language, name, script, scriptName, population, codepoints, missing,
      hits, status, ratio: hits / codepoints.length,
    };
    rows.push(row);

    if (status === "PARTIAL" && missing.length <= NEAR_MISS_LIMIT) {
      nearMissCount++;
      if (nearRows.length < 24) nearRows.push(row);
      for (const codepoint of missing) {
        const blocker = blockers.get(codepoint) ?? { codepoint, languages: 0, population: 0 };
        blocker.languages++;
        blocker.population += population;
        blockers.set(codepoint, blocker);
      }
    }
  }

  rows.sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status]
    || b.population - a.population || a.ratio - b.ratio || a.id.localeCompare(b.id));
  nearRows.sort((a, b) => a.missing.length - b.missing.length || b.population - a.population);
  return {
    ...out,
    status: "ready",
    rows,
    counts: summarizeRows(rows),
    gaps: rows.filter(row => row.status !== "SUPPORTED").slice(0, 14),
    nearMiss: {
      limit: NEAR_MISS_LIMIT,
      count: nearMissCount,
      rows: nearRows.slice(0, 12),
      blockers: [...blockers.values()]
        .sort((a, b) => b.languages - a.languages || b.population - a.population || a.codepoint - b.codepoint)
        .slice(0, 12),
    },
  };
}
