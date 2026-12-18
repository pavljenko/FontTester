import { Document, W, green, ink, muted, rule, lines, measure } from "./document.js";
import { reportLicense } from "./license-source.js";
import { zipReport } from "./zip.js";
import { licenseParagraphs } from "./flow.js";
import { licenseCaption, licenseLink, scopeNote } from "../license.js";
import { checkCaption } from "../check-labels.js";
import { getCheckProfile } from "../check-profiles.js";
import { tr, locale } from "../locale.js";
import { scoreMethod } from "../profile-score.js";
import { featureGroups, featureInfo, featureNotes } from "../feature-labels.js";

const margin = 38, width = W - margin * 2, end = W - margin;
const bottom = 782;
const number = new Intl.NumberFormat(locale);
const format = value => value == null ? "—" : number.format(value);
const shortDate = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });

function drawScale(pdf, y, value) {
  const colors = ["ff2a2a", "ff8a00", "ffd400", "2fd45c", "22c1ff", "2a55ff", "8a2aff"]
    .map(hex => hex.match(/../g).map(v => parseInt(v, 16)));
  pdf.rect(margin, y, width, 3.5, rule);
  const total = width * value / 100;
  for (let x = 0; x < total; x += 2) {
    const t = x * (colors.length - 1) / width;
    const i = Math.floor(t);
    const color = colors[i].map((c,j) => Math.round(c + (colors[i+1][j] - c) * (t-i)).toString(16).padStart(2, "0")).join("");
    pdf.rect(margin + x, y, Math.min(2.1, total - x), 3.5, color);
  }
}

function stationery(pdf, name, page, total) {
  // Site logo, drawn as two paths in a six-unit grid.
  pdf.op("q 3.5 0 0 -3.5 38 820 cm 0 0 0 rg 0 0 m 6 0 l 6 1 l 5 1 l 5 2 l 4 2 l 4 3 l 3 3 l 3 4 l 2 4 l 2 5 l 1 5 l 1 6 l 0 6 l h 3 6 m 6 3 l 6 6 l h f Q");
  pdf.text("Font Tester", 67, 37, 14, 2);
  pdf.text("pavljenko.ru", end, 36, 10, 1, ink, 100, true);
  pdf.link(new URL("https://pavljenko.ru/"), end-65, 24, 65, 16);
  pdf.rect(margin, 54, width, .65, ink);
  pdf.rect(margin, 796, width, .55, rule);
  pdf.text(tr("Отчёт не заменяет лицензионные условия правообладателя.",
    "This report does not replace the rights holder’s license terms."), margin, 813, 9, 1, ink, width - 58);
  pdf.text(name, margin, 826, 8, 0, muted, 380);
  pdf.text(page + " / " + total, end, 815, 9, 1, ink, 54, true);
}

// One vertical flow for metadata, findings and the original license. Reserve
// headings with their first lines and avoid leaving single lines on the next page.
class Flow {
  constructor(pdf, name) {
    this.pdf = pdf;
    this.name = name;
    this.page();
  }
  page() {
    this.pdf.page();
    this.y = 77;
    if (this.pdf.pages.length > 1) {
      this.pdf.text(this.name, margin, this.y, 9, 1, muted, 300);
      this.pdf.text(this.section || "", end, this.y, 9, 0, muted, 200, true);
      this.y += 21;
    }
  }
  need(height) {
    if (this.y + height <= bottom) return false;
    this.page();
    return true;
  }
  heading(title, reserve = 40) {
    this.section = title;
    if (!this.need(reserve + 29)) this.y += 14;
    this.pdf.rect(margin, this.y-10, 3, 12, green);
    this.pdf.text(title, margin + 10, this.y, 14, 1);
    this.y += 18;
  }
  paragraph(value, options = {}) {
    const {size = 9.5, step = 12.8, font = 0, fill = ink, x = margin, url, gap = 4} = options;
    const rows = lines(value, end - x, size, font);
    if (rows.length > 1) this.need(rows.length === 3 ? 2 * step : step);
    for (const [i,row] of rows.entries()) {
      this.need(i === rows.length-2 ? step : 0);
      this.pdf.text(row, x, this.y, size, font, fill, end - x);
      if (url) this.pdf.link(url, x, this.y - size, Math.min(end - x, measure(row, size, font)), size + 3);
      this.y += step;
    }
    this.y += gap;
  }
  field(label, value, url) {
    if (!value) return;
    const x = margin + 132;
    const rows = lines(value, end - x, 9.2);
    this.need(Math.min(3, rows.length - 1) * 12.2 + 3);
    this.pdf.rect(margin, this.y-11, width, .4, rule);
    this.pdf.text(label, margin, this.y, 9, 1, muted, 124);
    this.paragraph(value, {x, size: 9.2, step: 12.2, url, gap: 7});
  }
  licenseText(value, location) {
    this.heading(tr("Текст лицензии", "License text"), 68);
    if (location) this.paragraph(location, {size: 8.6, fill: muted, url: licenseLink(location)});
    for (const {text, kind} of licenseParagraphs(value)) {
      if (kind === "heading") {
        this.need(41);
        this.y += 3;
        this.paragraph(text, {font: 1, size: 9.8, step: 13, gap: 2});
      } else {
        this.paragraph(text, { size: 9.4, step: 12.4, gap: 4.5 });
      }
    }
  }
}

