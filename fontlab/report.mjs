// Desktop adapter. Use the same layout, schema, rights information and ZIP
// writer as the website without starting a browser or opening the input again.
import { readFileSync } from "node:fs";
import { link, mkdtemp, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { deflateRawSync, gunzipSync } from "node:zlib";
import { faces } from "../src/pdf/faces.js";
import { reportData, reportFiles } from "../src/pdf/report.js";
import { licenseSource } from "../src/pdf/license-source.js";
import { zipReport } from "../src/pdf/zip.js";
import { tr } from "../src/locale.js";
import { sha256 } from "./engine.mjs";
import { catalogLicense, licenseRequest, starSource } from "./license.mjs";

const version = readFileSync(new URL("./VERSION", import.meta.url), "utf8").trim();
// This process is private to the editor. The original faces on disk, including
// the Tektur logo and score numerals, stay untouched.
const extended = JSON.parse(gunzipSync(readFileSync(new URL("./report-faces.json.gz", import.meta.url))));
faces.splice(0, 2, ...extended);
globalThis.pako ??= { deflateRaw: deflateRawSync };

function printable(value) {
  if (typeof value !== "string") return value;
  return Array.from(value, c => (
    /\s/u.test(c) || faces[0].cmap[c] && faces[1].cmap[c] ? c :
      "[U+" + c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0") + "]"
  )).join("");
}

function displayCopy(data) {
  return JSON.parse(JSON.stringify(data, (_, value) => printable(value)));
}

function origin(input) {
  const { name, summary, meta } = input;
  const source = { type: "file", filename: name, sha256: summary.sha256 };
  if (!meta) return source;
  if (meta.sha256 !== summary.sha256 || meta.source !== "fontlab") throw Error("FontLab export SHA-256");
  // Deliberately omit the document ID, workspace, settings and filesystem.
  return { ...source, type: "fontlab", fontlabVersion: meta.version, exportedAt: meta.time,
    exportProfile: meta.exportProfile, master: meta.master, layer: meta.layer, instance: meta.instance };
}

export async function makeArchive(inputs, result, { primary = 0, licenseURL, request = licenseRequest } = {}) {
  const report = result.sourceReport;
  const input = inputs[primary];
  const summaries = result.files ?? [result.file];
  if (!input || !report || !input.viewer || inputs.length !== summaries.length ||
      inputs.some((item, i) => item.summary.sha256 !== summaries[i].sha256 || item.name !== report.filenames[i])) {
    throw Error(tr("Изменился состав отчёта. Повторите проверку.", "Report inputs changed. Check again."));
  }
  const sources = inputs.map(origin);
  const model = input.viewer.model;
  const item = { file: { name: input.name, size: input.bytes.length }, model, language: input.viewer.coverage.relaxed };
  const authorized = !!licenseURL && licenseURL === input.summary.licenseURL;
  const catalog = catalogLicense(model);
  let source;
  if (catalog?.kind === "STAR") {
    source = await starSource(catalog, authorized && licenseURL === catalog.source, request);
  } else {
    source = catalog ?? await licenseSource(model.license, authorized, request);
  }
  const data = reportData(item, report.profile, source, report);
  data.applicationVersion = version;
  data.font.sha256 = input.summary.sha256;
  data.source = sources[primary];
  data.sources = sources;

  // If a glyph is still unavailable, show its code in the printed version.
  // Keep the original strings, including metadata and messages, in JSON.
  const display = { ...item, file: displayCopy(item.file), model: { ...model,
    fullName: printable(model.fullName), version: printable(model.version),
    familyName: printable(model.familyName), styleName: printable(model.styleName),
    license: displayCopy(model.license), features: displayCopy(model.features),
  } };
  const pdfReport = { ...report, filenames: report.filenames.map(printable),
    unreportedFiles: report.unreportedFiles.map(printable) };
  const printedSource = displayCopy(source);
  const { pdf, stem } = reportFiles(null, display, report.profile, printedSource, pdfReport);
  const json = new Blob([JSON.stringify(data, (_, v) => typeof v === "bigint" ? v.toString() : v, 2)]);
  const zip = await zipReport({ stem, pdf, json });
  const bytes = Buffer.from(await zip.arrayBuffer());
  return { stem, bytes, sha256: sha256(bytes), size: bytes.length };
}

export async function writeArchive(directory, inputs, result, options) {
  const { stem, bytes, sha256: digest, size } = await makeArchive(inputs, result, options);
  await writeFile(join(directory, "report.zip"), bytes, { flag: "wx", mode: 0o600, flush: true });
  return { stem, sha256: digest, size };
}

// Command line never overwrites an existing destination, even if it appeared
// after the check started. The GUI handles approved replacement separately.
export async function saveNewArchive(target, inputs, result) {
  if (!/\.zip$/i.test(basename(target))) throw Error("Expected a .zip output filename");
  const directory = await mkdtemp(join(dirname(target), ".font-tester-"));
  try {
    const saved = await writeArchive(directory, inputs, result);
    await link(join(directory, "report.zip"), target);
    return saved;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
