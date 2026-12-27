// Photo pipeline. The same function renders the low-res preview and the full-resolution export.
// Order: orient (rotate/flip/straighten/perspective) → retouch brushes → background mask/replace →
//        colour + effects (WebGL) → crop → canvas resize → layers (text, stickers, shapes, images, drawing).
import type { PhotoProject, Stroke } from '../lib/types';
import { buildFx, EFFECTS } from '../lib/presets';
import { getFx, isNeutral, neutralFx } from '../lib/glfx';
import { drawOverlayItem } from '../lib/render';
import { drawOverlayEffect } from '../lib/effects2d';

export interface PhotoAssets {
  base: HTMLImageElement | ImageBitmap;
  mask?: HTMLImageElement; // background mask (white = keep)
  bgImage?: HTMLImageElement;
  layerImages: Map<string, HTMLImageElement>;
}

const mk = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

/** Size of the oriented (rotated + straightened) image before cropping, at scale 1. */
export function orientedSize(p: PhotoProject) {
  const swap = p.rotate === 90 || p.rotate === 270;
  return { w: swap ? p.height : p.width, h: swap ? p.width : p.height };
}

/** Final output size at scale 1 (after crop and canvas resize). */
export function outputSize(p: PhotoProject) {
  if (p.canvas) return { w: p.canvas.w, h: p.canvas.h };
  const o = orientedSize(p);
  const c = p.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  return { w: Math.max(1, Math.round(o.w * c.w)), h: Math.max(1, Math.round(o.h * c.h)) };
}

export interface RenderOpts { scale: number; stage?: 'full' | 'before' | 'uncropped'; time?: number }

export function renderPhoto(p: PhotoProject, a: PhotoAssets, o: RenderOpts): HTMLCanvasElement {
  const s = o.scale;
  const ow = orientedSize(p);
  const W = ow.w * s, H = ow.h * s;

  // 1. orientation, straighten (auto-zoom to hide corners) and perspective
  let img = mk(W, H);
  {
    const ctx = img.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(W / 2, H / 2);
    const rad = (p.straighten * Math.PI) / 180;
    const zoom = Math.abs(rad) > 0 ? Math.abs(Math.cos(rad)) + Math.abs(Math.sin(rad)) * Math.max(W / H, H / W) : 1;
    ctx.rotate(rad);
    ctx.scale(zoom, zoom);
    ctx.rotate((p.rotate * Math.PI) / 180);
    ctx.scale(p.flipH ? -1 : 1, p.flipV ? -1 : 1);
    ctx.drawImage(a.base, (-p.width * s) / 2, (-p.height * s) / 2, p.width * s, p.height * s);
  }
  if (p.perspective.h || p.perspective.v) img = keystone(img, p.perspective.h / 100, p.perspective.v / 100);

  if (o.stage === 'before') return cropAndCanvas(img, p, s, a, true);

  // 2. retouch brushes (stroke coordinates are normalised to the oriented image)
  if (p.retouch.length) applyStrokes(img, p.retouch, s);

  // 3. background mask: transparent / colour / blur / image
  const bg = p.background;
  if (bg && bg.mode !== 'none' && a.mask) {
    const subject = mk(W, H);
    const sc = subject.getContext('2d')!;
    sc.drawImage(img, 0, 0);
    sc.globalCompositeOperation = 'destination-in';
    sc.drawImage(maskToAlpha(a.mask, W, H), 0, 0);
    const out = mk(W, H);
    const oc = out.getContext('2d')!;
    if (bg.mode === 'color') { oc.fillStyle = bg.color; oc.fillRect(0, 0, W, H); }
    if (bg.mode === 'blur') oc.drawImage(blurred(img, 60), 0, 0, W, H);
    if (bg.mode === 'color' && a.bgImage) {
      const k = Math.max(W / a.bgImage.naturalWidth, H / a.bgImage.naturalHeight);
      oc.drawImage(a.bgImage, (W - a.bgImage.naturalWidth * k) / 2, (H - a.bgImage.naturalHeight * k) / 2, a.bgImage.naturalWidth * k, a.bgImage.naturalHeight * k);
    }
    oc.drawImage(subject, 0, 0);
    img = out;
  }

  // 4. colour, filter, effects via WebGL
  const fxp = buildFx(p.adjust, p.filter, p.filterStrength, p.effects, undefined, undefined, o.time ?? 0);
  const gl = getFx();
  if (gl && !isNeutral(fxp)) {
    const scaleDown = Math.min(1, gl.maxSize / Math.max(W, H));
    const r = gl.render(img, W * scaleDown, H * scaleDown, fxp, o.time ?? 0);
    const c2 = mk(W, H);
    c2.getContext('2d')!.drawImage(r, 0, 0, W, H);
    img = c2;
  }
  const ctx = img.getContext('2d')!;
  for (const e of p.effects) {
    const def = EFFECTS.find((d) => d.id === e.id);
    if (def?.overlay && def.overlay !== 'doubleexp') drawOverlayEffect(ctx, def.overlay, e.intensity / 100, o.time ?? 1.3, W, H);
  }

  if (o.stage === 'uncropped') return img;
  return cropAndCanvas(img, p, s, a, false);
}

