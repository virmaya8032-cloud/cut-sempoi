import type { PhotoProject } from '../lib/types';
import { renderPhoto, outputSize, type PhotoAssets } from './photoRender';
import { extractExif, patchExif, insertExif } from '../lib/exif';
import { mediaBlob as getMediaBlob } from '../lib/media';

export type PhotoFormat = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/avif';

const formatCache = new Map<string, boolean>();
export async function canEncode(type: PhotoFormat): Promise<boolean> {
  if (formatCache.has(type)) return formatCache.get(type)!;
  const c = document.createElement('canvas'); c.width = c.height = 2;
  const b: Blob | null = await new Promise((r) => c.toBlob(r, type, 0.8));
  const ok = !!b && b.type === type;
  formatCache.set(type, ok);
  return ok;
}

/** Largest canvas area the browser reliably supports (iOS Safari: ~16.7 MP). */
export function maxCanvasArea() {
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.userAgent.includes('Mac') && 'ontouchend' in document);
  return ios ? 16_777_216 : 268_435_456;
}

export interface PhotoExportOpts {
  format: PhotoFormat;
  quality: number; // 0..1 (lossy formats)
  longSide?: number; // resize so the long side equals this; undefined = original
  width?: number; height?: number; // exact custom size
  keepMetadata: boolean;
  removeLocation: boolean;
}

export function exportDims(p: PhotoProject, o: Pick<PhotoExportOpts, 'longSide' | 'width' | 'height'>) {
  const s = outputSize(p);
  if (o.width && o.height) return { w: Math.round(o.width), h: Math.round(o.height), scale: o.width / s.w };
  if (o.longSide) { const k = o.longSide / Math.max(s.w, s.h); return { w: Math.round(s.w * k), h: Math.round(s.h * k), scale: k }; }
  return { w: s.w, h: s.h, scale: 1 };
}

export async function exportPhoto(p: PhotoProject, assets: PhotoAssets, o: PhotoExportOpts): Promise<Blob> {
  const d = exportDims(p, o);
  if (d.w * d.h > maxCanvasArea()) throw new Error(`${d.w}×${d.h} is larger than this browser can process (${Math.floor(maxCanvasArea() / 1e6)} MP max). Choose a smaller size.`);
  if (!(await canEncode(o.format))) throw new Error(`This browser cannot save ${o.format.split('/')[1].toUpperCase()}. Choose JPG, PNG or WebP.`);
  // Render at the scale that gives the requested size (renders above source size are upscales).
  const canvas = renderPhoto(p, assets, { scale: d.scale });
  let out = canvas;
  if (canvas.width !== d.w || canvas.height !== d.h) {
    out = document.createElement('canvas'); out.width = d.w; out.height = d.h;
    const ctx = out.getContext('2d')!; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(canvas, 0, 0, d.w, d.h);
  }
  if (o.format === 'image/jpeg') {
    // JPEG has no transparency: flatten on white
    const flat = document.createElement('canvas'); flat.width = out.width; flat.height = out.height;
    const fc = flat.getContext('2d')!; fc.fillStyle = '#fff'; fc.fillRect(0, 0, flat.width, flat.height); fc.drawImage(out, 0, 0);
    out = flat;
  }
  let blob: Blob = await new Promise((res, rej) => out.toBlob((b) => (b ? res(b) : rej(new Error('Could not encode the image (the device may be out of memory).'))), o.format, o.quality));
  if (o.format === 'image/jpeg' && o.keepMetadata) {
    const orig = await getMediaBlob(p.mediaId);
    const seg = orig ? await extractExif(orig) : null;
    if (seg) blob = await insertExif(blob, patchExif(seg, o.removeLocation));
  }
  return blob;
}