function metadata(flow, item, date) {
  const { model, file, language } = item;
  const { pdf, name } = flow;
  pdf.text(tr("Отчёт о проверке шрифта", "Font inspection report"), margin, 94, 27, 1, ink, width - 122);
  pdf.text(date, end, 93, 9, 0, muted, 112, true);
  pdf.rect(margin, 108, 48, 3, green);
  pdf.text(name, margin, 139, 18, 1, ink, width);
  const version = model.version?.replace(/^Version\s*/i, "");
  const versionLabel = version && tr("Версия ", "Version ") + version;
  const size = file.size && format(Math.round(file.size/1024)) + tr(" КБ", " KB");
  flow.y = 155;
  flow.paragraph([file.name, model.format, versionLabel, size].filter(Boolean).join("  ·  "), {fill: muted});
  flow.paragraph([model.familyName && tr("Семейство  ", "Family  ") + model.familyName,
    model.styleName && tr("Начертание  ", "Style  ") + model.styleName].filter(Boolean).join("     /     "), {gap: 7});
  const metrics = [
    [tr("Глифов", "Glyphs"), model.glyphs.length],
    [tr("Языков", "Languages"), language?.counts?.SUPPORTED],
    [model.codepointMapTruncated ? tr("Unicode · неполно", "Unicode · partial") : tr("Символов Unicode", "Unicode characters"), model.codepointToGlyphIndex.size],
    [tr("Единиц на кегль", "Units per em"), model.unitsPerEm],
    [tr("Тегов OpenType", "OpenType tags"), model.features?.entries.length],
  ];
  pdf.rect(margin, flow.y - 6, width, .55, rule);
  metrics.forEach(([label, count], i) => {
    const x = margin + i * (width + 12) / metrics.length;
    if (i) pdf.rect(x - 14, flow.y + 3, .5, 23, rule);
    const partial = i === metrics.length - 1 && model.features?.incomplete;
    pdf.text(partial ? (count ? format(count) + "+" : "—") : format(count), x, flow.y + 10, 12, 1);
    pdf.text(label, x, flow.y + 24, 8.8, 0, muted, 88);
  });
  flow.y += 34;
}

