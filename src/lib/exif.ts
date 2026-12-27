// Minimal JPEG EXIF handling: copy the APP1/Exif segment from the original into an exported JPEG,
// reset orientation (pixels are already upright) and optionally remove GPS location.

export async function extractExif(original: Blob): Promise<Uint8Array | null> {
  const b = new Uint8Array(await original.slice(0, 256 * 1024).arrayBuffer());
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 4 < b.length && b[i] === 0xff) {
    const marker = b[i + 1];
    const len = (b[i + 2] << 8) | b[i + 3];
    if (marker === 0xe1 && b[i + 4] === 0x45 && b[i + 5] === 0x78 && b[i + 6] === 0x69 && b[i + 7] === 0x66) return b.slice(i, i + 2 + len);
    if (marker === 0xda) break;
    i += 2 + len;
  }
  return null;
}

/** Patch the EXIF segment: orientation → 1, and optionally drop the GPS IFD pointer. */
export function patchExif(seg: Uint8Array, removeGps: boolean): Uint8Array {
  const s = seg.slice();
  const tiff = 10; // FF E1 len(2) "Exif\0\0"
  const le = s[tiff] === 0x49;
  const r16 = (o: number) => (le ? s[o] | (s[o + 1] << 8) : (s[o] << 8) | s[o + 1]);
  const r32 = (o: number) => (le ? (s[o] | (s[o + 1] << 8) | (s[o + 2] << 16) | (s[o + 3] << 24)) >>> 0 : ((s[o] << 24) | (s[o + 1] << 16) | (s[o + 2] << 8) | s[o + 3]) >>> 0);
  const w16 = (o: number, v: number) => { if (le) { s[o] = v & 255; s[o + 1] = v >> 8; } else { s[o] = v >> 8; s[o + 1] = v & 255; } };
  const ifd0 = tiff + r32(tiff + 4);
  if (ifd0 + 2 > s.length) return s;
  const n = r16(ifd0);
  for (let k = 0; k < n; k++) {
    const e = ifd0 + 2 + k * 12;
    if (e + 12 > s.length) break;
    const tag = r16(e);
    if (tag === 0x0112) w16(e + 8, 1);
    if (tag === 0x8825 && removeGps) { w16(e, 0x9999); /* unknown private tag: readers ignore it */ for (let j = 8; j < 12; j++) s[e + j] = 0; }
  }
  return s;
}

export async function insertExif(jpeg: Blob, seg: Uint8Array): Promise<Blob> {
  const b = new Uint8Array(await jpeg.arrayBuffer());
  if (b[0] !== 0xff || b[1] !== 0xd8) return jpeg;
  // skip an existing JFIF APP0 so EXIF follows it
  let at = 2;
  if (b[2] === 0xff && b[3] === 0xe0) at = 4 + ((b[4] << 8) | b[5]);
  return new Blob([b.slice(0, at), seg as BlobPart, b.slice(at)], { type: 'image/jpeg' });
}