function cropAndCanvas(img: HTMLCanvasElement, p: PhotoProject, s: number, a: PhotoAssets, before: boolean) {
  const c = p.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const cw = img.width * c.w, ch = img.height * c.h;
  const outS = outputSize(p);
  const out = mk(outS.w * s, outS.h * s);
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  if (p.canvas) {
    if (p.canvas.color !== 'transparent') { ctx.fillStyle = p.canvas.color; ctx.fillRect(0, 0, out.width, out.height); }
    const k = Math.min(out.width / cw, out.height / ch);
    ctx.drawImage(img, img.width * c.x, img.height * c.y, cw, ch, (out.width - cw * k) / 2, (out.height - ch * k) / 2, cw * k, ch * k);
  } else {
    ctx.drawImage(img, img.width * c.x, img.height * c.y, cw, ch, 0, 0, out.width, out.height);
  }
  if (!before) {
    for (const l of p.layers) {
      if (!l.visible) continue;
      if (l.overlay) drawOverlayItem(ctx, l.overlay, 1e3, out.width, out.height, l.overlay.mediaId ? a.layerImages.get(l.overlay.mediaId) : undefined);
      if (l.strokes) drawStrokes(ctx, l.strokes, out.width, out.height);
    }
  }
  return out;
}

/** Simple keystone correction by drawing in strips. h/v in -1..1. */
function keystone(src: HTMLCanvasElement, h: number, v: number): HTMLCanvasElement {
  const W = src.width, H = src.height;
  let cur = src;
  if (v) {
    const out = mk(W, H); const ctx = out.getContext('2d')!;
    const strips = Math.min(H, 400);
    for (let i = 0; i < strips; i++) {
      const y0 = (i / strips) * H, sh = H / strips + 1;
      const t = i / strips - 0.5;
      const k = 1 + v * 0.5 * t * 2; // widen bottom (v>0) or top (v<0)
      const sw = W / Math.max(0.2, k);
      ctx.drawImage(cur, (W - sw) / 2, y0, sw, sh, 0, y0, W, sh);
    }
    cur = out;
  }
  if (h) {
    const out = mk(W, H); const ctx = out.getContext('2d')!;
    const strips = Math.min(W, 400);
    for (let i = 0; i < strips; i++) {
      const x0 = (i / strips) * W, sw = W / strips + 1;
      const t = i / strips - 0.5;
      const k = 1 + h * 0.5 * t * 2;
      const shh = H / Math.max(0.2, k);
      ctx.drawImage(cur, x0, (H - shh) / 2, sw, shh, x0, 0, sw, H);
    }
    cur = out;
  }
  return cur;
}

