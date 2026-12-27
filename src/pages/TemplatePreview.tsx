// Real previews of templates, made with built-in sample pictures and the SAME renderer the editor and the
// export use. People see what a template does before they choose their own photos and videos.
import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { buildVideoFromTemplate, applyPhotoTemplate, VIDEO_TEMPLATES, PHOTO_TEMPLATES, type VideoTemplate, type PhotoTemplate } from '../lib/templates';
import { samplePictures } from '../lib/samples';
import { Renderer } from '../lib/render';
import { projectDuration } from '../lib/timeline';
import { newPhotoProject } from '../lib/projects';
import { renderPhoto, outputSize } from '../photo/photoRender';
import { loadImage, mediaURL } from '../lib/media';
import type { VideoProject } from '../lib/types';
import { useT } from '../i18n';

/** Sample pictures for a template: a different order per template so the cards do not all look alike. */
async function samplesFor(id: string, n = 4) {
  const all = await samplePictures();
  const k = Math.max(0, [...VIDEO_TEMPLATES, ...PHOTO_TEMPLATES].findIndex((t) => t.id === id));
  return Array.from({ length: n }, (_, i) => all[(k + i) % all.length]);
}

export async function sampleVideoProject(tpl: VideoTemplate, short = 360): Promise<VideoProject> {
  return buildVideoFromTemplate(tpl, await samplesFor(tpl.id), undefined, undefined, short);
}

/** A moment that shows the template well: its first title fully on screen, or 1 s in. */
function posterTime(p: VideoProject) {
  const o = p.overlays[0];
  return o ? o.start + Math.min(2.4, o.duration * 0.75) : Math.min(1, projectDuration(p) / 2);
}

const thumbs = new Map<string, Promise<string>>();
let queue: Promise<unknown> = Promise.resolve();
/** One at a time, so a phone is not asked to draw twenty previews at once. */
function queued<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => {});
  return run;
}

async function drawVideoThumb(tpl: VideoTemplate) {
  const p = await sampleVideoProject(tpl, 320);
  const r = new Renderer(() => p);
  try {
    await r.ensure(p);
    const c = document.createElement('canvas'); c.width = p.width; c.height = p.height;
    r.draw(c.getContext('2d')!, p, posterTime(p));
    return c.toDataURL('image/jpeg', 0.82);
  } finally { r.dispose(); }
}

async function drawPhotoThumb(tpl: PhotoTemplate, long = 480) {
  const [m] = await samplesFor(tpl.id, 1);
  const p = applyPhotoTemplate(newPhotoProject(m), tpl);
  const base = await loadImage(await mediaURL(m.id));
  const o = outputSize(p);
  const out = renderPhoto(p, { base, layerImages: new Map() }, { scale: Math.min(1, long / Math.max(o.w, o.h)) });
  return out.toDataURL('image/jpeg', 0.85);
}

/** Data URL of a template's preview picture (cached for the session). */
export function templateThumb(kind: 'video' | 'photo', id: string): Promise<string> {
  const key = kind + ':' + id;
  let t = thumbs.get(key);
  if (!t) {
    t = queued(() => {
      if (kind === 'video') return drawVideoThumb(VIDEO_TEMPLATES.find((x) => x.id === id)!);
      return drawPhotoThumb(PHOTO_TEMPLATES.find((x) => x.id === id)!);
    });
    t.catch(() => thumbs.delete(key));
    thumbs.set(key, t);
  }
  return t;
}

/** The template playing in a loop with the sample pictures (play / pause / restart). */
export function TemplateLivePreview({ tpl }: { tpl: VideoTemplate }) {
  const t = useT();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [playing, setPlaying] = useState(true);
  const [ready, setReady] = useState(false);
  const [pos, setPos] = useState(0);
  const state = useRef({ p: null as VideoProject | null, r: null as Renderer | null, start: 0, offset: 0, playing: true, dur: 1 });

  useEffect(() => {
    let raf = 0, live = true;
    const s = state.current;
    void (async () => {
      const p = await sampleVideoProject(tpl, 480);
      if (!live) return;
      const r = new Renderer(() => p);
      await r.ensure(p);
      if (!live) { r.dispose(); return; }
      Object.assign(s, { p, r, dur: Math.max(0.5, projectDuration(p)), start: performance.now(), offset: 0 });
      const c = canvasRef.current!;
      c.width = p.width; c.height = p.height;
      setReady(true);
      const ctx = c.getContext('2d')!;
      let lastPos = -1;
      const frame = () => {
        if (!live) return;
        const now = performance.now();
        const time = s.playing ? (s.offset + (now - s.start) / 1000) % s.dur : s.offset;
        r.draw(ctx, p, time);
        const k = Math.round((time / s.dur) * 200);
        if (k !== lastPos) { lastPos = k; setPos(time / s.dur); }
        raf = requestAnimationFrame(frame);
      };
      frame();
    })();
    return () => { live = false; cancelAnimationFrame(raf); s.r?.dispose(); s.r = null; };
  }, [tpl]);

  const toggle = () => {
    const s = state.current;
    if (s.playing) s.offset = (s.offset + (performance.now() - s.start) / 1000) % s.dur;
    else s.start = performance.now();
    s.playing = !s.playing;
    setPlaying(s.playing);
  };
  const restart = () => { const s = state.current; s.offset = 0; s.start = performance.now(); };
  const [a, b] = tpl.aspect;

  return (
    <div>
      <div className="relative mx-auto rounded-xl overflow-hidden bg-black" style={{ aspectRatio: `${a} / ${b}`, maxHeight: '42vh', maxWidth: '100%', width: a >= b ? '100%' : undefined, height: a < b ? '42vh' : undefined }}>
        <canvas ref={canvasRef} data-template-live={ready ? 'playing' : 'loading'} className="w-full h-full" aria-label={t('Preview of {name} with sample pictures', { name: tpl.name })} role="img" />
        {!ready && <div className="absolute inset-0 grid place-items-center text-xs text-white/60">{t('Loading preview…')}</div>}
      </div>
      <div className="flex items-center gap-2 mt-2">
        <button type="button" onClick={toggle} className="p-2 rounded-full bg-white/10" aria-label={playing ? t('Pause preview') : t('Play preview')}>{playing ? <Pause size={16} /> : <Play size={16} />}</button>
        <button type="button" onClick={restart} className="p-2 rounded-full bg-white/10" aria-label={t('Restart preview')}><RotateCcw size={16} /></button>
        <div className="flex-1 h-1 rounded bg-white/10 overflow-hidden"><div className="h-full bg-turq" style={{ width: `${pos * 100}%` }} /></div>
      </div>
      <p className="text-[11px] text-white/50 mt-1">{t('Sample pictures. Your own photos and videos replace them.')}</p>
    </div>
  );
}
