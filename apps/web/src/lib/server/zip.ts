/**
 * A minimal ZIP archive (stored, no compression: the render PNGs are compressed already), built in
 * memory for a carousel's handful of slides. UTF-8 names (flag bit 11).
 */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** DOS date and time of `date` (local time, as unzip tools show it). */
function dosTime(date: Date): [number, number] {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const day = ((Math.max(1980, date.getFullYear()) - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return [time, day];
}

export function zipStore(entries: Array<{ name: string; data: Uint8Array }>, date = new Date()): Uint8Array {
  const encoder = new TextEncoder();
  const [time, day] = dosTime(date);
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const crc = crc32(entry.data);
    // Info-ZIP's Unicode Path field (0x7075): unzip ignores the UTF-8 flag without it.
    const unicode = new DataView(new ArrayBuffer(9 + name.length));
    unicode.setUint16(0, 0x7075, true); unicode.setUint16(2, 5 + name.length, true); unicode.setUint8(4, 1); unicode.setUint32(5, crc32(name), true);
    const extra = new Uint8Array(unicode.buffer);
    extra.set(name, 9);
    const size = entry.data.length;
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true); local.setUint16(8, 0, true);
    local.setUint16(10, time, true); local.setUint16(12, day, true); local.setUint32(14, crc, true);
    local.setUint32(18, size, true); local.setUint32(22, size, true); local.setUint16(26, name.length, true); local.setUint16(28, extra.length, true);
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true); central.setUint16(4, 20, true); central.setUint16(6, 20, true); central.setUint16(8, 0x0800, true);
    central.setUint16(10, 0, true); central.setUint16(12, time, true); central.setUint16(14, day, true); central.setUint32(16, crc, true);
    central.setUint32(20, size, true); central.setUint32(24, size, true); central.setUint16(28, name.length, true); central.setUint16(30, extra.length, true);
    central.setUint32(42, offset, true);
    locals.push(new Uint8Array(local.buffer), name, extra, entry.data);
    centrals.push(new Uint8Array(central.buffer), name, extra);
    offset += 30 + name.length + extra.length + size;
  }
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true); end.setUint32(16, offset, true);
  const parts = [...locals, ...centrals, new Uint8Array(end.buffer)];
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

/**
 * A stored ZIP streamed entry by entry (data descriptors: sizes and CRC follow each file), for
 * archives too large to hold in memory (several reels). The caller keeps the total under 4 GB
 * (no ZIP64). Entries open lazily, one at a time.
 */
export function zipStream(entries: Array<{ name: string; open: () => Promise<ReadableStream<Uint8Array>> }>, date = new Date()): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const [time, day] = dosTime(date);
  const central: Uint8Array[] = [];
  let offset = 0;
  let index = 0;
  let finished = false;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (finished) return;
      if (index >= entries.length) {
        const centralSize = central.reduce((sum, part) => sum + part.length, 0);
        const end = new DataView(new ArrayBuffer(22));
        end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
        end.setUint32(12, centralSize, true); end.setUint32(16, offset, true);
        for (const part of central) controller.enqueue(part);
        controller.enqueue(new Uint8Array(end.buffer));
        finished = true;
        controller.close();
        return;
      }
      const entry = entries[index++];
      const name = encoder.encode(entry.name);
      const unicode = new DataView(new ArrayBuffer(9 + name.length));
      unicode.setUint16(0, 0x7075, true); unicode.setUint16(2, 5 + name.length, true); unicode.setUint8(4, 1); unicode.setUint32(5, crc32(name), true);
      const extra = new Uint8Array(unicode.buffer);
      extra.set(name, 9);
      // Flags: bit 3 (sizes and CRC in a data descriptor) and bit 11 (UTF-8 names).
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0808, true);
      local.setUint16(10, time, true); local.setUint16(12, day, true);
      local.setUint16(26, name.length, true); local.setUint16(28, extra.length, true);
      controller.enqueue(new Uint8Array(local.buffer)); controller.enqueue(name); controller.enqueue(extra);
      let crc = 0xffffffff, size = 0;
      const reader = (await entry.open()).getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        for (let i = 0; i < value.length; i++) crc = CRC_TABLE[(crc ^ value[i]) & 0xff] ^ (crc >>> 8);
        size += value.length;
        controller.enqueue(value);
      }
      crc = (crc ^ 0xffffffff) >>> 0;
      const descriptor = new DataView(new ArrayBuffer(16));
      descriptor.setUint32(0, 0x08074b50, true); descriptor.setUint32(4, crc, true); descriptor.setUint32(8, size, true); descriptor.setUint32(12, size, true);
      controller.enqueue(new Uint8Array(descriptor.buffer));
      const header = new DataView(new ArrayBuffer(46));
      header.setUint32(0, 0x02014b50, true); header.setUint16(4, 20, true); header.setUint16(6, 20, true); header.setUint16(8, 0x0808, true);
      header.setUint16(12, time, true); header.setUint16(14, day, true); header.setUint32(16, crc, true);
      header.setUint32(20, size, true); header.setUint32(24, size, true); header.setUint16(28, name.length, true); header.setUint16(30, extra.length, true);
      header.setUint32(42, offset, true);
      central.push(new Uint8Array(header.buffer), name, extra);
      offset += 30 + name.length + extra.length + size + 16;
    },
  });
}