function resultSummary(flow, item, report, profileId) {
  const { pdf } = flow;
  const score = report?.assessment;
  flow.heading(tr("Проверка качества", "Quality check"), 95);
  const profile = getCheckProfile(profileId).label || profileId;
  pdf.text([tr("Профиль ", "Profile ") + profile, report?.version && "Fontspector " + report.version].filter(Boolean).join("  ·  "),
    margin, flow.y, 10, 0, muted, 335);
  if (score?.value != null) {
    const unit = tr("из 100", "out of 100");
    const suffixWidth = measure(unit, 10);
    pdf.text((score.incomplete ? "≤ " : "") + format(score.value), end - suffixWidth - 5, flow.y - 3, 27, 2, ink, 110, true);
    pdf.text(unit, end, flow.y - 3, 10, 0, muted, 90, true);
    drawScale(pdf, flow.y + 10, score.value);
  } else {
    pdf.text(tr("Нет оценки", "No score"), end, flow.y - 5, 13, 1, muted, 155, true);
    pdf.rect(margin, flow.y + 10, width, 1, rule);
  }
  flow.y += 31;
  if (!report) {
    flow.paragraph(tr("Проверка не завершена. ", "Check incomplete. ") +
      (item.validationError?.profile === profileId ? item.validationError.text :
        tr("Нет результатов для выбранного профиля.", "No results for this profile.")));
    return;
  }
  if (report.webFontNotice) {
    flow.paragraph(report.webFontNotice);
    return;
  }
  const counts = Object.entries(score.counts).filter(([,n]) => n > 0).map(([k,n]) => k + " " + n);
  flow.paragraph([tr("Всего ", "Total ") + report.checks.length, ...counts].join("   /   "), {size: 9, font: 1});
  if (report.filenames.length > 1) flow.paragraph(tr("Общий результат для набора файлов — ", "Combined results for ") + report.filenames.join(", "));
  if (report.unreportedFiles.length) flow.paragraph(tr("Движок не проверил содержимое файлов ", "Files not checked by the engine — ") + report.unreportedFiles.join(", "));
  else if (score.fatal) flow.paragraph(tr("Критическая ошибка при проверке. Балл не рассчитан.", "A fatal error prevented scoring."));
  else if (score.value == null) flow.paragraph(tr("Для оценки недостаточно результатов.", "Insufficient results for a score."));
  else if (score.incomplete) flow.paragraph(tr("Данные неполные. Указана верхняя граница балла.", "Incomplete results. The score is an upper bound."));
}

function findings(flow, score, license) {
  const { pdf } = flow;
  const groups = [[tr("Текст и отображение", "Text and rendering"), score.text],
    [tr("Требования к релизу", "Release requirements"), score.release]];
  const rows = groups.flatMap(([label, entries], group) => {
    const body = entries.map(e => ({...e, group, title: checkCaption(e)}));
    return [{ heading: label, group }, ...(body.length ? body : [{group, title: score.value == null ?
      tr("Нет данных.", "No data.") : tr("Замечаний нет.", "No issues.")}])];
  });
  // Guarantee a compact rights summary on page one even for unusually long runs.
  if (flow.y + rows.length * 14 + 108 > bottom) {
    flow.paragraph(tr("Лицензионные условия · ", "License terms · ") + licenseCaption(license), {font: 1});
    flow.paragraph(license.embedding.lines.join(" "), {fill: muted});
  }
  for (const [index,row] of rows.entries()) {
    if (row.heading) {
      flow.need(23 + Math.min(2, groups[row.group][1].length) * 14);
      flow.y += 6;
      pdf.text(row.heading, margin, flow.y, 11, 1);
      if (row.group) pdf.text(tr("Без вычета баллов", "No deductions"), end, flow.y, 8.5, 0, muted, 146, true);
      flow.y += 17;
      continue;
    }
    const lastPair = index === rows.length-2 || rows[index+2]?.heading;
    if (flow.need(lastPair ? 14 : 0)) {
      pdf.text(groups[row.group][0], margin, flow.y, 11, 1);
      flow.y += 17;
    }
    const color = {WARN: "8a4c00", INFO: muted}[row.status] || "aa321b";
    if (row.status) pdf.text(row.status, margin, flow.y, 8.3, 1, color);
    if (row.points) pdf.text("−" + format(row.points), end, flow.y, 9.3, 1, ink, 37, true);
    pdf.text(row.title, row.status ? margin+44 : margin, flow.y, 9.4, 0, row.status ? ink : muted, width - 85);
    flow.y += 14;
  }
}

