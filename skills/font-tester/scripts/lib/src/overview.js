import {tr, english} from "./locale.js";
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

