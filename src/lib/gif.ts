// Compact animated GIF89a encoder (LZW) with a shared 256-colour palette. Original implementation.

/** Build a 256-colour palette from sample pixels using popularity of 5-bit-per-channel buckets. */
export function buildPalette(samples: Uint8ClampedArray[]): Uint8Array {
  const counts = new Map<number, number>();
  for (const d of samples) for (let i = 0; i < d.length; i += 16) {
    const k = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 256).map(([k]) => k);
  const pal = new Uint8Array(256 * 3);
  top.forEach((k, i) => { pal[i * 3] = ((k >> 10) & 31) * 8 + 4; pal[i * 3 + 1] = ((k >> 5) & 31) * 8 + 4; pal[i * 3 + 2] = (k & 31) * 8 + 4; });
  return pal;
}

function indexFrame(d: Uint8ClampedArray, pal: Uint8Array, cache: Map<number, number>): Uint8Array {
  const out = new Uint8Array(d.length / 4);
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    const k = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3);
    let idx = cache.get(k);
    if (idx === undefined) {
      let best = 0, bd = 1e9;
      for (let j = 0; j < 256; j++) {
        const dr = pal[j * 3] - d[i], dg = pal[j * 3 + 1] - d[i + 1], db = pal[j * 3 + 2] - d[i + 2];
        const dist = dr * dr * 2 + dg * dg * 4 + db * db * 3;
        if (dist < bd) { bd = dist; best = j; }
      }
      idx = best; cache.set(k, idx);
    }
    out[p] = idx;
  }
  return out;
}

function lzw(indices: Uint8Array, out: number[]) {
  const minCode = 8, clear = 256, eoi = 257;
  out.push(minCode);
  let bitBuf = 0, bitCnt = 0;
  const block: number[] = [];
  const emit = (code: number, size: number) => {
    bitBuf |= code << bitCnt; bitCnt += size;
    while (bitCnt >= 8) { block.push(bitBuf & 255); bitBuf >>>= 8; bitCnt -= 8; if (block.length === 255) { out.push(255, ...block); block.length = 0; } }
  };
  let dict = new Map<number, number>();
  let next = 258, size = 9;
  emit(clear, size);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const c = indices[i];
    const key = (prefix << 8) | c;
    const hit = dict.get(key);
    if (hit !== undefined) { prefix = hit; continue; }
    emit(prefix, size);
    if (next < 4096) { dict.set(key, next++); if (next > 1 << size && size < 12) size++; }
    else { emit(clear, size); dict = new Map(); next = 258; size = 9; }
    prefix = c;
  }
  emit(prefix, size);
  emit(eoi, size);
  if (bitCnt > 0) block.push(bitBuf & 255);
  if (block.length) out.push(block.length, ...block);
  out.push(0);
}

export class GifEncoder {
  private bytes: number[] = [];
  private cache = new Map<number, number>();
  constructor(private w: number, private h: number, private pal: Uint8Array, loop = true) {
    const b = this.bytes;
    b.push(...[...'GIF89a'].map((c) => c.charCodeAt(0)));
    b.push(w & 255, w >> 8, h & 255, h >> 8, 0xf7, 0, 0);
    b.push(...pal);
    if (loop) b.push(0x21, 0xff, 11, ...[...'NETSCAPE2.0'].map((c) => c.charCodeAt(0)), 3, 1, 0, 0, 0);
  }
  addFrame(rgba: Uint8ClampedArray, delayMs: number) {
    const b = this.bytes;
    const d = Math.round(delayMs / 10);
    b.push(0x21, 0xf9, 4, 0, d & 255, d >> 8, 0, 0);
    b.push(0x2c, 0, 0, 0, 0, this.w & 255, this.w >> 8, this.h & 255, this.h >> 8, 0);
    lzw(indexFrame(rgba, this.pal, this.cache), b);
  }
  finish(): Blob { this.bytes.push(0x3b); return new Blob([new Uint8Array(this.bytes)], { type: 'image/gif' }); }
}
