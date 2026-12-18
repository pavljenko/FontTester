import { tr, locale, english } from "./locale.js";
import { button, icon } from "./controls.js";
import { licenseCaption, licenseLink, scopeNote } from "./license.js";
import { catalogLicense } from "./catalog-license.js";

const number = new Intl.NumberFormat(locale);
const samples = [
  [tr("Кириллица", "Cyrillic"), "Нобельфайк"],
  [tr("Латиница", "Latin"), "Handgloves"],
  [tr("Цифры", "Digits"), "0123456789"],
];

export function samplesForFont(cmap) {
  const available = samples.filter(([, word]) => Array.from(word).every(letter => cmap.get(letter.codePointAt(0))));
  if (english && available[1] === samples[1]) [available[0], available[1]] = [available[1], available[0]];
  if (available.some(([, word]) => /\p{L}/u.test(word))) return available;
  const symbols = [];
  for (const [cp, gid] of cmap) {
    if (!gid || cp > 0x10ffff) continue;
    const letter = String.fromCodePoint(cp);
    if (/[\p{L}\p{S}\p{Co}]/u.test(letter)) symbols.push(letter);
    if (symbols.length === 8) break;
  }
  if (symbols.length) available.unshift([tr("Знаки", "Symbols"), symbols.join("")]);
  return available;
}

function specimenGuides(doc, model) {
  const origin = doc.createElement("span");
  origin.className = "ft-guide-origin";
  origin.setAttribute("aria-hidden", "true");
  const labels = [];
  for (const [key, name] of [
    ["ascender", tr("Верхние выносные элементы", "Ascender")],
    ["capHeight", tr("Высота заглавных", "Cap height")],
    ["xHeight", tr("Высота строчных", "x-height")],
    ["baseline", tr("Базовая линия", "Baseline")],
    ["descender", tr("Нижние выносные элементы", "Descender")],
  ]) {
    const value = model.specimenMetrics[key];
    if (value === null) continue;
    const guide = doc.createElement("span");
    guide.className = "ft-guide";
    guide.dataset.metric = key;
    guide.style.top = -value / model.unitsPerEm + "em";
    origin.append(guide);
    labels.push(name + " — " + number.format(value));
  }
  return { origin, description: labels.join("\n") };
}

// Canvas and the input use the same loaded FontFace. Include overhangs on
// either side of the centered advance, accents and the font's baseline offset.
export function specimenLayout(metrics, guides, unitsPerEm, { width, height, maximum, leading }) {
  const em = maximum;
  const span = Math.max(metrics.width, 2 * (metrics.actualBoundingBoxLeft || 0), 2 * (metrics.actualBoundingBoxRight || 0));
  const top = Math.max(0, metrics.actualBoundingBoxAscent || 0);
  const bottom = Math.max(0, metrics.actualBoundingBoxDescent || 0);
  const ascent = metrics.fontBoundingBoxAscent ?? em * .8;
  const descent = metrics.fontBoundingBoxDescent ?? em * .2;
  const offset = (ascent - descent) / 2;
  const lines = Object.values(guides).map(value => value * em / unitsPerEm);
  const lineHeight = Math.max(leading, (ascent + descent) / em,
    2 * (Math.max(top, ...lines) - offset) / em,
    2 * (Math.max(bottom, -Math.min(...lines)) + offset) / em);
  const scale = Math.min(1, span ? width / span : 1, top + bottom ? height / (top + bottom) : 1, leading / lineHeight);
  return { pixels: Math.max(1, Math.floor(maximum * scale)), lineHeight };
}

