/** Sıkıştırmasız zip (dışa aktarma): içindekiler zaten sıkışık WebP; küçük ve bağımlılıksız. */

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of data) c = (CRC[(c ^ b) & 255] as number) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function zipStore(files: readonly { name: string; data: Uint8Array }[]): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const items = files.map((f) => ({ name: enc.encode(f.name), data: f.data, crc: crc32(f.data), at: 0 }));
  const size = items.reduce((s, f) => s + 76 + 2 * f.name.length + f.data.length, 22);
  const out = new Uint8Array(size);
  const v = new DataView(out.buffer);
  let p = 0;
  /** yerel ve merkez başlıkların ortak alanları: sürüm, UTF-8 ad, sıkıştırmasız, 1980-01-01 */
  const common = (f: (typeof items)[number]): void => {
    v.setUint16(p, 20, true);
    v.setUint16(p + 2, 0x0800, true);
    v.setUint16(p + 8, 0x21, true);
    v.setUint32(p + 10, f.crc, true);
    v.setUint32(p + 14, f.data.length, true);
    v.setUint32(p + 18, f.data.length, true);
    v.setUint16(p + 22, f.name.length, true);
  };
  for (const f of items) {
    f.at = p;
    v.setUint32(p, 0x04034b50, true);
    p += 4;
    common(f);
    p += 26;
    out.set(f.name, p);
    p += f.name.length;
    out.set(f.data, p);
    p += f.data.length;
  }
  const dir = p;
  for (const f of items) {
    v.setUint32(p, 0x02014b50, true);
    v.setUint16(p + 4, 20, true);
    p += 6;
    common(f);
    v.setUint32(p + 36, f.at, true);
    p += 40;
    out.set(f.name, p);
    p += f.name.length;
  }
  v.setUint32(p, 0x06054b50, true);
  v.setUint16(p + 8, items.length, true);
  v.setUint16(p + 10, items.length, true);
  v.setUint32(p + 12, p - dir, true);
  v.setUint32(p + 16, dir, true);
  return out;
}
