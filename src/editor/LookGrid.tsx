// Picture buttons for filters, effects, transitions and animations. Each picture is drawn by the same
// renderer as the preview and the export, using a frame of the user's own clip, so people can see a look
// before they choose it (instead of choosing by name only).
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { Clip, VideoProject } from '../lib/types';
import { Renderer } from '../lib/render';
import { blankVideoProject } from '../lib/projects';
import { newClip } from '../lib/timeline';
import { registerMemoryMedia, forgetMemoryMedia } from '../lib/media';
import { samplePictures } from '../lib/samples';
import { uid } from '../lib/db';
import { useT } from '../i18n';

/** Where the pictures come from: the clip being edited (video frame or photo). */
export const LookSource = createContext<() => LookElement | null>(() => null);

const SIZE = 144;
export type LookElement = HTMLVideoElement | HTMLImageElement | ImageBitmap;

export interface Look {
  id: string; name: string; active: boolean; onPick: () => void;
  /** Changes to the edited clip (filter, effects, animation…). */
  patch?: Partial<Clip>;
  /** Transition type between the clip and a second picture. */
  transition?: string;
}

interface Stage { r: Renderer; base: VideoProject; a: Clip; b: Clip }

function grab(el: LookElement | null): HTMLCanvasElement | null {
  if (!el) return null;
  const w = 'videoWidth' in el ? el.videoWidth : 'naturalWidth' in el ? el.naturalWidth : el.width;
  const h = 'videoHeight' in el ? el.videoHeight : 'naturalHeight' in el ? el.naturalHeight : el.height;
  if (!w || !h || ('readyState' in el && el.readyState < 2)) return null;
  const c = document.createElement('canvas'); c.width = SIZE * 2; c.height = SIZE * 2;
  const s = Math.max(c.width / w, c.height / h);
  c.getContext('2d')!.drawImage(el, (c.width - w * s) / 2, (c.height - h * s) / 2, w * s, h * s);
  return c;
}

/** A tiny two-clip project the renderer can draw: clip A = the user's frame, clip B = a sample picture. */
function useStage(): Stage | null {
  const source = useContext(LookSource);
  const [stage, setStage] = useState<Stage | null>(null);
  useEffect(() => {
    let live = true, r: Renderer | null = null;
    const id = 'look-' + uid();
    void (async () => {
      const samples = await samplePictures();
      let meta = samples[0];
      const frame = grab(source());
      if (frame) {
        const blob = await new Promise<Blob | null>((res) => frame.toBlob(res, 'image/jpeg', 0.9));
        if (blob) { registerMemoryMedia(id, blob); meta = { ...samples[0], id, width: frame.width, height: frame.height }; }
      }
      if (!live) return;
      const base = blankVideoProject('look', SIZE, SIZE, 30);
      const other = samples[2];
      base.media = [meta, other];
      const a = { ...newClip(meta, 'main', 2), fit: 'fill' as const };
      const b = { ...newClip(other, 'main', 2), fit: 'fill' as const };
      base.clips = [a, b];
      r = new Renderer(() => base);
      await r.ensure(base);
      if (live) setStage({ r, base, a, b }); else r.dispose();
    })().catch((e) => console.warn('look previews failed', e));
    return () => { live = false; r?.dispose(); forgetMemoryMedia(id); };
  }, [source]);
  return stage;
}

function drawLook(stage: Stage, look: Look, ctx: CanvasRenderingContext2D, seconds: number) {
  const a = { ...stage.a, ...look.patch };
  if (look.transition && look.transition !== 'none') {
    // 1 s of the first picture, then a 1 s transition into the second
    const b = { ...stage.b, transitionIn: { type: look.transition, duration: 1, intensity: 70 } };
    stage.r.draw(ctx, { ...stage.base, clips: [a, b] }, 0.6 + (seconds % 2) * 0.7);
    return;
  }
  stage.r.draw(ctx, { ...stage.base, clips: [a] }, a.anim ? seconds % 1.6 : 0.5);
}

function LookButton({ look, stage, wide }: { look: Look; stage: Stage | null; wide?: boolean }) {
  const t = useT();
  const ref = useRef<HTMLCanvasElement>(null);
  const moving = !!look.patch?.anim || (!!look.transition && look.transition !== 'none');
  const key = JSON.stringify([look.patch, look.transition]);
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const c = ref.current;
    if (!stage || !c) return;
    const ctx = c.getContext('2d')!;
    let raf = 0, last = 0, seen = true;
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; });
    io.observe(c);
    const paint = (now: number) => {
      // ~15 fps and only while on screen, to stay light on phones
      if (seen && now - last > 66) { last = now; drawLook(stage, look, ctx, now / 1000); if (!drawn) setDrawn(true); }
      if (moving || !last) raf = requestAnimationFrame(paint);
    };
    raf = requestAnimationFrame(paint);
    return () => { cancelAnimationFrame(raf); io.disconnect(); };
  }, [stage, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <button type="button" onClick={look.onPick} aria-pressed={look.active} className={`flex flex-col items-center gap-1 ${wide ? '' : 'w-[76px] shrink-0'}`}>
      <span className={`block w-[72px] h-[72px] rounded-xl overflow-hidden border-2 bg-ink-700 ${look.active ? 'border-turq' : 'border-transparent'}`}>
        <canvas ref={ref} aria-hidden width={SIZE} height={SIZE} data-look={drawn ? 'ready' : 'loading'} className="w-full h-full" />
      </span>
      <span className={`text-[10px] leading-tight text-center ${look.active ? 'text-turq' : 'text-white/75'}`}>{t(look.name)}</span>
    </button>
  );
}

export default function LookGrid({ looks, row }: { looks: Look[]; row?: boolean }) {
  const stage = useStage();
  return (
    <div className={row ? 'flex gap-1 overflow-x-auto no-scrollbar py-1' : 'grid grid-cols-4 sm:grid-cols-8 gap-x-1 gap-y-2 py-1'}>
      {looks.map((l) => <LookButton key={l.id} look={l} stage={stage} wide={!row} />)}
    </div>
  );
}