function specimen(doc, item) {
  const { model } = item;
  const options = samplesForFont(model.codepointToGlyphIndex);
  const saved = item.specimen ??= { text: options[0]?.[1] || "", size: null };
  const section = doc.createElement("section");
  section.className = "ft-specimen";
  section.setAttribute("aria-label", tr("Образец шрифта", "Font specimen"));
  const tools = doc.createElement("div");
  tools.className = "ft-specimen-tools";
  const choices = doc.createElement("div");
  choices.className = "ft-segments";
  const stage = doc.createElement("div");
  stage.className = "ft-specimen-stage";
  const limit = doc.createElement("span");
  limit.className = "ft-specimen-limit";
  limit.setAttribute("aria-hidden", "true");
  const context = doc.createElement("canvas").getContext("2d");
  if (context) context.textAlign = "center";
  const { origin, description } = specimenGuides(doc, model);
  const field = doc.createElement("input");
  field.className = "ft-specimen-text";
  field.setAttribute("aria-label", tr("Текст образца", "Specimen text"));
  field.title = tr("Нажмите, чтобы набрать свой текст\n\n", "Click to type your own text\n\n") + description;
  field.setAttribute("aria-description", description);
  field.placeholder = tr("Ваш текст", "Your text");
  field.spellcheck = false;
  field.autocomplete = "off";
  field.dir = "auto";
  field.style.fontFamily = JSON.stringify(model.fontFamily);
  field.value = saved.text;
  const size = doc.createElement("input");
  size.type = "range";
  size.min = "16";
  size.max = "160";
  size.setAttribute("aria-label", tr("Размер образца в пикселях", "Specimen size in pixels"));
  const readout = doc.createElement("span");
  const scale = doc.createElement("div");
  scale.className = "ft-scale";
  const reset = button(doc, "", "ft-icon-btn", () => {
    saved.size = null;
    field.value = options[0]?.[1] || "";
    update();
  }, "restart");
  reset.title = tr("Вернуть исходный образец и размер", "Reset sample text and size");
  reset.setAttribute("aria-label", reset.title);
  scale.append(size, readout, reset);

  function rememberText() {
    saved.text = field.value;
    for (const [index, control] of [...choices.children].entries()) {
      control.setAttribute("aria-pressed", String(options[index][1] === saved.text));
    }
  }
  function applySize(pixels) {
    // Ultra-wide samples on narrow screens can need less than the usual 16 px.
    if (pixels < Number(size.min)) size.min = String(pixels);
    size.value = String(pixels);
    stage.style.fontSize = size.value + "px";
    readout.textContent = size.value + " px";
    size.setAttribute("aria-valuetext", readout.textContent);
  }
  function update() {
    rememberText();
    if (!field.isConnected || !limit.clientWidth) return;
    const style = doc.defaultView.getComputedStyle(limit);
    const maximum = Math.round(parseFloat(style.fontSize));
    const leading = Number(style.getPropertyValue("--ft-sample-leading"));
    if (context) context.font = maximum + "px " + field.style.fontFamily;
    const metrics = context?.measureText(saved.text) ?? { width: 0 };
    const { pixels, lineHeight } = specimenLayout(metrics, model.specimenMetrics, model.unitsPerEm, {
      width: limit.clientWidth, height: limit.clientHeight, maximum, leading,
    });
    field.style.lineHeight = String(lineHeight);
    applySize(saved.size ?? pixels);
    if (!field.matches(":focus")) field.scrollLeft = 0;
  }
  for (const [label, text] of options) {
    const choice = button(doc, label, "", () => {
      field.value = text;
      update();
    });
    choices.append(choice);
  }
  field.addEventListener("input", update);
  size.addEventListener("input", () => {
    saved.size = Number(size.value);
    applySize(saved.size);
    field.scrollLeft = 0;
  });
  tools.append(choices, scale);
  stage.append(origin, field);
  section.append(tools, limit, stage);
  // The limit tracks the container width, not the height of the resized input.
  const observer = new ResizeObserver(() => {
    if (!field.isConnected) observer.disconnect();
    else update();
  });
  observer.observe(limit);
  rememberText();
  return section;
}

