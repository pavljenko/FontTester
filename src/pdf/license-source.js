import { tr } from "../locale.js";
import { bundledOfl, remoteLicenseURL } from "../license.js";
import { catalogLicense, starSource } from "../catalog-license.js";
import { ofl } from "./faces.js";

const limit = 96 * 1024;
const unavailable = tr("Получить текст лицензии по указанному адресу не удалось.", "Could not retrieve the license text from the specified URL.");

function extractText(raw, type) {
  let text = raw;
  if (type === "text/html") {
    // Keep markup inert and exclude navigation, consent forms and scripts.
    const template = document.createElement("template");
    template.innerHTML = raw;
    const content = template.content;
    content.querySelectorAll("script,style,svg,noscript,nav,form,footer,aside,button,iframe").forEach(n => n.remove());
    const main = content.querySelector("article,main,[role=main]") || content.querySelector("pre");
    if (!main) return "";
    main.querySelectorAll("p,li,br,h1,h2,h3,h4,div,section").forEach(n => n.after("\n"));
    text = main.textContent;
  }
  text = text.trim().replace(/\r\n?/g, "\n").replace(/\n(?:[ \t]*\n)+/g, "\n\n");
  if (text.length < 100 || /[\0\ufffd]/.test(text) || !/licen[cs]|copyright|redistribut|лиценз|правооблад|условия использования/i.test(text)) return "";
  return text;
}

async function boundedText(response, maximum) {
  if (!response.body || Number(response.headers.get("content-length")) > maximum) throw Error("License size");
  const reader = response.body.getReader();
  const parts = [];
  let bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if ((bytes += value.length) > maximum) {
      await reader.cancel();
      throw Error("License size");
    }
    parts.push(value);
  }
  return new Blob(parts).text();
}

export async function reportLicense(model, requested, request = fetch) {
  const reference = catalogLicense(model);
  if (!reference) return licenseSource(model.license, requested, request);
  if (reference.kind === "SP") return reference;
  return starSource(reference, requested, async (href, { signal }) => {
    const response = await request(href, { signal, mode: "cors", credentials: "omit", redirect: "error",
      cache: "no-store", referrerPolicy: "no-referrer" });
    return { ok: response.ok, headers: response.headers, text: () => boundedText(response, 1024 * 1024) };
  });
}

export async function licenseSource(license, requested, request = fetch) {
  if (!license.url) return null;
  if (bundledOfl(license)) {
    return { text: ofl, bundled: true, source: "https://openfontlicense.org/documents/OFL.txt",
      note: tr("В файле указана SIL OFL 1.1. Приложен стандартный текст этой версии из локальной копии официального источника.", "This file identifies SIL OFL 1.1. The standard text of that version is included from a local copy of the official source.") };
  }
  const url = remoteLicenseURL(license.url);
  if (!url) return { note: unavailable };
  if (!requested) return { note: tr("Текст по ссылке не запрашивался. Сверьте условия по адресу из файла.", "The license URL was not requested. Verify the terms at the address in the file.") };
  try {
    const response = await request(url.href, { mode: "cors", credentials: "omit", redirect: "error",
      referrerPolicy: "no-referrer", signal: AbortSignal.timeout(5500) });
    const type = response.headers.get("content-type")?.split(";")[0].toLowerCase();
    if (!response.ok ||
        !["text/plain", "text/html", "text/markdown"].includes(type)) return { note: unavailable };
    const text = extractText(await boundedText(response, limit), type);
    if (!text) return { note: unavailable };
    if (text === license.text.trim()) return { note: tr("Текст по ссылке совпадает с записью в файле.", "The linked text matches the record in the file.") };
    return { text, source: url.href, note: tr("Текст со страницы по ссылке из файла приведён в приложении. Проверьте его актуальность и применимость.", "The linked text follows. Verify that it is current and applies to this file.") };
  } catch {
    return { note: unavailable };
  }
}
