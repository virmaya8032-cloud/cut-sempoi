// Crop directly on the video: shows the whole source frame of the selected clip with a crop box on top.
// Drag inside the box to move it, drag a corner to resize. With a ratio chosen (9:16, 1:1...) the box
// keeps that shape. Values are stored as clip.crop (0..1 of the source frame), the same data the
// renderer uses for preview and export.
import { useEffect, useRef, useState } from 'react';
import type { Clip, CropRect } from '../lib/types';

type Upd = (fn: (q: any) => any, merge?: string) => void;
type Handle = 'move' | 'nw' | 'ne' | 'sw' | 'se';
export type CropRatio = { id: string; w: number; h: number };
/** Crop shapes. w/h 0 = free. "original" takes the clip's own shape. */
export const CROP_RATIOS: { id: string; label: string; hint?: string; w: number; h: number }[] = [
  { id: 'free', label: 'Free', w: 0, h: 0 },
  { id: 'original', label: 'Original', w: -1, h: -1 },
  { id: '9:16', label: '9:16', hint: 'TikTok / Reels / Shorts', w: 9, h: 16 },
  { id: '16:9', label: '16:9', hint: 'YouTube', w: 16, h: 9 },
  { id: '1:1', label: '1:1', hint: 'Instagram', w: 1, h: 1 },
  { id: '4:5', label: '4:5', hint: 'Instagram / Facebook', w: 4, h: 5 },
  { id: '5:4', label: '5:4', w: 5, h: 4 },
  { id: '3:4', label: '3:4', w: 3, h: 4 },
  { id: '4:3', label: '4:3', w: 4, h: 3 },
  { id: '2:3', label: '2:3', w: 2, h: 3 },
  { id: '3:2', label: '3:2', w: 3, h: 2 },
  { id: '1.91:1', label: '1.91:1', hint: 'Facebook / LinkedIn', w: 1.91, h: 1 },
  { id: '2:1', label: '2:1', w: 2, h: 1 },
  { id: '21:9', label: '21:9', hint: 'Cinema', w: 21, h: 9 },
];
const MIN = 0.05;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Largest centred crop with pixel aspect rw:rh in a sw×sh frame, as normalised values. */
export function cropForRatio(sw: number, sh: number, rw: number, rh: number, around?: CropRect): CropRect {
  let w = 1, h = (sw * rh) / (sh * rw);
  if (h > 1) { h = 1; w = (sh * rw) / (sw * rh); }
  const cx = around ? around.x + around.w / 2 : 0.5, cy = around ? around.y + around.h / 2 : 0.5;
  return { x: clamp(cx - w / 2, 0, 1 - w), y: clamp(cy - h / 2, 0, 1 - h), w, h };
}

