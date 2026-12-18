import { faces } from "./faces.js";
import { locale, tr } from "../locale.js";

const encode = value => new TextEncoder().encode(value);
const hex = n => n.toString(16).padStart(4, "0");
const utf16 = text => text.split("").map(c => hex(c.charCodeAt(0))).join("");
const num = n => +n.toFixed(3);
const color = value => value.match(/../g).map(c => num(parseInt(c, 16) / 255)).join(" ");
const clean = value => String(value).replace(/\s/g, " ").replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "");
export const W = 595, H = 842;
export const ink = "191a1b", muted = "55595d", rule = "dfe1e0", green = "96e354";

export function measure(text, size, face = 0) {
  const { widths, cmap } = faces[face];
  let total = 0;
  for (const c of text) total += widths[cmap[c]] ?? 1050;
  return total * size / 1000;
}

export function lines(value, width, size, font = 0) {
  const out = [];
  for (const para of String(value).replace(/\r\n?/g, "\n").split("\n")) {
    let line = "";
    for (const word of clean(para).trim().split(/ +/)) {
      const both = line ? line + " " + word : word;
      if (measure(both, size, font) <= width) { line = both; continue; }
      if (line) out.push(line);
      line = "";
      for (const c of word) {
        if (measure(line + c, size, font) > width) { out.push(line); line = ""; }
        line += c;
      }
    }
    out.push(line);
  }
  return out;
}

// Only the three fixed report faces become PDF fonts. User font data never enters the PDF.
function embedFont(pdf, face) {
  const stream = pdf.stream("/Filter /FlateDecode /Length1 " + face.length,
    Uint8Array.from(atob(face.data), c => c.charCodeAt(0)));
  const descriptor = pdf.obj("<< /Type /FontDescriptor /FontName /" + face.name + " /Flags 32 /FontBBox [" +
    face.box.join(" ") + "] /Ascent " + face.ascent + " /Descent " + face.descent + " /CapHeight " + face.cap +
    " /ItalicAngle 0 /StemV 90 /FontFile2 " + stream + " 0 R >>");
  const descendant = pdf.obj("<< /Type /Font /Subtype /CIDFontType2 /BaseFont /" + face.name +
    " /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /CIDToGIDMap /Identity /FontDescriptor " +
    descriptor + " 0 R /W [0 [" + face.widths.join(" ") + "]] >>");
  const map = new Map(Object.entries(face.cmap).map(([c, gid]) => [gid, utf16(c)]));
  const rows = [...map].map(([gid, unicode]) => "<" + hex(gid) + "> <" + unicode + ">");
  let cm = "/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <ffff>\nendcodespacerange\n";
  for (let i = 0; i < rows.length; i += 100) {
    const group = rows.slice(i, i + 100);
    cm += group.length + " beginbfchar\n" + group.join("\n") + "\nendbfchar\n";
  }
  const lookup = pdf.stream("", encode(cm + "endcmap\nCMapName currentdict /CMap defineresource pop\nend end"));
  return pdf.obj("<< /Type /Font /Subtype /Type0 /BaseFont /" + face.name +
    " /Encoding /Identity-H /DescendantFonts [" + descendant + " 0 R] /ToUnicode " + lookup + " 0 R >>");
}