function licenseDetails(flow, license, source) {
  flow.heading(tr("Лицензионные условия", "License terms"), 61);
  if (source?.kind) {
    flow.paragraph(source.kind + " · " + source.source, {font: 1, url: licenseLink(source.source)});
    if (source.warning) flow.paragraph(source.warning);
    flow.paragraph(source.note, {fill: muted, size: 9, gap: 9});
  }
  flow.paragraph(licenseCaption(license), {font: 1, size: 10.4});
  flow.paragraph(license.embedding.lines.join(" "));
  flow.paragraph(scopeNote, {fill: muted, size: 8.8, step: 11.6, gap: 11});
  flow.field(tr("Встраивание · OS/2 fsType", "Embedding · OS/2 fsType"), license.embedding.code);
  const long = license.text.length > 420 || license.text.split("\n").length > 5;
  for (const {label, value, source: field} of license.records) {
    if (field === "name ID 13" && long) continue;
    flow.field(label, value, licenseLink(value));
  }
  if (long) {
    flow.heading(tr("Текст лицензии из файла", "License text from the file"), 37);
    for (const block of licenseParagraphs(license.text)) flow.paragraph(block.text, {font: block.kind === "heading" ? 1 : 0});
  }
  if (source && !source.kind) {
    flow.need(source.text ? 117 : 27);
    flow.paragraph(source.note, {fill: muted, size: 9});
  }
  if (source?.text) flow.licenseText(source.text, source.source);
}

function featureDetails(flow, features) {
  if (!features || (!features.incomplete && !features.entries.length)) return;
  const { pdf } = flow;
  flow.heading(tr("Функции OpenType", "OpenType features"), 94);
  if (features.incomplete) flow.paragraph(tr("Часть данных не удалось прочитать.", "Some data could not be read."));
  if (!features.entries.length) return;
  flow.paragraph(tr("GSUB заменяет глифы. GPOS меняет их положение. Общие правила не означают, что теги взаимозаменяемы.",
    "GSUB replaces glyphs. GPOS positions them. Shared rules do not make tags interchangeable."), {size: 9, fill: muted});
  const entries = features.entries.map(entry => ({ entry, ...featureInfo(entry) }));
  for (const [id, ru, en] of featureGroups) {
    const rows = entries.filter(row => row.group === id);
    if (!rows.length) continue;
    function groupTitle() {
      pdf.rect(margin, flow.y - 7, width, 18, "f4f4f4");
      pdf.text(tr(ru, en), margin + 6, flow.y + 5, 10, 1);
      flow.y += 27;
    }
    flow.need(86);
    groupTitle();
    for (let i = 0; i < rows.length; i++) {
      const {entry, title, description} = rows[i];
      if (!title) {
        if (flow.need(20)) groupTitle();
        // Keep runs of unlabelled tags compact and in their original order.
        for (let col = 0; col < 9; col++) {
          if (col && (!rows[i+1] || rows[i+1].title)) break;
          if (col) i++;
          pdf.text(rows[i].entry.tag.replaceAll(" ", "·"), margin + col * width / 9, flow.y, 10, 1);
        }
        flow.y += 20;
        continue;
      }
      const notes = featureNotes(entry);
      const x = margin + 82;
      const text = lines(description, end - x, 9);
      const extra = notes ? lines(notes, end - x, 8.5) : [];
      if (flow.need(14 + text.length * 12 + Math.min(extra.length, 2) * 11)) groupTitle();
      pdf.text(entry.tag.replaceAll(" ", "·"), margin, flow.y, 10, 1);
      pdf.text(entry.tables.join(" / "), margin, flow.y + 12, 8, 0, muted, 75);
      pdf.text(title, x, flow.y, 10, 1, ink, end - x);
      flow.y += 12;
      flow.paragraph(description, {x, size: 9, step: 12, gap: 0});
      if (notes) flow.paragraph(notes, {x, size: 8.5, step: 11, fill: muted, gap: 0});
      pdf.rect(margin, flow.y - 4, width, .4, rule);
      flow.y += 10;
    }
  }
}

