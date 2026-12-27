// Keeps template titles inside the frame. Text sizes are in units of 1/1080 of the short side of the picture,
// so a title that fits a 9:16 frame can still be too wide (e.g. "Happy Birthday!" at size 130).
import type { Overlay } from './types';

export function fontStr(o: Pick<Overlay, 'bold' | 'italic' | 'size' | 'font'>, u: number) {
  return `${o.italic ? 'italic ' : ''}${o.bold ? '800 ' : '500 '}${Math.round(o.size * u)}px "${o.font}", Inter, system-ui, sans-serif`;
}

let measureCtx: CanvasRenderingContext2D | null | undefined;

/**
 * Shrinks a text layer (never grows it) so it fits in `margin` of the frame width, and moves it up/down
 * so it is not cut at the top or bottom. Frame size in pixels (any scale).
 */
export function fitText<T extends Partial<Overlay>>(o: T, frameW: number, frameH: number, margin = 0.9): T {
  if (o.kind && o.kind !== 'text') return o;
  if (!o.text || !o.size) return o;
  measureCtx ??= typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
  const ctx = measureCtx;
  if (!ctx) return o;
  const unitsW = (frameW * 1080) / Math.min(frameW, frameH), unitsH = (frameH * 1080) / Math.min(frameW, frameH);
  const full = { bold: true, italic: false, font: 'Inter', letterSpacing: 0, lineHeight: 1.2, stroke: 0, scale: 1, ...o } as Overlay;
  ctx.font = fontStr(full, 1);
  if ('letterSpacing' in ctx) (ctx as unknown as { letterSpacing: string }).letterSpacing = `${full.letterSpacing}px`;
  const lines = String(o.text).split('\n');
  const textW = Math.max(...lines.map((l) => ctx.measureText(l).width));
  const pad = full.bg ? full.size * 0.35 * 2 : 0;
  const width = (textW + pad + (full.stroke ?? 0) * 2) * (full.scale ?? 1);
  const out = { ...o };
  let size = full.size;
  if (width > unitsW * margin) size = Math.floor(full.size * (unitsW * margin) / width);
  out.size = size;
  // keep the whole block (with its background box) inside the frame vertically
  const k = size / full.size;
  const blockH = (full.size * full.lineHeight * lines.length + (full.bg ? full.size * 0.35 * 1.2 : 0)) * k * (full.scale ?? 1);
  const half = blockH / 2 / unitsH + 0.01;
  if (typeof out.y === 'number' && half < 0.5) out.y = Math.min(1 - half, Math.max(half, out.y));
  return out;
}
