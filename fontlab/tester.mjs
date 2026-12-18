import { open } from "node:fs/promises";
import { basename } from "node:path";
import { sha256, build as auditedBuild } from "./engine.mjs";
import { installedEngine } from "./channels.mjs";

// The web modules resolve their language once at import. Use one language per process.
const language = process.env.FONT_TESTER_LANG === "en" ? "en" : "ru";
globalThis.document = { getElementById: () => ({ lang: language }) };
const { tr } = await import("../src/locale.js");
delete globalThis.document;
const { normalizeFontspectorReport, webFontNotice } = await import("../src/fontspector.js");
const { calculateProfileScore, scoreMethod } = await import("../src/profile-score.js");
const { checkProfiles } = await import("../src/check-profiles.js");
const { checkCaption, checkExplanation } = await import("../src/check-labels.js");
const { prepareCheckCatalog, checkGroups } = await import("../src/check-catalog.js");
const { inspectFont } = await import("../src/font-model.js");
const { analyzeLanguageCoverage } = await import("../src/languages/coverage.js");
const { bundledOfl, remoteLicenseURL } = await import("../src/license.js");
const { catalogLicense } = await import("./license.mjs");

async function readInput(path) {
  const handle = await open(path, "r");
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > 256 * 1024 * 1024) {
      throw new Error(tr("Выберите файл шрифта до 256 МБ.", "Select a font file up to 256 MB."));
    }
    const bytes = await handle.readFile();
    if (bytes.length !== stat.size || (await handle.stat()).mtimeMs !== stat.mtimeMs) {
      throw new Error(tr("Файл изменился при чтении.", "The file changed while being read."));
    }
    return bytes;
  } finally {
    await handle.close();
  }
}

export async function snapshot(path, retain = false) {
  const name = basename(path);
  const bytes = await readInput(path);
  const font = await inspectFont(bytes, retain ? {} : { loadHarfBuzz: async () => null });
  try {
    const coverage = analyzeLanguageCoverage(font);
    const summary = {
      name, sha256: sha256(bytes), format: font.format,
      title: font.fullName || [font.familyName, font.styleName].filter(Boolean).join(" ") || name,
      version: font.version, glyphs: font.glyphs.length,
      languages: coverage.status === "ready" ? coverage.counts.SUPPORTED : null,
      features: font.features.entries.length, featuresIncomplete: font.features.incomplete,
    };
    if (retain) {
      const { Viewer } = await import("./views.mjs");
      const url = remoteLicenseURL(font.license.url);
      const catalog = catalogLicense(font);
      if (catalog) {
        summary.catalogLicense = catalog;
        if (catalog.kind === "STAR") summary.licenseURL = catalog.source;
      } else if (url && !url.hash && !bundledOfl(font.license)) summary.licenseURL = url.href;
      return { name, bytes, summary, viewer: new Viewer(font, bytes, coverage) };
    }
    font.dispose();
    return { name, bytes, summary };
  } catch (error) {
    font.dispose();
    throw error;
  }
}

function describe(check) {
  return {
    id: check.id, label: checkCaption(check), explanation: checkExplanation(check) || "",
    filename: check.filename, status: check.status,
    messages: check.messages?.map(({ status, code, text }) => ({ status, code, text })),
  };
}

function findings(entries) {
  return entries.map(item => ({
    id: item.id, label: checkCaption(item), status: item.status,
    points: item.points, checks: item.checks.map(describe),
  }));
}

export async function createTester() {
  let engine = await installedEngine();
  // Accepted channel builds share the signed method 1.0 profile contract.
  const { entries } = prepareCheckCatalog(engine.checks, auditedBuild);
  const supported = new Set(entries.flatMap(item => item.profiles));
  const profiles = Object.entries(checkProfiles).filter(([id]) => supported.has(id))
    .map(([id, { label, purpose }]) => ({ id, label, purpose }));
  if (!profiles.some(p => p.id === "universal") || profiles.length !== supported.size) {
    await engine.close();
    throw new Error(tr("Неподдерживаемые профили Fontspector.", "Unsupported Fontspector profiles."));
  }
  const info = {
    version: engine.version, build: engine.build, method: scoreMethod, language,
    profiles, rules: entries.length,
  };
  const catalog = entries.map(item => ({
    ...describe(item), profiles: item.profiles.map(id => checkProfiles[id]?.label || id),
    group: checkGroups.find(g => g.id === item.group)?.label,
  }));
  return {
    info, catalog, close: () => engine.close(),
    async interrupt() {
      await engine.close();
      engine = await engine.restart();
    },
    async run(input, profile, preserve = false) {
      if (!profiles.some(p => p.id === profile)) {
        throw new Error(tr("Неизвестный профиль.", "Unknown profile."));
      }
      const group = Array.isArray(input);
      const inputs = group ? input : [input];
      const names = inputs.map(f => f.name);
      const formats = inputs.map(f => f.summary.format);
      if (group && (names.length < 2 || formats.some(f => !["TTF", "OTF"].includes(f)))) {
        throw Error(tr("Для набора нужны как минимум два TTF или OTF.", "A set needs at least two TTF or OTF files."));
      }
      if (new Set(names).size !== names.length) {
        throw Error(tr("В наборе совпадают имена файлов.", "Duplicate filenames in the set."));
      }
      const raw = await engine.check(inputs, profile);
      const report = normalizeFontspectorReport(raw, profile, engine.version, names, engine.build);
      report.completed = Date.now();
      report.webFontNotice = webFontNotice({ ...report, build: auditedBuild }, formats);
      report.assessment = calculateProfileScore(report);
      const { text, release, ...score } = report.assessment;
      const notice = report.webFontNotice ||
        (score.value === null ? tr("Недостаточно данных для оценки.", "Insufficient data for a score.") : "");
      return {
        method: scoreMethod, engine: { version: engine.version, build: engine.build },
        ...(group ? { files: inputs.map(f => f.summary) } : { file: input.summary }),
        ...(preserve ? { sourceReport: report } : {}),
        profile, score, notice, text: findings(text), release: findings(release),
        checks: report.checks.map(describe),
      };
    },
  };
}
