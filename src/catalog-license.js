import { licenseLink } from "./license.js";
import { locale } from "./locale.js";

const starPage = "https://pavljenko.ru/page/licenses";
const localized = (page, lang) => page + (lang === "en" ? "?lang=en" : "");
export const isStarPage = href => href === starPage || href === localized(starPage, "en");

// Metadata is a routing hint, never a proof of ownership or the terms of a purchase.
export function catalogLicense({ license, familyName, fullName }, lang = locale) {
  const tr = (ru, en) => lang === "en" ? en : ru;
  const field = id => license.records.find(r => r.source === "name ID " + id)?.value || "";
  if (!/\bSasha\s+Pavljenko\b/i.test(field(9))) return null;
  const text = license.text;
  if (/\b(?:OFL|SIL Open Font License|Open Font License|GNU|GPL|Apache|Creative Commons)\b/i.test(text)) return null;
  const url = licenseLink(license.url);
  const site = url && ["pavljenko.ru", "www.pavljenko.ru"].includes(url.hostname) && !url.port &&
    (!url.search || /^\?lang=(ru|en)$/.test(url.search)) && !url.hash;
  const path = site ? url.pathname.replace(/\/$/, "") : "";
  const names = [familyName, fullName].filter(Boolean).join(" ");
  const star = /\bSTAR\b/i.test(names) || /\bSTAR\s+(?:font\s+)?licen[cs]e\b|\blicen[cs]e\s*:\s*STAR\b/i.test(text);
  const sp = /\bSP\b/i.test(names) || /\blicen[cs]e\s*:\s*SP\b|\bSP (?:Simplified|Free) Font License\b/i.test(text);
  const starPath = ["/page/licenses", "/blogs/legal/license"].includes(path);
  const spPath = path === "/page/sp";
  if (star && (sp || spPath)) return null;
  const authorSite = [field(11), field(12)].some(value => /^(?:https?:\/\/)?(?:www\.)?pavljenko\.ru\/?$/i.test(value));
  const home = /^(?:https?:\/\/)?(?:www\.)?pavljenko\.ru\/?$/i.test(license.url);
  if (star && (starPath || (authorSite && (!license.url || home)))) {
    return { kind: "STAR", source: localized(starPage, lang), language: lang,
      warning: tr("Лицензию STAR выдают конкретному физическому лицу или организации. Перед использованием шрифта уточните у правообладателя, распространяется ли лицензия на вас.",
                  "A STAR license is issued to a specific individual or organization. Before using the font, check with the rights holder that the license covers your use."),
      note: tr("Для отчёта можно запросить текущий текст лицензии STAR на сайте автора. Он не заменяет ваш именной экземпляр.",
               "You can request the current STAR license from the author's site for this report. It does not replace your personal copy.") };
  }
  if (!spPath && !sp) return null;
  const explicit = spPath || /\blicen[cs]e\s*:\s*SP\b|\bSP (?:Simplified|Free) Font License\b/i.test(text);
  return { kind: "SP", source: localized("https://pavljenko.ru/page/sp", lang), language: lang,
    note: explicit
      ? tr("В файле указана лицензия SP. Сверьте условия упрощённой лицензии для этой версии шрифта на сайте автора.",
           "This file indicates an SP license. Check the simplified license for this version on the author's site.")
      : tr("Условия разных выпусков SP могут отличаться. Проверьте, действует ли упрощённая лицензия для этой версии, и сверьтесь с документами из комплекта.",
           "Terms may vary between SP releases. Check whether the simplified license applies to this version and consult the supplied documents.") };
}

// Only the inert template used by the STAR reader. No script execution, PDF,
// embedded URLs, page-wide text or fallback to a different language.
export function extractStarText(page, lang) {
  const starts = [...page.matchAll(/<template\s+id=["']spLicenseBodySource["']\s*>/gi)];
  if (starts.length !== 1) throw Error("STAR template");
  const start = starts[0].index + starts[0][0].length;
  const end = page.indexOf("</template>", start);
  if (end < start || end - start > 256 * 1024) throw Error("STAR template size");
  const html = page.slice(start, end);
  const entities = { amp: "&", lt: "<", gt: ">", nbsp: " ", quot: '"', apos: "'", ndash: "–", mdash: "—",
    laquo: "«", raquo: "»", copy: "©", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" };
  const stack = [];
  const raw = html.replace(/<(\/?)([a-z][\w-]*)(?:\s+[^<>]*)?\/?>/gi, (_, close, tag) => {
    tag = tag.toLowerCase();
    if (tag === "br") return "\n";
    if (!/^(?:p|h[1-6]|blockquote|span|a|strong|em|b|i|u|sup|sub|div|section)$/.test(tag)) throw Error("STAR markup");
    if (!close) stack.push(tag);
    else if (stack.pop() !== tag) throw Error("STAR structure");
    return /^(?:p|h[1-6]|blockquote|div|section)$/.test(tag) ? "\n\n" : "";
  });
  if (stack.length || /[<>]/.test(raw)) throw Error("STAR incomplete");
  const text = raw.replace(/&(#x[\da-f]+|#\d+|[a-z][a-z0-9]+);/gi, (_, key) => {
    if (key[0] === "#") return String.fromCodePoint(Number(key.slice(1).replace(/^x/i, "0x")));
    if (!Object.hasOwn(entities, key)) throw Error("STAR entity");
    return entities[key];
  }).replace(/[^\S\n]+/gu, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  const cyrillic = (text.match(/[а-яё]/gi) || []).length;
  if (text.length < 500 || new TextEncoder().encode(text).length > 96 * 1024 || /[\u0000\ufffd]/.test(text) ||
      !/\bSTAR\b/i.test(text) || (lang === "en"
        ? !/\blicen[cs]e\b/i.test(text) || cyrillic > text.length / 5
        : !/лицензи/i.test(text) || cyrillic < text.length / 5)) throw Error("STAR content");
  return text;
}

export async function starSource(reference, requested, request) {
  if (!requested) return reference;
  const { source, language } = reference;
  const tr = (ru, en) => language === "en" ? en : ru;
  try {
    if (reference.kind !== "STAR" || !isStarPage(source) || source !== localized(starPage, language)) throw Error("STAR URL");
    const response = await request(source, { signal: AbortSignal.timeout(9000), redirect: "error", star: true });
    if (!response.ok || !/^text\/html\b/i.test(response.headers.get("content-type"))) throw Error("STAR page");
    const text = extractStarText(await response.text(), language);
    return { ...reference, text, fetchedAt: new Date().toISOString(),
      note: tr("Текст STAR с сайта автора на момент загрузки. Сверьте условия с вашим экземпляром лицензии.",
               "STAR text from the author's website at retrieval. Check it against your own license.") };
  } catch {
    return { ...reference, note: tr("Не удалось получить текст STAR. Сверьте условия на сайте автора.",
                                   "Could not retrieve the STAR text. Check the author's site.") };
  }
}
