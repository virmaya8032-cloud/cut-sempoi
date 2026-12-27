// Multi-track timeline: overlay (PiP) lanes, main lane, text/sticker lane, audio lanes, captions.
import { useEffect, useRef, useState, type PointerEvent as RPE } from 'react';
import { Plus, Type, Music, Captions, Layers, ArrowLeftRight } from 'lucide-react';
import type { VideoProject, Clip } from '../lib/types';
import { layoutMain, clipDuration, audioDuration, snap, snapPoints, MIN_CLIP } from '../lib/timeline';
import { fmtTime } from '../lib/media';

export type Sel = { type: 'clip' | 'overlay' | 'audio' | 'subtitle' | 'transition'; id: string } | null;

interface Props {
  p: VideoProject;
  time: number;
  pps: number;
  setPps: (n: number) => void;
  sel: Sel;
  setSel: (s: Sel) => void;
  seek: (t: number) => void;
  update: (fn: (p: VideoProject) => VideoProject, merge?: string) => void;
  onAddMedia: () => void;
  /** A clip was tapped (not dragged). */
  onTapClip: (id: string) => void;
  /** A tool panel is open: take less height, so the preview stays big enough to see the edit. */
  compact: boolean;
}

const ROW = 52;
const HEAD = 44;

type Drag =
  | { kind: 'move'; type: 'overlay' | 'audio' | 'subtitle' | 'pip'; id: string; x0: number; start0: number }
  | { kind: 'reorder'; id: string; x0: number; dx: number }
  | { kind: 'trim'; type: 'clip' | 'overlay' | 'audio' | 'subtitle'; id: string; side: 'l' | 'r'; x0: number; orig: any }
  | { kind: 'scrub' }
  /** Finger on an item: swiping scrolls the timeline; holding still picks the item up (then `next` starts). */
  | { kind: 'pan'; x0: number; y0: number; left: number; top: number; next: Extract<Drag, { x0: number; id: string }>; moved: boolean };

