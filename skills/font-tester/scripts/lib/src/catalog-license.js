import { licenseLink } from "./license.js";
import { locale } from "./locale.js";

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
    return { kind: "STAR", language: lang,
      warning: tr("Лицензию STAR выдают конкретному физическому лицу или организации. Перед использованием шрифта уточните у правообладателя, распространяется ли лицензия на вас.",
                  "A STAR license is issued to a specific individual or organization. Before using the font, check with the rights holder that the license covers your use."),
      note: tr("Сверьте условия с именным экземпляром.", "Check your signed copy.") };
  }
  if (!spPath && !sp) return null;
  const explicit = spPath || /\blicen[cs]e\s*:\s*SP\b|\bSP (?:Simplified|Free) Font License\b/i.test(text);
  return { kind: "SP", language: lang,
    note: explicit
      ? tr("В файле указана лицензия SP. Сверьте условия упрощённой лицензии для этой версии шрифта на сайте автора.",
           "This file indicates an SP license. Check the simplified license for this version on the author's site.")
      : tr("Условия разных выпусков SP могут отличаться. Проверьте, действует ли упрощённая лицензия для этой версии, и сверьтесь с документами из комплекта.",
           "Terms may vary between SP releases. Check whether the simplified license applies to this version and consult the supplied documents.") };
}