export default function CropOverlay({ clip, source, update, ratio, onCommit }: {
  clip: Clip; source: () => HTMLVideoElement | HTMLImageElement | null; update: Upd; ratio: CropRatio;
  /** Called when a drag ends, with the crop and the source size in pixels. */
  onCommit?: (crop: CropRect, src: { w: number; h: number }) => void;
}) {
  const cv = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const outer = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = outer.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setRoom({ w: el.clientWidth - 24, h: el.clientHeight - 24 }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [size, setSize] = useState({ w: 16, h: 9 });
  const crop = clip.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const drag = useRef<{ h: Handle; x0: number; y0: number; start: CropRect } | null>(null);

  // draw the full source frame continuously (follows playback and seeking)
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const el = source(), c = cv.current;
      if (!el || !c) return;
      const sw = el instanceof HTMLVideoElement ? el.videoWidth : el.naturalWidth;
      const sh = el instanceof HTMLVideoElement ? el.videoHeight : el.naturalHeight;
      if (!sw || !sh) return;
      if (sw !== size.w || sh !== size.h) setSize({ w: sw, h: sh });
      const k = Math.min(1, 720 / Math.max(sw, sh));
      const W = Math.round(sw * k), H = Math.round(sh * k);
      if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
      if (el instanceof HTMLVideoElement && el.readyState < 2) return;
      c.getContext('2d')!.drawImage(el, 0, 0, W, H);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [source, size.w, size.h]);

  const last = useRef<CropRect | null>(null);
  const set = (r: CropRect) => { last.current = r; update((q) => { const x = q.clips.find((y: Clip) => y.id === clip.id); if (x) x.crop = r; return q; }, 'crop-drag'); };

  const onDown = (h: Handle) => (e: React.PointerEvent) => {
    e.stopPropagation(); e.preventDefault();
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    drag.current = { h, x0: e.clientX, y0: e.clientY, start: { ...crop } };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current, frame = box.current?.getBoundingClientRect();
    if (!d || !frame) return;
    e.stopPropagation();
    const dx = (e.clientX - d.x0) / frame.width, dy = (e.clientY - d.y0) / frame.height;
    const s = d.start;
    if (d.h === 'move') { set({ ...s, x: clamp(s.x + dx, 0, 1 - s.w), y: clamp(s.y + dy, 0, 1 - s.h) }); return; }
    // corner resize: the opposite corner stays fixed
    const left = d.h === 'nw' || d.h === 'sw', top = d.h === 'nw' || d.h === 'ne';
    const ax = left ? s.x + s.w : s.x, ay = top ? s.y + s.h : s.y; // anchor
    let w = clamp(left ? s.w - dx : s.w + dx, MIN, left ? ax : 1 - ax);
    let h = clamp(top ? s.h - dy : s.h + dy, MIN, top ? ay : 1 - ay);
    if (ratio.w) {
      const k = (size.w * ratio.h) / (size.h * ratio.w); // h = w * k in normalised units
      const maxW = left ? ax : 1 - ax, maxH = top ? ay : 1 - ay;
      w = Math.max(w, h / k);
      w = Math.min(w, maxW, maxH / k);
      w = Math.max(w, MIN);
      h = w * k;
    }
    set({ x: left ? ax - w : ax, y: top ? ay - h : ay, w, h });
  };
  const onUp = (e: React.PointerEvent) => {
    if (!drag.current) return;
    e.stopPropagation();
    drag.current = null;
    if (last.current) onCommit?.(last.current, size);
    last.current = null;
  };

  const pct = (v: number) => `${v * 100}%`;
  const corner = (h: Handle, cls: string) => (
    <span onPointerDown={onDown(h)} aria-label={`Resize crop ${h}`} role="slider" aria-valuenow={Math.round(crop.w * 100)}
      className={`absolute w-7 h-7 -m-3.5 rounded-full bg-white border-2 border-turq shadow-lg touch-none ${cls}`} />
  );
  return (
    <div ref={outer} className="absolute inset-0 z-20 flex items-center justify-center bg-ink-950" data-crop-overlay
      onPointerDown={(e) => e.stopPropagation()} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
      <div ref={box} className="relative touch-none select-none" style={fitBox(room, size)}>
        <canvas ref={cv} className="w-full h-full block" />
        {/* darken outside the crop */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute" style={{ left: pct(crop.x), top: pct(crop.y), width: pct(crop.w), height: pct(crop.h), boxShadow: '0 0 0 9999px rgba(0,0,0,.6)' }} />
        </div>
        <div data-crop-box onPointerDown={onDown('move')} className="absolute border-2 border-white cursor-move touch-none"
          style={{ left: pct(crop.x), top: pct(crop.y), width: pct(crop.w), height: pct(crop.h) }}>
          <div className="absolute inset-0 pointer-events-none grid grid-cols-3 grid-rows-3">
            {Array.from({ length: 9 }, (_, i) => <span key={i} className="border border-white/25" />)}
          </div>
          {corner('nw', 'left-0 top-0 cursor-nwse-resize')}
          {corner('ne', 'right-0 top-0 cursor-nesw-resize')}
          {corner('sw', 'left-0 bottom-0 cursor-nesw-resize')}
          {corner('se', 'right-0 bottom-0 cursor-nwse-resize')}
        </div>
      </div>
    </div>
  );
}

function fitBox(room: { w: number; h: number }, src: { w: number; h: number }) {
  if (room.w <= 0 || room.h <= 0) return { width: 0, height: 0 };
  const k = Math.min(room.w / src.w, room.h / src.h);
  return { width: Math.floor(src.w * k), height: Math.floor(src.h * k) };
}
