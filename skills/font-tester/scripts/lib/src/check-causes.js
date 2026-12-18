import { tr } from "./locale.js";
import { groupForCheck, needsReleaseFiles } from "./check-catalog.js";

const textGroups = new Set(["structure", "coverage", "layout", "outlines", "metrics", "rendering", "legibility"]);
const releaseRules = new Set([
  "adobefonts/unsupported_tables", "control_chars", "dsig", "field_values", "file_size", "googlefonts/family/file_size",
  "googlefonts/gasp",
  "googlefonts/meta/script_lang_tags", "googlefonts/version_bump", "googlefonts/vertical_metrics_regressions",
  "googlefonts/cjk_vertical_metrics_regressions", "monotype/DSIG", "monotype/unnecessary_tables",
  "name/no_copyright_on_description", "opentype/post_table_version", "soft_hyphen", "stylisticset_description",
  "unwanted_aat_tables", "unwanted_tables", "vtt_volt_data",
]);
const textRules = new Set([
  "interpolation_issues", "opentype/fvar/axis_ranges_correct", "opentype/fvar/valid_range", "varfont/duplexed_axis_reflow",
]);
const cause = (id, label, track, group) => ({ id, label, track, group });
const lineMetrics = cause("line-metrics-policy", tr("Настройки межстрочных метрик по профилю", "Line metrics for this profile"), "release", "metrics");
const repertoire = cause("missing-repertoire", tr("Неполный набор букв и диакритики", "Missing letters and marks"), "text", "coverage");
const markClass = cause("mark-glyph-class", tr("Классификация диакритики", "Mark classification"), "text", "layout");
const markPosition = cause("mark-attachment", tr("Привязка диакритики к буквам", "Mark attachment to base glyphs"), "text", "layout");
const smallCaps = cause("small-caps-substitution", tr("Подстановки капители", "Small caps substitutions"), "text", "layout");
const languageShaping = cause("language-shaping", tr("Подстановки и позиционирование в языковых тестах", "Substitution and positioning in language tests"), "text", "layout");

const aliases = new Map([
  ...["linegaps", "os2_metrics_match_hhea", "googlefonts/use_typo_metrics", "googlefonts/vertical_metrics",
    "googlefonts/cjk_vertical_metrics", "microsoft/vertical_metrics"].map(id => [id, lineMetrics]),
  ["googlefonts/glyph_coverage", repertoire],
  ["opentype/GDEF_mark_chars", markClass],
  ["missing_small_caps_glyphs", smallCaps],
  ["case_mapping", cause("case-mapping", tr("Символы для смены регистра", "Characters for case conversion"), "text", "coverage")],
  ["smart_dropout", cause("smart-dropout", tr("Тонкие штрихи при малом размере", "Thin strokes at small sizes"), "text", "rendering")],
  ["control_chars", cause("control-characters", tr("Служебные управляющие символы", "Control characters"), "release", "coverage")],
  ["stylisticset_description",
    cause("stylistic-set-description", tr("Названия стилистических наборов", "Stylistic set names"), "release", "layout")],
  ["family/win_ascent_and_descent",
    cause("win-glyph-clipping", tr("Запас высоты для глифов в метриках Windows", "Glyph clipping in Windows"), "text", "metrics")],
  ["googlefonts/tofu",
    cause("publication-sample", tr("Покрытие образцов для публикации", "Coverage of publication samples"), "release", "publication")],
  ["googlefonts/fvar_instances",
    cause("named-variation-instances", tr("Именованные начертания в таблице fvar", "Named instances in fvar"), "release", "variations")],
  ["googlefonts/STAT/axisregistry",
    cause("stat-axis-names", tr("Имена значений осей в таблице STAT", "Axis value names in STAT"), "release", "variations")],
  ["googlefonts/STAT/compulsory_axis_values",
    cause("stat-required-values", tr("Обязательные значения осей в таблице STAT", "Required axis values in STAT"), "release", "variations")],
]);

export function defaultCause(id, title = id) {
  if (aliases.has(id)) return aliases.get(id);
  const group = groupForCheck(id);
  const text = textRules.has(id) || (textGroups.has(group) && !releaseRules.has(id) && !needsReleaseFiles(id));
  return cause(id, title, text ? "text" : "release", group);
}

// Scope the cross-check match to the same file and to the mark codepoints actually reported by GDEF.
export function misplacedMarks(checks) {
  const byFile = new Map();
  for (const check of checks) {
    if (check.id !== "opentype/GDEF_mark_chars" || !check.filename) continue;
    for (const message of check.messages ?? []) {
      if (message.code !== "mark-chars" || !message.text) continue;
      const points = byFile.get(check.filename) ?? new Set();
      for (const [, value] of message.text.matchAll(/^\s*\* U\+([\dA-F]{4,6})\s+\(gid\d+\)/gim)) {
        points.add(Number.parseInt(value, 16));
      }
      byFile.set(check.filename, points);
    }
  }
  return byFile;
}

function shapingCauses(text = "") {
  const findings = new Set();
  for (const line of text.split("\n")) {
    const firstCell = /^\|\s*([^|]*)\|/.exec(line)?.[1].trim();
    if (!firstCell || /^(?:Message|[-:]+|(?:Mandatory|Auxiliary) orthography codepoints:)$/i.test(firstCell)) continue;
    if (/^The following (?:base|mark|auxiliary) characters are missing from the font:/i.test(firstCell)) findings.add(repertoire);
    else if (/^Shaper didn['’]t attach /i.test(firstCell)) findings.add(markPosition);
    else if (/^Small caps\b|\b(?:smcp|c2sc)\b/i.test(firstCell)) findings.add(smallCaps);
    else findings.add(languageShaping);
  }
  return findings.size ? [...findings] : [languageShaping];
}

export function causesForMessage(check, message, marks) {
  if (check.id === "googlefonts/glyphsets/shape_languages" && message.text) return shapingCauses(message.text);
  if (check.id === "mandatory_glyphs" && message.code === "notdef-too-many-contours") {
    return [cause("notdef-contour-recommendation", tr("Слишком много контуров в глифе .notdef", "Too many contours in the .notdef glyph"), "release", "outlines")];
  }
  if (check.id === "base_has_width" && message.code === "zero-width-bases" && message.text) {
    const known = marks.get(check.filename);
    const bullets = message.text.split("\n").filter(line => /^\s*\*/.test(line));
    const glyphs = bullets.map(line => {
      const codepoint = /^\s*\* gid\d+ \(Some\((\d+)\)\)\s*$/.exec(line)?.[1];
      return codepoint === undefined ? null : Number(codepoint);
    });
    if (known && glyphs.some(point => known.has(point))) {
      return glyphs.every(point => known.has(point)) ? [markClass] : [markClass, defaultCause(check.id, check.title)];
    }
  }
  return [defaultCause(check.id, check.title)];
}
