// ZIP32 for the two local reports. No folders, ZIP64 or data descriptors.
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  return value;
});

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

export async function zipReport({ stem, pdf, json }) {
  const local = [], central = [];
  let offset = 0, directorySize = 0;
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const utf8 = new TextEncoder();
  for (const [extension, file] of [["pdf", pdf], ["json", json]]) {
    const name = utf8.encode(stem + "." + extension);
    const raw = new Uint8Array(await file.arrayBuffer());
    const deflated = globalThis.pako?.deflateRaw?.(raw);
    const packed = deflated && deflated.length < raw.length ? deflated : raw;
    const header = new DataView(new ArrayBuffer(30));
    header.setUint32(0, 0x04034b50, true);
    header.setUint16(4, 20, true);
    header.setUint16(6, 0x0800, true); // UTF-8 file name
    header.setUint16(8, packed === raw ? 0 : 8, true);
    header.setUint16(10, time, true);
    header.setUint16(12, date, true);
    header.setUint32(14, crc32(raw), true);
    header.setUint32(18, packed.length, true);
    header.setUint32(22, raw.length, true);
    header.setUint16(26, name.length, true);
    local.push(header.buffer, name, packed);

    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    new Uint8Array(entry.buffer).set(new Uint8Array(header.buffer, 4), 6);
    entry.setUint32(42, offset, true);
    central.push(entry.buffer, name);
    directorySize += entry.byteLength + name.length;
    offset += header.byteLength + name.length + packed.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, 2, true);
  end.setUint16(10, 2, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  return new Blob([...local, ...central, end.buffer], { type: "application/zip" });
}