export class Document {
  objects = [null, null, null];
  pages = [];
  constructor(doc) { this.doc = doc; this.fonts = faces.map(f => embedFont(this, f)); }
  obj(value) { return this.objects.push([encode(value)]) - 1; }
  stream(attributes, bytes) {
    return this.objects.push([encode("<< " + attributes + " /Length " + bytes.length + " >>\nstream\n"),
      bytes, encode("\nendstream")]) - 1;
  }
  page() {
    if (this.pages.length >= 400) throw Error(tr("Слишком большой объём метаданных.", "Too much metadata."));
    this.current = { ops: [], images: [], links: [] };
    this.pages.push(this.current);
  }
  op(code) { this.current.ops.push(code); }
  rect(x, y, w, h, fill) {
    this.op(color(fill) + " rg " + [x, H - y - h, w, h].map(num).join(" ") + " re f");
  }
  text(value, x, y, size, font = 0, fill = ink, max = W - x - 40, right = false) {
    const text = clean(value);
    if (!text) return;
    const glyphs = Array.from(text, c => faces[font].cmap[c]);
    const width = measure(text, size, font);
    size = Math.min(size, size * max / Math.max(1, width));
    if (right) x -= Math.min(width, max);
    if (glyphs.includes(undefined)) {
      // Preserve mixed scripts with the browser's shaping and fallback fonts.
      const ctx = this.doc.createElement("canvas").getContext("2d");
      ctx.font = "64px sans-serif";
      const w = Math.min(max, Math.ceil(ctx.measureText(text).width + 4) * size / 64);
      ctx.canvas.width = Math.min(3200, Math.ceil(w * 64 / size));
      ctx.canvas.height = 100;
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, ctx.canvas.width, 100);
      ctx.fillStyle = "#" + fill;
      ctx.font = "64px sans-serif";
      ctx.fillText(text, 0, 73, ctx.canvas.width);
      this.op("/Span << /ActualText <feff" + utf16(text) + "> >> BDC");
      this.image(ctx.canvas, x, y - size * 73 / 64, w, size * 100 / 64);
      this.op("EMC");
      return;
    }
    this.op("BT /F" + font + " " + num(size) + " Tf " + color(fill) + " rg " + num(x) + " " +
      num(H - y) + " Td <" + glyphs.map(hex).join("") + "> Tj ET");
  }
  image(canvas, x, y, w, h) {
    const data = atob(canvas.toDataURL("image/jpeg", .98).split(",")[1]);
    const obj = this.stream("/Type /XObject /Subtype /Image /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Width " +
      canvas.width + " /Height " + canvas.height, Uint8Array.from(data, c => c.charCodeAt(0)));
    const n = this.current.images.push(obj);
    this.op("q " + [w, 0, 0, h, x, H - y - h].map(num).join(" ") + " cm /I" + n + " Do Q");
  }
  link(url, x, y, w, h) {
    if (!url || !/^https?:\/\//.test(url.href)) return;
    this.current.links.push(this.obj("<< /Type /Annot /Subtype /Link /Rect [" + [x,H-y-h,x+w,H-y].join(" ") +
      "] /Border [0 0 0] /A << /S /URI /URI <" + Array.from(encode(url.href), n => hex(n).slice(-2)).join("") + "> >> >>"));
  }
  finish(title) {
    const fonts = this.fonts.map((ref,i) => "/F" + i + " " + ref + " 0 R").join(" ");
    const refs = this.pages.map(p => {
      const content = this.stream("", encode(p.ops.join("\n")));
      const images = p.images.map((ref,i) => "/I" + (i+1) + " " + ref + " 0 R").join(" ");
      return this.obj("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + W + " " + H + "] /Resources << /Font << " + fonts +
        " >> /XObject << " + images + " >> >> /Annots [" + p.links.map(id => id + " 0 R").join(" ") + "] /Contents " + content + " 0 R >>");
    });
    this.objects[1] = [encode("<< /Type /Catalog /Pages 2 0 R /Lang (" + locale + ") >>")];
    this.objects[2] = [encode("<< /Type /Pages /Count " + refs.length + " /Kids [" + refs.map(id => id + " 0 R").join(" ") + "] >>")];
    const info = this.obj("<< /Title <feff" + utf16(title) + "> /Creator (pavljenko.ru) >>");
    const parts = [encode("%PDF-1.7\n%âãÏÓ\n")];
    let length = parts[0].length;
    let xref = "xref\n0 " + this.objects.length + "\n0000000000 65535 f \n";
    for (let i = 1; i < this.objects.length; i++) {
      xref += String(length).padStart(10, "0") + " 00000 n \n";
      for (const p of [encode(i + " 0 obj\n"), ...this.objects[i], encode("\nendobj\n")]) {
        parts.push(p);
        length += p.length;
      }
    }
    parts.push(encode(xref + "trailer\n<< /Size " + this.objects.length + " /Root 1 0 R /Info " + info + " 0 R >>\nstartxref\n" + length + "\n%%EOF\n"));
    return new Blob(parts, { type: "application/pdf" });
  }
}
