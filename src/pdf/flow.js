// Join editorial hard wraps without changing the words, order or numbering.
// Lists, clause headings and paragraph breaks retain their structure.
const marker = /^(?:[-*•] |\(?\d+[.)] |\([a-zA-Z]\) |[a-zA-Z]\) |\d+(?:\.\d+)+\.? )/u;
const title = /^(?:SIL OPEN FONT LICENSE|Apache License|Version \d|APPENDIX\b|Copyright\s+(?:©|\(c\)|\d{4}|\[)|https?:\/\/|©)/i;
export function licenseParagraphs(value) {
  const blocks = [];
  let paragraph = "";
  function flush() {
    if (paragraph) blocks.push({ text: paragraph, kind: "body" });
    paragraph = "";
  }
  for (const raw of String(value).replace(/\r\n?/g, "\n").split("\n")) {
    const row = raw.trim().replace(/\s+/g, " ");
    if (!row || /^[-_=]{4,}$/.test(row)) { flush(); continue; }
    const heading = row.length <= 78 && (
      /^(?:SIL OPEN FONT LICENSE|Apache License$|TERMS AND CONDITIONS|END OF TERMS|APPENDIX\b|DISCLAIMER$|ОТКАЗ ОТ ОТВЕТСТВЕННОСТИ)/i.test(row) ||
      (/^[\p{Lu}][\p{Lu} &\d-]{2,45}$/u.test(row) && !/[.,]$/.test(row)) ||
      /^\d+(?:\.\d+)*\.? [\p{Lu}][^.!?]{1,60}\.?$/u.test(row));
    if (heading) {
      flush();
      blocks.push({ text: row, kind: "heading" });
      continue;
    }
    if (marker.test(row) || title.test(row) || /[.:]\s*$/.test(paragraph) && /^[“"«]/u.test(row)
        || /^(?:https?:\/\/|Version \d)/i.test(paragraph)) flush();
    paragraph += (paragraph && !paragraph.endsWith("-") ? " " : "") + row;
  }
  flush();
  return blocks;
}
