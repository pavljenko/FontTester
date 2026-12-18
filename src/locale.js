// The site selects its language server-side. Resolve it once, before rendering.
const hostLanguage = typeof document !== "undefined" && document.getElementById("sp-font-tester")?.lang;
export const english = typeof document !== "undefined" && (hostLanguage ? /^en\b/i.test(hostLanguage) :
  document.body?.dataset.multiLang === "true" || /^en\b/i.test(document.documentElement.lang));
export const locale = english ? "en" : "ru";
export const tr = (ru, en) => english ? en : ru;