export function blurred(src: CanvasImageSource & { width: number; height: number }, amount: number) {
  const gl = getFx();
  const w = src.width as number, h = src.height as number;
  if (gl) {
    const p = neutralFx(); p.blur = amount;
    const small = Math.min(1, 1024 / Math.max(w, h));
    const c = mk(w * small, h * small);
    c.getContext('2d')!.drawImage(gl.render(src as TexImageSource, w * small, h * small, p), 0, 0);
    return c;
  }
  const c = mk(Math.max(2, w / 24), Math.max(2, h / 24));
  c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/** Turn a black/white mask image into an alpha mask canvas. */
function maskToAlpha(mask: HTMLImageElement, W: number, H: number) {
  const c = mk(W, H);
  const ctx = c.getContext('2d')!;
  ctx.drawImage(mask, 0, 0, W, H);
  const d = ctx.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < d.data.length; i += 4) { d.data[i + 3] = d.data[i]; d.data[i] = d.data[i + 1] = d.data[i + 2] = 255; }
  ctx.putImageData(d, 0, 0);
  return c;
}

// ------------------------------------------------------------------ retouch brushes
function strokePath(ctx: CanvasRenderingContext2D, st: Stroke, W: number, H: number, size: number) {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = size;
  ctx.beginPath();
  st.points.forEach(([x, y], i) => (i ? ctx.lineTo(x * W, y * H) : ctx.moveTo(x * W, y * H)));
  if (st.points.length === 1) ctx.lineTo(st.points[0][0] * W + 0.1, st.points[0][1] * H);
  ctx.stroke();
}

function strokeMask(st: Stroke, W: number, H: number, s: number, feather = true) {
  const m = mk(W, H);
  const ctx = m.getContext('2d')!;
  ctx.strokeStyle = '#fff';
  const size = st.size * s * Math.min(W / s, H / s) / 1000;
  if (feather) { ctx.shadowColor = '#fff'; ctx.shadowBlur = size * 0.35; }
  strokePath(ctx, st, W, H, size);
  return m;
}

function applyMasked(img: HTMLCanvasElement, effect: HTMLCanvasElement, mask: HTMLCanvasElement, alpha = 1) {
  const tmp = mk(img.width, img.height);
  const t = tmp.getContext('2d')!;
  t.drawImage(effect, 0, 0, img.width, img.height);
  t.globalCompositeOperation = 'destination-in';
  t.drawImage(mask, 0, 0);
  const ctx = img.getContext('2d')!;
  ctx.globalAlpha = alpha;
  ctx.drawImage(tmp, 0, 0);
  ctx.globalAlpha = 1;
}

function pixelOp(img: HTMLCanvasElement, mask: HTMLCanvasElement, fn: (r: number, g: number, b: number, m: number) => [number, number, number]) {
  const ctx = img.getContext('2d')!;
  const d = ctx.getImageData(0, 0, img.width, img.height);
  const md = mask.getContext('2d')!.getImageData(0, 0, img.width, img.height).data;
  for (let i = 0; i < d.data.length; i += 4) {
    const m = md[i + 3] / 255;
    if (m < 0.01) continue;
    const [r, g, b] = fn(d.data[i], d.data[i + 1], d.data[i + 2], m);
    d.data[i] = r; d.data[i + 1] = g; d.data[i + 2] = b;
  }
  ctx.putImageData(d, 0, 0);
}