export function createReport(doc, item, profileId, source, report = item.reports.get(profileId)) {
  const name = item.model.fullName || item.model.familyName || item.file.name;
  const pdf = new Document(doc);
  const flow = new Flow(pdf, name);
  metadata(flow, item, shortDate.format(report?.completed || Date.now()));
  resultSummary(flow, item, report, profileId);
  if (report && !report.webFontNotice) findings(flow, report.assessment, item.model.license);
  licenseDetails(flow, item.model.license, source);
  featureDetails(flow, item.model.features);
  pdf.pages.forEach((p, i) => {
    pdf.current = p;
    stationery(pdf, item.file.name, i + 1, pdf.pages.length);
  });
  return pdf.finish("Font Tester — " + name);
}

export function reportData(item, profileId, source, report = item.reports.get(profileId)) {
  const { model, file, language } = item;
  const { license } = model;
  const assessment = report?.assessment;
  const reasons = entries => entries?.map(reason => ({
    id: reason.id, title: checkCaption(reason), group: reason.group,
    status: reason.status, points: reason.points,
    results: reason.checks.map(check => ({ id: check.id, filename: check.filename })),
  })) ?? [];
  return {
    schemaVersion: 1, tool: "Font Tester", locale, generatedAt: new Date().toISOString(),
    font: { filename: file.name, sizeBytes: file.size, format: model.format, version: model.version,
      fullName: model.fullName, family: model.familyName, style: model.styleName,
      glyphs: model.glyphs.length, languages: language?.counts?.SUPPORTED ?? null,
      unicodeCharacters: model.codepointToGlyphIndex.size, partialCmap: !!model.codepointMapTruncated,
      unitsPerEm: model.unitsPerEm },
    openType: model.features && { count: model.features.entries.length, incomplete: model.features.incomplete,
      features: model.features.entries.map(entry => ({ ...entry, ru: featureInfo(entry, "ru"), en: featureInfo(entry, "en") })) },
    profile: profileId, engine: { name: "Fontspector", version: report?.version ?? null, build: report?.build ?? null },
    completedAt: report?.completed ? new Date(report.completed).toISOString() : null,
    files: report?.filenames ?? [file.name], unreportedFiles: report?.unreportedFiles ?? [file.name],
    webFontNotice: report?.webFontNotice || null,
    error: !report && item.validationError?.profile === profileId ? item.validationError.text : null,
    score: { method: scoreMethod, value: assessment?.value ?? null, maximum: 100,
      incomplete: !assessment || assessment.incomplete || assessment.value == null,
      loss: assessment?.loss ?? null, evaluated: assessment?.evaluated ?? 0, expected: assessment?.expected ?? null },
    counts: assessment?.counts ?? {}, text: reasons(assessment?.text), release: reasons(assessment?.release),
    checks: report?.checks ?? [],
    license: { ...license, external: source, notice: tr("Отчёт не заменяет лицензионные условия правообладателя.",
      "This report does not replace the rights holder’s license terms.") },
  };
}

function download(doc, blob, filename) {
  const link = doc.createElement("a");
  link.download = filename;
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

// Both files use the same profile result, even if the user switches tabs.
export function reportFiles(doc, item, profileId, source, report = item.reports.get(profileId)) {
  const data = reportData(item, profileId, source, report);
  const json = new Blob([JSON.stringify(data, (_, v) => typeof v === "bigint" ? v.toString() : v, 2)], { type: "application/json" });
  const base = item.file.name.replace(/\.[^.]+$/, "").replace(/^[.\s]+/, "")
    .replace(/[\\/:*?"<>|\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, "_");
  const stem = (Array.from(base).slice(0, 96).join("") || "Font") + "-" + profileId.replace(/[^\w-]/g, "_");
  const pdf = createReport(doc, item, profileId, source, report);
  return { pdf, json, stem };
}

export async function saveReport(doc, item, profileId, loadRemote) {
  const report = item.reports.get(profileId);
  const source = await reportLicense(item.model, loadRemote);
  if (item.closed) return;
  const files = reportFiles(doc, item, profileId, source, report);
  const zip = await zipReport(files);
  if (!item.closed) {
    download(doc, zip, files.stem + ".zip");
    return source;
  }
}
