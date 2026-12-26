// Read only simple, literal color values from AAPT's resources.arsc.
// Ignore references, bags and sparse configurations. Never follow resource IDs.
export function androidResourceColors(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (i: number) => view.getUint16(i, true);
  const u32 = (i: number) => view.getUint32(i, true);
  const colors = new Map<string, string>();
  let budget = 50000;
  function chunks(start: number, end: number, visit: (pos: number, limit: number) => void) {
    for (let pos = start; pos < end;) {
      const next = pos + u32(pos + 4);
      if (--budget < 0 || u16(pos + 2) < 8 || next > end || pos + u16(pos + 2) > next) throw Error("invalid_chunk");
      visit(pos, next);
      pos = next;
    }
  }
  if (u16(0) !== 2) throw Error("invalid_table");
  chunks(u16(2), bytes.length, (pkg, end) => {
    if (u16(pkg) !== 0x200) return;
    const pool = pkg + u32(pkg + 276);
    const utf8 = !!(u32(pool + 16) & 256);
    const decoder = new TextDecoder(utf8 ? "utf-8" : "utf-16le");
    function key(index: number) {
      if (index >= u32(pool + 8)) return "";
      let p = pool + u32(pool + 20) + u32(pool + u16(pool + 2) + 4 * index);
      if (utf8) p += bytes[p] & 128 ? 2 : 1;
      const length = utf8 ? bytes[p++] : u16(p) * 2;
      if (!utf8) p += 2;
      return length <= 256 ? decoder.decode(bytes.subarray(p, p + length)) : "";
    }
    chunks(pkg + u16(pkg + 2), end, (type, limit) => {
      if (u16(type) !== 0x201 || (bytes[type + 9] & 1)) return;
      const offsets = type + u16(type + 2);
      const short = bytes[type + 9] & 2;
      for (let i = 0; i < u32(type + 12); i++) {
        if (--budget < 0) throw Error("resource_limit");
        const offset = short ? u16(offsets + 2 * i) * 4 : u32(offsets + 4 * i);
        if (offset === (short ? 0xffff * 4 : 0xffffffff)) continue;
        const entry = type + u32(type + 16) + offset;
        if (entry + 8 > limit || (u16(entry + 2) & 1)) continue;
        const compact = u16(entry + 2) & 8;
        const value = entry + u16(entry);
        const kind = compact ? bytes[entry + 3] : bytes[value + 3];
        if (kind < 28 || kind > 31) continue;
        const name = key(compact ? u16(entry) : u32(entry + 4));
        const argb = u32((compact ? entry : value) + 4);
        if (name && !colors.has(name)) colors.set(name, "#" + argb.toString(16).padStart(8, "0"));
      }
    });
  });
  return colors;
}