export function applyStrokes(img: HTMLCanvasElement, strokes: Stroke[], s: number) {
  const W = img.width, H = img.height;
  for (const st of strokes) {
    const mask = strokeMask(st, W, H, s);
    switch (st.mode) {
      case 'blur': applyMasked(img, blurred(img, 40), mask); break;
      case 'smooth': {
        // skin smoothing: edge-preserving smoothing, blended to keep natural texture (no reshaping)
        const gl = getFx();
        if (gl) { const p = neutralFx(); p.denoise = 1; p.blur = 8; const r = gl.render(img, W, H, p); const c = mk(W, H); c.getContext('2d')!.drawImage(r, 0, 0); applyMasked(img, c, mask, 0.75); }
        break;
      }
      case 'whiten': pixelOp(img, mask, (r, g, b, m) => { const l = (r + g + b) / 3; const k = 0.6 * m; return [r + (Math.min(255, l * 1.12) - r) * k, g + (Math.min(255, l * 1.12) - g) * k, b + (Math.min(255, l * 1.15) - b) * k]; }); break;
      case 'redeye': pixelOp(img, mask, (r, g, b, m) => (r > 1.4 * Math.max(g, b) ? [r + ((g + b) / 2 - r) * m, g, b] : [r, g, b])); break;
      case 'draw': break;
      case 'clone': {
        const [ox, oy] = st.offset ?? [0.05, 0];
        const src = mk(W, H);
        src.getContext('2d')!.drawImage(img, -ox * W, -oy * H);
        applyMasked(img, src, mask);
        break;
      }
      case 'heal': heal(img, strokeMask(st, W, H, s, false)); break;
      case 'sharpen': {
        const gl = getFx();
        if (gl) { const p = neutralFx(); p.sharp = 60; p.clar = 20; const r = gl.render(img, W, H, p); const c = mk(W, H); c.getContext('2d')!.drawImage(r, 0, 0); applyMasked(img, c, mask); }
        break;
      }
      case 'erase': case 'restore': break; // handled by the background mask editor
    }
    if (st.mode === 'brighten') pixelOp(img, mask, (r, g, b, m) => [Math.min(255, r * (1 + 0.25 * m)), Math.min(255, g * (1 + 0.25 * m)), Math.min(255, b * (1 + 0.25 * m))]);
    if (st.mode === 'darken') pixelOp(img, mask, (r, g, b, m) => [r * (1 - 0.25 * m), g * (1 - 0.25 * m), b * (1 - 0.25 * m)]);
  }
}

/** Object / blemish removal: fills the masked area by diffusing surrounding pixels inward (local, no AI). */
export function heal(img: HTMLCanvasElement, mask: HTMLCanvasElement) {
  const W = img.width, H = img.height;
  const md = mask.getContext('2d')!.getImageData(0, 0, W, H).data;
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (md[(y * W + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < x0) return;
  const pad = Math.max(8, Math.round(Math.max(x1 - x0, y1 - y0) * 0.3));
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(W - 1, x1 + pad); y1 = Math.min(H - 1, y1 + pad);
  const rw = x1 - x0 + 1, rh = y1 - y0 + 1;
  // work at reduced resolution for speed, then upscale the fill
  const k = Math.min(1, 160 / Math.max(rw, rh));
  const sw = Math.max(2, Math.round(rw * k)), sh = Math.max(2, Math.round(rh * k));
  const small = mk(sw, sh);
  const sc = small.getContext('2d')!;
  sc.drawImage(img, x0, y0, rw, rh, 0, 0, sw, sh);
  const smallMask = mk(sw, sh);
  smallMask.getContext('2d')!.drawImage(mask, x0, y0, rw, rh, 0, 0, sw, sh);
  const sm = smallMask.getContext('2d')!.getImageData(0, 0, sw, sh).data;
  const d = sc.getImageData(0, 0, sw, sh);
  const px = d.data;
  const hole = new Uint8Array(sw * sh);
  for (let i = 0; i < sw * sh; i++) hole[i] = sm[i * 4 + 3] > 10 ? 1 : 0;
  for (let it = 0; it < 300; it++) {
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
      const i = y * sw + x;
      if (!hole[i]) continue;
      let r = 0, g = 0, b = 0, n = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= sw || yy >= sh) continue;
        const j = (yy * sw + xx) * 4;
        r += px[j]; g += px[j + 1]; b += px[j + 2]; n++;
      }
      if (n) { px[i * 4] = r / n; px[i * 4 + 1] = g / n; px[i * 4 + 2] = b / n; }
    }
  }
  // subtle grain so the patch does not look plastic
  for (let i = 0; i < sw * sh; i++) if (hole[i]) { const nz = (Math.random() - 0.5) * 6; px[i * 4] += nz; px[i * 4 + 1] += nz; px[i * 4 + 2] += nz; }
  sc.putImageData(d, 0, 0);
  const fill = mk(W, H);
  fill.getContext('2d')!.drawImage(small, 0, 0, sw, sh, x0, y0, rw, rh);
  const soft = mk(W, H);
  const so = soft.getContext('2d')!;
  so.shadowColor = '#fff'; so.shadowBlur = 6; so.drawImage(mask, 0, 0);
  applyMasked(img, fill, soft);
}

