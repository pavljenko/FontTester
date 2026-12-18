// Build an empty two-slot SFNT for the update smoke test, without any user glyphs.
export function probe() {
  const tables = {};
  const table = (tag, size) => tables[tag] = Buffer.alloc(size);
  const words = (buf, pos, ...nums) => nums.forEach((v, i) => buf.writeUInt16BE(v & 65535, pos + i * 2));
  const head = table("head", 54);
  words(head, 0, 1, 0, 1, 0, 0, 0, 0x5f0f, 0x3cf5, 3, 1000);
  words(head, 46, 8, 2);
  const hhea = table("hhea", 36);
  words(hhea, 0, 1, 0, 800, -200, 0, 500, 0, 0, 0, 1);
  words(hhea, 34, 2);
  words(table("hmtx", 8), 0, 500, 0, 250, 0);
  words(table("maxp", 32), 0, 1, 0, 2, 0, 0, 0, 0, 1);
  table("glyf", 4);
  table("loca", 6);
  words(table("post", 32), 0, 3);
  const os2 = table("OS/2", 78);
  words(os2, 0, 0, 375, 400, 5);
  words(os2, 62, 64, 32, 32, 800, -200, 0, 800, 200);
  words(table("cmap", 44), 0, 0, 1, 3, 1, 0, 12, 4, 32, 0, 4, 4, 1, 0,
    32, 65535, 0, 32, 65535, -31, 1, 0, 0);
  const strings = ["Probe", "Regular", "1.0;Probe", "Probe Regular", "Version 1.0", "Probe-Regular"]
    .map(v => Buffer.from(v, "utf16le").swap16());
  const offset = 6 + strings.length * 12;
  const name = table("name", offset + Buffer.concat(strings).length);
  words(name, 0, 0, strings.length, offset);
  let length = 0;
  strings.forEach((bytes, i) => {
    words(name, 6 + 12 * i, 3, 1, 1033, i + 1, bytes.length, length);
    bytes.copy(name, offset + length);
    length += bytes.length;
  });
  const tags = Object.keys(tables).sort();
  const dir = Buffer.alloc(12 + tags.length * 16);
  words(dir, 0, 1, 0, tags.length, 128, 3, 16 * tags.length - 128);
  const parts = [dir];
  function sum(data) {
    let n = 0;
    for (let i = 0; i < data.length; i += 4) n = (n + data.readUInt32BE(i)) >>> 0;
    return n;
  }
  let pos = dir.length, headPos;
  tags.forEach((tag, i) => {
    const row = 12 + 16 * i;
    const bytes = tables[tag], padded = Buffer.alloc((bytes.length + 3) & ~3);
    bytes.copy(padded);
    dir.write(tag, row);
    dir.writeUInt32BE(sum(padded), row + 4);
    dir.writeUInt32BE(pos, row + 8);
    dir.writeUInt32BE(bytes.length, row + 12);
    if (tag === "head") headPos = pos;
    parts.push(padded);
    pos += padded.length;
  });
  const data = Buffer.concat(parts);
  data.writeUInt32BE((0xb1b0afba - sum(data)) >>> 0, headPos + 8);
  return data;
}