export function licenseSection(doc, item) {
  const { license } = item.model;
  const section = doc.createElement("section");
  section.className = "ft-license";
  const title = doc.createElement("h2");
  title.textContent = tr("Лицензионные условия", "License terms");
  const caption = doc.createElement("p");
  caption.className = "ft-license-caption";
  const catalog = item.starDetails ?? catalogLicense(item.model);
  caption.textContent = catalog ? catalog.kind : licenseCaption(license);
  const url = licenseLink(catalog?.source ?? license.url);
  if (url) {
    const link = doc.createElement("a");
    link.href = url.href;
    link.textContent = catalog ? tr("Условия на сайте автора ↗", "Terms on the author’s site ↗") : url.hostname + " ↗";
    link.title = url.href;
    link.rel = "noopener noreferrer";
    link.target = "_blank";
    caption.append(" ", link);
  }
  const embed = doc.createElement("div");
  const label = doc.createElement("strong");
  label.textContent = tr("Встраивание в документы", "Document embedding");
  const description = doc.createElement("p");
  description.textContent = license.embedding.lines.join(" ");
  embed.append(label, description);
  const note = doc.createElement("p");
  note.className = "ft-muted";
  note.textContent = scopeNote;
  const details = doc.createElement("details");
  details.className = "ft-disclosure";
  const summary = doc.createElement("summary");
  summary.textContent = tr("Текст лицензии и метаданные", "License text and metadata");
  const facts = doc.createElement("dl");
  const rows = [...license.records, { label: tr("Встраивание", "Embedding"), source: "OS/2 fsType", value: license.embedding.code }];
  for (const { label, source, value } of rows) {
    const dt = doc.createElement("dt");
    dt.textContent = label + " · " + source;
    const dd = doc.createElement("dd");
    dd.dir = "auto";
    dd.textContent = value;
    facts.append(dt, dd);
  }
  details.append(summary, facts);
  section.append(title, caption);
  if (catalog) {
    const guidance = doc.createElement("p");
    guidance.textContent = catalog.warning || catalog.note;
    section.append(guidance);
    if (item.starDetails) {
      const status = doc.createElement("p");
      status.className = "ft-muted";
      status.setAttribute("role", "status");
      status.textContent = catalog.note;
      section.append(status);
    }
  }
  section.append(embed, note, details);
  if (catalog?.text) {
    const terms = doc.createElement("details");
    terms.className = "ft-disclosure";
    const heading = doc.createElement("summary");
    heading.textContent = tr("Текст STAR из отчёта", "STAR text from the report");
    const body = doc.createElement("div");
    body.className = "ft-star-terms";
    body.textContent = catalog.text;
    terms.append(heading, body);
    section.append(terms);
  }
  return section;
}

export function renderOverview(pane, item, reportBar, openFeatures) {
  const doc = pane.ownerDocument;
  const model = item.model;
  const summary = doc.createElement("div");
  summary.className = "ft-overview";
  const info = doc.createElement("section");
  const title = doc.createElement("h2");
  title.textContent = tr("О шрифте", "About the font");
  const facts = doc.createElement("dl");
  facts.className = "ft-facts";
  for (const [label, value] of [
    [tr("Семейство", "Family"), model.familyName || "—"],
    [tr("Начертание", "Style"), model.styleName || "—"],
    [tr("Формат", "Format"), model.format],
    [tr("Единиц на кегль", "Units per em"), number.format(model.unitsPerEm)],
    [tr("Символов Unicode", "Unicode characters"), number.format(model.codepointToGlyphIndex.size) + (model.codepointMapTruncated ? tr(" · неполная карта", " · partial map") : "")],
  ]) {
    const term = doc.createElement("dt");
    const detail = doc.createElement("dd");
    term.textContent = label;
    detail.textContent = value;
    facts.append(term, detail);
  }
  const featureTerm = doc.createElement("dt");
  featureTerm.textContent = tr("Функции OpenType", "OpenType features");
  const featureValue = doc.createElement("dd");
  const count = model.features.entries.length;
  const featureLink = button(doc, model.features.incomplete && !count ? "—" : number.format(count) + (model.features.incomplete ? "+" : ""),
    "ft-feature-link", openFeatures);
  featureLink.setAttribute("aria-label", featureTerm.textContent + " · " + featureLink.textContent);
  featureLink.append(icon(doc, "next"));
  featureValue.append(featureLink);
  facts.append(featureTerm, featureValue);
  info.append(title, facts);
  summary.append(info, licenseSection(doc, item), reportBar);
  if (model.fontFamily) pane.replaceChildren(specimen(doc, item), summary);
  else {
    const notice = doc.createElement("p");
    notice.className = "ft-muted";
    notice.textContent = tr("Браузер не открыл шрифт для набора. Контуры можно посмотреть в обзоре глифов.", "The browser could not load this font for typing. Check the outlines in the glyph overview.");
    pane.replaceChildren(notice, summary);
  }
}