export function drawStrokes(ctx: CanvasRenderingContext2D, strokes: Stroke[], W: number, H: number) {
  for (const st of strokes) {
    ctx.save();
    ctx.strokeStyle = st.color;
    if (st.mode === 'erase') ctx.globalCompositeOperation = 'destination-out';
    strokePath(ctx, st, W, H, (st.size * Math.min(W, H)) / 1000);
    ctx.restore();
  }
}

// ------------------------------------------------------------------ automatic background removal (local, no AI)
/**
 * Removes a uniform-ish background by flood filling from the image border with a colour tolerance,
 * then feathering the edge. Works well for studio/plain backgrounds; refine with the eraser/restore brush.
 */
export function autoMask(src: CanvasImageSource, w: number, h: number, tolerance = 40): HTMLCanvasElement {
  const k = Math.min(1, 900 / Math.max(w, h));
  const sw = Math.round(w * k), sh = Math.round(h * k);
  const c = mk(sw, sh);
  const ctx = c.getContext('2d')!;
  ctx.drawImage(src, 0, 0, sw, sh);
  const d = ctx.getImageData(0, 0, sw, sh).data;
  const bg = new Uint8Array(sw * sh);
  const q: number[] = [];
  const seeds: number[] = [];
  for (let x = 0; x < sw; x++) { seeds.push(x, (sh - 1) * sw + x); }
  for (let y = 0; y < sh; y++) { seeds.push(y * sw, y * sw + sw - 1); }
  const tol2 = tolerance * tolerance * 3;
  for (const s of seeds) { if (!bg[s]) { bg[s] = 1; q.push(s); } }
  while (q.length) {
    const i = q.pop()!;
    const x = i % sw, y = (i / sw) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= sw || yy >= sh) continue;
      const j = yy * sw + xx;
      if (bg[j]) continue;
      const a = i * 4, b = j * 4;
      const dr = d[a] - d[b], dg = d[a + 1] - d[b + 1], db = d[a + 2] - d[b + 2];
      if (dr * dr + dg * dg + db * db < tol2 / 9) { bg[j] = 1; q.push(j); }
    }
  }
  const m = ctx.createImageData(sw, sh);
  for (let i = 0; i < sw * sh; i++) { const v = bg[i] ? 0 : 255; m.data[i * 4] = m.data[i * 4 + 1] = m.data[i * 4 + 2] = v; m.data[i * 4 + 3] = 255; }
  ctx.putImageData(m, 0, 0);
  const out = mk(w, h);
  const oc = out.getContext('2d')!;
  oc.fillStyle = '#000'; oc.fillRect(0, 0, w, h);
  oc.imageSmoothingQuality = 'high';
  oc.drawImage(c, 0, 0, w, h);
  return out;
}

/** Paint keep (white) / remove (black) strokes onto a mask canvas. */
export function paintMask(mask: HTMLCanvasElement, st: Stroke) {
  const ctx = mask.getContext('2d')!;
  ctx.save();
  ctx.strokeStyle = st.mode === 'erase' ? '#000' : '#fff';
  ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = (st.size * Math.min(mask.width, mask.height)) / 1000 * 0.2;
  strokePath(ctx, st, mask.width, mask.height, (st.size * Math.min(mask.width, mask.height)) / 1000);
  ctx.restore();
}