export default function Timeline({ p, time, pps, setPps, sel, setSel, seek, update, onAddMedia, onTapClip, compact }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const hold = useRef(0);
  useEffect(() => () => clearTimeout(hold.current), []);
  const pointers = useRef(new Map<number, number>());
  const pinch = useRef<{ d0: number; pps0: number } | null>(null);
  const main = layoutMain(p.clips);
  const total = Math.max(5, ...[0, ...main.map((m) => m.end), ...p.overlays.map((o) => o.start + o.duration), ...p.audio.map((a) => a.start + audioDuration(a)), ...p.clips.filter((c) => c.lane === 'overlay').map((c) => c.start + clipDuration(c))]);
  const width = (total + 5) * pps;
  const pipLayers = [...new Set(p.clips.filter((c) => c.lane === 'overlay').map((c) => c.layer))].sort((a, b) => b - a);
  const audioTracks = [...new Set([0, ...p.audio.map((a) => a.track)])].sort();

  // keep playhead visible during playback
  useEffect(() => {
    const s = scroller.current;
    if (!s) return;
    const x = time * pps;
    if (x < s.scrollLeft + 40 || x > s.scrollLeft + s.clientWidth - 40) s.scrollLeft = Math.max(0, x - s.clientWidth / 3);
  }, [time, pps]);

  // in the low timeline, bring the selected item's lane into view
  useEffect(() => {
    const s = scroller.current, el = s?.querySelector('[data-selected]');
    if (!compact || !s || !el) return;
    const a = el.getBoundingClientRect(), b = s.getBoundingClientRect();
    if (a.bottom > b.bottom || a.top < b.top) s.scrollTop += a.top - b.top - 28;
  }, [compact, sel]);

  // ctrl/trackpad pinch zoom
  useEffect(() => {
    const s = scroller.current;
    if (!s) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      setPps(Math.max(8, Math.min(600, pps * (e.deltaY < 0 ? 1.12 : 0.89))));
    };
    s.addEventListener('wheel', wheel, { passive: false });
    return () => s.removeEventListener('wheel', wheel);
  }, [pps, setPps]);

  const tol = 10 / pps;
  const pts = () => snapPoints(p, time);
  const xToT = (clientX: number) => {
    const s = scroller.current!;
    return Math.max(0, (clientX - s.getBoundingClientRect().left + s.scrollLeft) / pps);
  };

  const onDown = (e: RPE) => {
    pointers.current.set(e.pointerId, e.clientX);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { d0: Math.abs(a - b) || 1, pps0: pps };
      clearTimeout(hold.current);
      setDrag(null);
    }
  };
  /** Start dragging an item. With a finger, a swipe must scroll the timeline instead of moving the clip by accident. */
  const grab = (e: RPE, next: Extract<Drag, { kind: 'move' | 'reorder' }>, selected: boolean) => {
    if (pointers.current.size > 1) return;
    if (e.pointerType !== 'touch' || (selected && next.kind === 'move')) { setDrag(next); return; }
    const s = scroller.current!;
    clearTimeout(hold.current);
    setDrag({ kind: 'pan', x0: e.clientX, y0: e.clientY, left: s.scrollLeft, top: s.scrollTop, next, moved: false });
    hold.current = window.setTimeout(() => { navigator.vibrate?.(15); setDrag((d) => (d?.kind === 'pan' && !d.moved ? d.next : d)); }, 350);
  };
  const onMove = (e: RPE) => {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, e.clientX);
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      setPps(Math.max(8, Math.min(600, pinch.current.pps0 * (Math.abs(a - b) / pinch.current.d0))));
      return;
    }
    if (!drag) return;
    if (drag.kind === 'pan') {
      const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
      if (!drag.moved && Math.hypot(dx, dy) < 8) return;
      clearTimeout(hold.current);
      if (!drag.moved) setDrag({ ...drag, moved: true });
      scroller.current!.scrollLeft = drag.left - dx;
      scroller.current!.scrollTop = drag.top - dy;
      return;
    }
    if (drag.kind === 'scrub') { seek(xToT(e.clientX)); return; }
    if (drag.kind === 'reorder') { setDrag({ ...drag, dx: e.clientX - drag.x0 }); return; }
    const dt = (e.clientX - drag.x0) / pps;
    if (drag.kind === 'move') {
      const ns = Math.max(0, snap(drag.start0 + dt, pts(), tol));
      update((q) => {
        if (drag.type === 'overlay') { const o = q.overlays.find((x) => x.id === drag.id); if (o) o.start = ns; }
        if (drag.type === 'audio') { const a = q.audio.find((x) => x.id === drag.id); if (a) a.start = ns; }
        if (drag.type === 'pip') { const c = q.clips.find((x) => x.id === drag.id); if (c) c.start = ns; }
        if (drag.type === 'subtitle') { const s = q.subtitles.find((x) => x.id === drag.id); if (s) { const d = s.end - s.start; s.start = ns; s.end = ns + d; } }
        return q;
      }, 'drag-' + drag.id);
    }
    if (drag.kind === 'trim') trim(drag, dt);
  };
  const onUp = (e: RPE) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    clearTimeout(hold.current);
    if (e.type === 'pointerup') {
      const tapped = drag?.kind === 'pan' && !drag.moved ? drag.next : drag?.kind === 'reorder' || drag?.kind === 'move' ? drag : null;
      if (tapped && Math.abs(e.clientX - tapped.x0) <= 6 && (tapped.kind === 'reorder' || tapped.type === 'pip')) onTapClip(tapped.id);
    }
    if (drag?.kind === 'reorder' && e.type === 'pointerup') {
      const mains = p.clips.filter((c) => c.lane === 'main');
      const m = main.find((x) => x.clip.id === drag.id);
      if (m && Math.abs(drag.dx) > 6) {
        const centre = (m.start + m.end) / 2 + drag.dx / pps;
        let idx = main.filter((x) => x.clip.id !== drag.id && (x.start + x.end) / 2 < centre).length;
        idx = Math.max(0, Math.min(mains.length - 1, idx));
        update((q) => {
          const ms = q.clips.filter((c) => c.lane === 'main');
          const others = q.clips.filter((c) => c.lane !== 'main');
          const i = ms.findIndex((c) => c.id === drag.id);
          const [c] = ms.splice(i, 1);
          ms.splice(idx, 0, c);
          q.clips = [...ms, ...others];
          return q;
        });
      }
    }
    setDrag(null);
  };

  function trim(d: Extract<Drag, { kind: 'trim' }>, dt: number) {
    update((q) => {
      if (d.type === 'clip') {
        const c = q.clips.find((x) => x.id === d.id);
        if (!c) return q;
        const o = d.orig as Clip;
        const meta = q.media.find((m) => m.id === c.mediaId);
        const isImg = meta?.kind === 'image' || c.freeze !== undefined;
        const max = isImg ? 3600 : meta?.duration ?? o.out;
        const sp = isImg ? 1 : c.speed;
        if (d.side === 'r') {
          if (c.reverse && !isImg) c.in = Math.max(0, Math.min(o.out - MIN_CLIP * sp, o.in - dt * sp));
          else c.out = Math.max(o.in + MIN_CLIP * sp, Math.min(max, o.out + dt * sp));
        } else {
          if (isImg) { c.out = Math.max(MIN_CLIP, o.out - dt); if (c.lane === 'overlay') c.start = Math.max(0, o.start + o.out - c.out); }
          else if (c.reverse) c.out = Math.max(o.in + MIN_CLIP * sp, Math.min(max, o.out - dt * sp));
          else {
            c.in = Math.max(0, Math.min(o.out - MIN_CLIP * sp, o.in + dt * sp));
            if (c.lane === 'overlay') c.start = Math.max(0, o.start + (c.in - o.in) / sp);
          }
        }
      } else if (d.type === 'overlay') {
        const o = q.overlays.find((x) => x.id === d.id); const g = d.orig;
        if (!o) return q;
        if (d.side === 'r') o.duration = Math.max(MIN_CLIP, snap(g.start + g.duration + dt, pts(), tol) - g.start);
        else { const ns = Math.min(g.start + g.duration - MIN_CLIP, Math.max(0, snap(g.start + dt, pts(), tol))); o.duration = g.duration + (g.start - ns); o.start = ns; }
      } else if (d.type === 'audio') {
        const a = q.audio.find((x) => x.id === d.id); const g = d.orig;
        if (!a) return q;
        const meta = q.media.find((m) => m.id === a.mediaId);
        if (d.side === 'r') a.out = Math.max(g.in + MIN_CLIP, Math.min(meta?.duration ?? g.out, g.out + dt * a.speed));
        else { a.in = Math.max(0, Math.min(g.out - MIN_CLIP, g.in + dt * a.speed)); a.start = Math.max(0, g.start + (a.in - g.in) / a.speed); }
      } else if (d.type === 'subtitle') {
        const s = q.subtitles.find((x) => x.id === d.id); const g = d.orig;
        if (!s) return q;
        if (d.side === 'r') s.end = Math.max(g.start + MIN_CLIP, g.end + dt); else s.start = Math.min(g.end - MIN_CLIP, Math.max(0, g.start + dt));
      }
      return q;
    }, 'trim-' + d.id);
  }

  const handle = (side: 'l' | 'r', type: Extract<Drag, { kind: 'trim' }>['type'], id: string, orig: unknown) => (
    <div
      onPointerDown={(e) => { e.stopPropagation(); onDown(e); (e.target as HTMLElement).setPointerCapture?.(e.pointerId); setDrag({ kind: 'trim', type, id, side, x0: e.clientX, orig: structuredClone(orig) }); }}
      className={`absolute top-0 bottom-0 w-3 ${side === 'l' ? 'left-0 rounded-l-lg' : 'right-0 rounded-r-lg'} bg-white cursor-ew-resize flex items-center justify-center touch-none`}
      aria-label={side === 'l' ? 'Trim start' : 'Trim end'}
    ><div className="w-0.5 h-4 bg-ink-900 rounded" /></div>
  );

  const isSel = (type: string, id: string) => sel?.type === type && sel.id === id;
  const mediaOf = (id: string) => p.media.find((m) => m.id === id);

  const ticks = [];
  const step = pps > 120 ? 0.5 : pps > 40 ? 1 : pps > 15 ? 5 : 10;
  for (let t = 0; t <= total + 5; t += step) ticks.push(t);

  return (
    <div className="relative select-none bg-ink-950 border-t border-white/5">
      <div ref={scroller} className={`overflow-x-auto overflow-y-auto no-scrollbar touch-pan-x ${compact ? 'max-h-[20vh]' : 'max-h-[40vh]'}`}
        onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerDown={onDown}>
        <div style={{ width, minWidth: '100%' }} className="relative pb-2">
          {/* ruler */}
          <div className="h-6 relative cursor-pointer border-b border-white/5 touch-none"
            onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture?.(e.pointerId); seek(xToT(e.clientX)); setDrag({ kind: 'scrub' }); }}>
            {ticks.map((t) => (
              <div key={t} className="absolute top-0 h-full border-l border-white/10 text-[9px] text-white/40 pl-0.5" style={{ left: t * pps }}>{Number.isInteger(t) && t % (step >= 1 ? step * 2 : 1) === 0 ? fmtTime(t, false) : ''}</div>
            ))}
          </div>

          {/* PiP / overlay video lanes */}
          {pipLayers.map((layer) => (
            <Lane key={'pip' + layer} icon={<Layers size={14} />} label={`Overlay ${layer + 1}`}>
              {p.clips.filter((c) => c.lane === 'overlay' && c.layer === layer).map((c) => {
                const d = clipDuration(c); const m = mediaOf(c.mediaId);
                return (
                  <Block key={c.id} left={c.start * pps} width={d * pps} sel={isSel('clip', c.id)} color="bg-volt/40" thumb={m?.thumb}
                    onDown={(e) => { onDown(e); setSel({ type: 'clip', id: c.id }); grab(e, { kind: 'move', type: 'pip', id: c.id, x0: e.clientX, start0: c.start }, isSel('clip', c.id)); }}>
                    {isSel('clip', c.id) && <>{handle('l', 'clip', c.id, c)}{handle('r', 'clip', c.id, c)}</>}
                    <span className="px-3 truncate">{m?.name}</span>
                  </Block>
                );
              })}
            </Lane>
          ))}

          {/* main lane */}
          <Lane icon={<ArrowLeftRight size={14} />} label="Main" tall>
            {main.map((m, i) => {
              const c = m.clip; const meta = mediaOf(c.mediaId);
              const dx = drag?.kind === 'reorder' && drag.id === c.id ? drag.dx : 0;
              return (
                <div key={c.id} data-main-clip={i}>
                  <Block left={m.start * pps + dx} width={(m.end - m.start) * pps} sel={isSel('clip', c.id)} color="bg-turq/25" thumb={meta?.thumb} tall z={dx ? 20 : 1}
                    onDown={(e) => { onDown(e); setSel({ type: 'clip', id: c.id }); grab(e, { kind: 'reorder', id: c.id, x0: e.clientX, dx: 0 }, isSel('clip', c.id)); }}>
                    {isSel('clip', c.id) && <>{handle('l', 'clip', c.id, c)}{handle('r', 'clip', c.id, c)}</>}
                    <span className="px-3 truncate text-[10px] bg-black/50 rounded self-end mb-1 ml-1">
                      {c.speed !== 1 ? `${c.speed}x · ` : ''}{c.reverse ? '⟲ ' : ''}{c.freeze !== undefined ? '❄ ' : ''}{fmtTime(m.end - m.start)}
                    </span>
                  </Block>
                  {i > 0 && (
                    <button aria-label="Transition" title="Transition"
                      onClick={() => setSel({ type: 'transition', id: c.id })}
                      className={`absolute z-30 top-1/2 -translate-y-1/2 -translate-x-1/2 w-6 h-6 rounded-md border text-[10px] flex items-center justify-center before:absolute before:-inset-2 before:content-[''] ${isSel('transition', c.id) ? 'bg-turq text-ink-950 border-turq' : 'bg-ink-800 border-white/30'} ${c.transitionIn && c.transitionIn.type !== 'none' ? 'ring-2 ring-volt' : ''}`}
                      style={{ left: (m.start + m.trans / 2) * pps }}>⇄</button>
                  )}
                </div>
              );
            })}
            <button onClick={onAddMedia} className="absolute top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg bg-white text-ink-950 flex items-center justify-center shadow" style={{ left: (main.length ? main[main.length - 1].end : 0) * pps + 8 }} aria-label="Add media"><Plus size={18} /></button>
          </Lane>

          {/* text, stickers, shapes */}
          <Lane icon={<Type size={14} />} label="Text">
            {p.overlays.map((o) => (
              <Block key={o.id} left={o.start * pps} width={o.duration * pps} sel={isSel('overlay', o.id)} color={o.kind === 'text' ? 'bg-amber-400/40' : 'bg-pink-400/40'}
                onDown={(e) => { onDown(e); setSel({ type: 'overlay', id: o.id }); grab(e, { kind: 'move', type: 'overlay', id: o.id, x0: e.clientX, start0: o.start }, isSel('overlay', o.id)); }}>
                {isSel('overlay', o.id) && <>{handle('l', 'overlay', o.id, o)}{handle('r', 'overlay', o.id, o)}</>}
                <span className="px-3 truncate">{o.kind === 'image' ? 'Image' : o.kind === 'shape' ? o.shape : o.text}</span>
              </Block>
            ))}
          </Lane>

          {audioTracks.map((tr) => (
            <Lane key={'a' + tr} icon={<Music size={14} />} label={`Audio ${tr + 1}`}>
              {p.audio.filter((a) => a.track === tr).map((a) => (
                <Block key={a.id} left={a.start * pps} width={audioDuration(a) * pps} sel={isSel('audio', a.id)} color="bg-emerald-500/40"
                  onDown={(e) => { onDown(e); setSel({ type: 'audio', id: a.id }); grab(e, { kind: 'move', type: 'audio', id: a.id, x0: e.clientX, start0: a.start }, isSel('audio', a.id)); }}>
                  {isSel('audio', a.id) && <>{handle('l', 'audio', a.id, a)}{handle('r', 'audio', a.id, a)}</>}
                  <Waveform mediaId={a.mediaId} />
                  <span className="px-3 truncate relative">{mediaOf(a.mediaId)?.name}</span>
                </Block>
              ))}
            </Lane>
          ))}

          {p.subtitles.length > 0 && (
            <Lane icon={<Captions size={14} />} label="Captions">
              {p.subtitles.map((s) => (
                <Block key={s.id} left={s.start * pps} width={(s.end - s.start) * pps} sel={isSel('subtitle', s.id)} color="bg-sky-500/40"
                  onDown={(e) => { onDown(e); setSel({ type: 'subtitle', id: s.id }); grab(e, { kind: 'move', type: 'subtitle', id: s.id, x0: e.clientX, start0: s.start }, isSel('subtitle', s.id)); }}>
                  {isSel('subtitle', s.id) && <>{handle('l', 'subtitle', s.id, s)}{handle('r', 'subtitle', s.id, s)}</>}
                  <span className="px-3 truncate">{s.text}</span>
                </Block>
              ))}
            </Lane>
          )}

          {/* playhead */}
          <div className="absolute top-0 bottom-0 w-0.5 bg-turq shadow-glow pointer-events-none z-40" style={{ left: time * pps }}>
            <div className="w-3 h-3 -ml-[5px] rounded-full bg-turq" />
          </div>
        </div>
      </div>
    </div>
  );
}

function Lane({ children, icon, label, tall }: { children: React.ReactNode; icon: React.ReactNode; label: string; tall?: boolean }) {
  return (
    <div className="relative border-b border-white/5" style={{ height: tall ? ROW + 12 : ROW - 8 }}>
      <div className="sticky left-0 z-20 inline-flex items-center gap-1 text-[9px] text-white/40 bg-ink-950/80 px-1 rounded-r h-4 mt-0.5">{icon}{label}</div>
      <div className="absolute inset-0" style={{ top: 2, bottom: 2 }}>{children}</div>
    </div>
  );
}
void HEAD;

function Block({ left, width, children, sel, color, thumb, tall, onDown, z = 1 }: { left: number; width: number; children: React.ReactNode; sel: boolean; color: string; thumb?: string; tall?: boolean; onDown: (e: RPE) => void; z?: number }) {
  return (
    <div data-selected={sel || undefined}
      onPointerDown={(e) => { e.stopPropagation(); (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); onDown(e); }}
      className={`absolute top-1 bottom-1 rounded-lg overflow-hidden flex items-center text-[10px] text-white cursor-grab touch-none ${color} ${sel ? 'ring-2 ring-white' : 'ring-1 ring-white/10'}`}
      style={{ left, width: Math.max(6, width), zIndex: z, backgroundImage: thumb ? `url(${thumb})` : undefined, backgroundSize: tall ? 'auto 100%' : undefined, backgroundRepeat: 'repeat-x' }}>
      {children}
    </div>
  );
}

const waveCache = new Map<string, number[]>();
function Waveform({ mediaId }: { mediaId: string }) {
  const [peaks, setPeaks] = useState<number[] | null>(waveCache.get(mediaId) ?? null);
  useEffect(() => {
    if (peaks) return;
    let alive = true;
    void import('../lib/audioMix').then(async ({ decodeMedia }) => {
      const b = await decodeMedia(mediaId);
      if (!b || !alive) return;
      const d = b.getChannelData(0), n = 200, step = Math.floor(d.length / n);
      const out: number[] = [];
      for (let i = 0; i < n; i++) { let m = 0; for (let j = 0; j < step; j += 16) m = Math.max(m, Math.abs(d[i * step + j])); out.push(m); }
      waveCache.set(mediaId, out);
      setPeaks(out);
    });
    return () => { alive = false; };
  }, [mediaId, peaks]);
  if (!peaks) return null;
  return (
    <svg className="absolute inset-0 w-full h-full opacity-60 pointer-events-none" preserveAspectRatio="none" viewBox={`0 0 ${peaks.length} 100`}>
      {peaks.map((v, i) => <rect key={i} x={i} width={0.7} y={50 - v * 48} height={v * 96} fill="#bfffea" />)}
    </svg>
  );
}
