// Frame compositor. The SAME code draws the live preview and every exported frame,
// so all filters, effects, transitions, text and stickers appear in the export exactly as previewed.
import type { Clip, ClipMask, EffectRef, Overlay, Subtitle, SubtitleStyle, VideoProject } from './types';
import { activeClips, clipDuration, interp, sourceTime } from './timeline';
import { buildFx, EFFECTS } from './presets';
import { getFx, isNeutral, neutralFx, type FxParams } from './glfx';
import { drawOverlayEffect, shakeOffset } from './effects2d';
import { fontStr } from './textFit';
import { loadImage, loadVideo, mediaURL, seekExact } from './media';

type FxPart = Partial<Omit<FxParams, 'key' | 'crop'>>;

interface Extra { dx?: number; dy?: number; scale?: number; sx?: number; sy?: number; rot?: number; alpha?: number; fx?: FxPart; clip?: (ctx: CanvasRenderingContext2D) => void }

interface Src { kind: 'video' | 'image'; el: HTMLVideoElement | HTMLImageElement; mediaId: string }

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => x * x * (3 - 2 * x);

/**
 * Source time for showing one exact frame. Browsers store frame times rounded to microseconds, so asking for exactly
 * 2/30 s can return the frame before it (one in three exported frames was a repeat). 1 ms inside the frame is safe.
 */
export function frameTime(c: Clip, local: number) { return Math.max(0, sourceTime(c, local) + (c.reverse ? -0.001 : 0.001)); }

export class Renderer {
  private sources = new Map<string, Src>(); // by clip id
  private images = new Map<string, HTMLImageElement>(); // overlay images by media id
  private loading = new Map<string, Promise<void>>();
  /** Export mode: never play element sound (the mixed soundtrack is used instead). */
  silent = false;
  /** Preview only: this paused text/sticker is drawn without its in/out animation, so it can be seen while it is edited. */
  editing?: string;
  /** Called once per file that cannot be opened. */
  onFail?: (name: string) => void;
  private failed = new Set<string>();
  constructor(public getProject: () => VideoProject) {}

  /** Create media elements for every clip (one per clip so a clip can transition into itself). */
  async ensure(p: VideoProject) {
    const jobs: Promise<void>[] = [];
    for (const c of p.clips) {
      const had = this.sources.get(c.id);
      if (had && had.mediaId !== c.mediaId) { // clip was replaced with other media
        if (had.kind === 'video') (had.el as HTMLVideoElement).pause();
        this.sources.delete(c.id); this.loading.delete(c.id);
      }
      if (this.sources.has(c.id)) continue;
      const meta = p.media.find((m) => m.id === c.mediaId);
      if (!meta) continue;
      if (!this.loading.has(c.id)) {
        this.loading.set(c.id, (async () => {
          const url = await mediaURL(meta.id);
          if (meta.kind === 'video') {
            const v = await loadVideo(url);
            v.muted = true;
            this.sources.set(c.id, { kind: 'video', el: v, mediaId: meta.id });
          } else {
            this.sources.set(c.id, { kind: 'image', el: await this.image(meta.id), mediaId: meta.id });
          }
        })().catch((e) => {
          console.warn('media load failed', e);
          this.loading.delete(c.id); // allow another try later
          if (!this.failed.has(meta.id)) { this.failed.add(meta.id); this.onFail?.(meta.name); }
        }));
      }
      jobs.push(this.loading.get(c.id)!);
    }
    for (const o of p.overlays) if (o.kind === 'image' && o.mediaId && !this.images.has(o.mediaId)) jobs.push(this.image(o.mediaId).then(() => {}).catch(() => {}));
    await Promise.all(jobs);
    // drop elements for deleted clips
    const ids = new Set(p.clips.map((c) => c.id));
    for (const [id, s] of this.sources) if (!ids.has(id)) { if (s.kind === 'video') { (s.el as HTMLVideoElement).pause(); } this.sources.delete(id); this.loading.delete(id); }
  }

  private async image(mediaId: string) {
    const c = this.images.get(mediaId);
    if (c) return c;
    const img = await loadImage(await mediaURL(mediaId));
    this.images.set(mediaId, img);
    return img;
  }

  /** The picture element of a clip (video or image), for the on-preview crop editor. */
  source(clipId: string): HTMLVideoElement | HTMLImageElement | null { return (this.sources.get(clipId)?.el as HTMLVideoElement | HTMLImageElement) ?? null; }

  video(clipId: string) { const s = this.sources.get(clipId); return s?.kind === 'video' ? (s.el as HTMLVideoElement) : null; }

  /** Names of files used by the project that could not be opened (an export without them would be black there). */
  missing(p: VideoProject): string[] {
    const name = (id: string) => p.media.find((m) => m.id === id)?.name ?? 'unknown file';
    return [...new Set([...p.clips.filter((c) => !this.sources.has(c.id)).map((c) => name(c.mediaId)), ...p.overlays.filter((o) => o.kind === 'image' && o.mediaId && !this.images.has(o.mediaId)).map((o) => name(o.mediaId!))])];
  }

  /** Export: seek every active video to its exact source time. */
  async prepare(p: VideoProject, t: number) {
    await Promise.all(activeClips(p, t).map(async (a) => {
      const v = this.video(a.clip.id);
      if (v) await seekExact(v, frameTime(a.clip, a.local));
    }));
  }

  /**
   * Preview clock. While a single main video clip is playing, the timeline follows that video's own time
   * instead of the wall clock. Phones (especially iPhone with HEVC/4K files) decode slower than real time at
   * first; following the video keeps the playhead, picture and sound together instead of seeking every frame
   * (which caused a racing playhead and choppy sound).
   */
  clock(p: VideoProject, t: number): { time: number; id: string } | null {
    const act = activeClips(p, t);
    const main = act.filter((a) => a.role !== 'overlay');
    if (main.length !== 1) return null;
    const a = main[0], c = a.clip;
    if (c.reverse || c.freeze !== undefined) return null;
    const v = this.video(c.id);
    if (!v || v.paused || v.seeking || v.readyState < 2) return null;
    const local = (v.currentTime - c.in) / c.speed;
    if (local < 0 || local > a.end - a.start + 0.5) return null;
    return { time: a.start + local, id: c.id };
  }

  /** Preview: keep playing videos in sync with the playhead (resync when drift is visible). */
  sync(p: VideoProject, t: number, playing: boolean, masterId?: string) {
    const act = activeClips(p, t);
    const activeIds = new Set(act.map((a) => a.clip.id));
    for (const [id, s] of this.sources) {
      if (s.kind !== 'video') continue;
      const v = s.el as HTMLVideoElement;
      if (!activeIds.has(id)) { if (!v.paused) v.pause(); continue; }
      const a = act.find((x) => x.clip.id === id)!;
      const c = a.clip;
      const target = playing ? sourceTime(c, a.local) : frameTime(c, a.local);
      const canPlay = playing && !c.reverse && c.freeze === undefined && c.speed >= 0.0625 && c.speed <= 16;
      const mute = this.silent || c.muted || c.volume === 0 || !playing;
      if (v.muted !== mute && !(v.dataset.forcedMute && !mute)) v.muted = mute;
      // during a transition the two clips cross-fade, exactly like the export mix
      const inc = act.find((x) => x.role === 'incoming');
      const cross = !inc || a.role === 'overlay' ? 1 : a === inc ? clamp01(inc.local / (inc.trans || 1)) : 1 - clamp01(inc.local / (inc.trans || 1));
      const vol = Math.min(1, c.volume * fadeGain(c, a.local, a.end - a.start) * cross);
      if (Math.abs(v.volume - vol) > 0.01) v.volume = vol;
      if (canPlay) {
        if (v.playbackRate !== c.speed) v.playbackRate = c.speed;
        // the clock video is never seeked while playing; others only when clearly out of step
        if (id !== masterId && !v.seeking && Math.abs(v.currentTime - target) > 0.4) v.currentTime = target;
        // iPhone blocks sound that was not started by a tap: fall back to silent playback instead of a frozen picture.
        if (v.paused) void v.play().catch(() => { v.muted = true; v.dataset.forcedMute = '1'; void v.play().catch(() => {}); });
      } else {
        if (!v.paused) v.pause();
        if (Math.abs(v.currentTime - target) > 0.004 && !v.seeking) v.currentTime = target;
      }
    }
  }

  /**
   * Call inside the Play tap. iPhone/iPad Safari only plays sound that is started by a tap, so the clips under
   * the playhead are started here and now, with sound. The other video clips get a play+pause in the same tap,
   * which lets them play with sound later (no audible blip: they are paused before any frame plays).
   * (The old version paused and re-muted clips after an async delay, which stopped the clip that had just
   * started: the picture froze, the playhead ran ahead on the wall clock and there was no sound.)
   */
  startPlayback(p: VideoProject, t: number) {
    const act = activeClips(p, t);
    for (const [id, s] of this.sources) {
      if (s.kind !== 'video') continue;
      const v = s.el as HTMLVideoElement;
      delete v.dataset.forcedMute;
      const a = act.find((x) => x.clip.id === id);
      const c = a?.clip;
      if (a && c && !c.reverse && c.freeze === undefined && c.speed >= 0.0625 && c.speed <= 16) {
        const target = sourceTime(c, a.local);
        if (Math.abs(v.currentTime - target) > 0.05) v.currentTime = target;
        if (v.playbackRate !== c.speed) v.playbackRate = c.speed;
        v.muted = this.silent || c.muted || c.volume === 0;
        void v.play().catch(() => { v.muted = true; v.dataset.forcedMute = '1'; void v.play().catch(() => {}); });
      } else if (v.paused) {
        v.muted = false;
        v.play().catch(() => {});
        v.pause();
        v.muted = true;
      }
    }
  }

  /** True while the clip under the playhead is a video that is not producing frames yet (loading, seeking, buffering). */
  stalled(p: VideoProject, t: number) {
    const main = activeClips(p, t).filter((a) => a.role !== 'overlay');
    if (main.length !== 1) return false;
    const c = main[0].clip;
    if (c.reverse || c.freeze !== undefined) return false;
    const meta = p.media.find((m) => m.id === c.mediaId);
    if (meta?.kind !== 'video') return false;
    const v = this.video(c.id);
    if (!v) return true; // still loading
    return v.paused || v.seeking || v.readyState < 3;
  }

  /** True while a video under the playhead has no picture ready for this moment (keep redrawing until it has). */
  waiting(p: VideoProject, t: number) {
    return activeClips(p, t).some((a) => { const v = this.video(a.clip.id); return !!v && (v.seeking || v.readyState < 2); });
  }

  pauseAll() { for (const s of this.sources.values()) if (s.kind === 'video') (s.el as HTMLVideoElement).pause(); }

  dispose() {
    this.pauseAll();
    for (const s of this.sources.values()) if (s.kind === 'video') { const v = s.el as HTMLVideoElement; v.removeAttribute('src'); v.load(); }
    this.sources.clear(); this.loading.clear(); this.images.clear();
  }

  // ------------------------------------------------------------------ drawing
  draw(ctx: CanvasRenderingContext2D, p: VideoProject, t: number) {
    const W = ctx.canvas.width, H = ctx.canvas.height;
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = p.background.startsWith('#') ? p.background : '#000';
    ctx.fillRect(0, 0, W, H);
    const act = activeClips(p, t);
    const main = act.filter((a) => a.role !== 'overlay');
    if (p.background === 'blur' && main[0]) this.drawLayer(ctx, main[0].clip, main[0].local, W, H, t, { fx: { blur: 100, bright: -10 } }, 'fill');
    if (main.length === 2) {
      const inc = main[1];
      const prog = clamp01(inc.local / (inc.trans || 1));
      const tr = inc.clip.transitionIn!;
      this.drawTransition(ctx, tr.type, prog, tr.intensity / 100,
        (e) => this.drawLayer(ctx, main[0].clip, main[0].local, W, H, t, e),
        (e) => this.drawLayer(ctx, inc.clip, inc.local, W, H, t, e), W, H, t);
    } else if (main.length === 1) {
      this.drawLayer(ctx, main[0].clip, main[0].local, W, H, t);
    }
    for (const a of act.filter((x) => x.role === 'overlay')) this.drawLayer(ctx, a.clip, a.local, W, H, t);
    for (const o of p.overlays) if (t >= o.start && t < o.start + o.duration) this.drawOverlay(ctx, o.id === this.editing ? { ...o, animIn: 'none', animOut: 'none' } : o, t - o.start, W, H);
    const sub = p.subtitles.find((s) => t >= s.start && t < s.end);
    if (sub) drawSubtitle(ctx, sub, p.subtitleStyle, t, W, H);
    ctx.restore();
  }

  private drawLayer(ctx: CanvasRenderingContext2D, c: Clip, local: number, W: number, H: number, t: number, e: Extra = {}, fitOverride?: 'fill') {
    const s = this.sources.get(c.id);
    if (!s) return;
    if (!fitOverride && (c.anim || c.mask)) e = withClipAnimAndMask(c, local, W, H, e);
    const el = s.el;
    const sw = s.kind === 'video' ? (el as HTMLVideoElement).videoWidth : (el as HTMLImageElement).naturalWidth;
    const sh = s.kind === 'video' ? (el as HTMLVideoElement).videoHeight : (el as HTMLImageElement).naturalHeight;
    if (!sw || !sh) return;
    if (s.kind === 'video' && (el as HTMLVideoElement).readyState < 2) return;
    const crop = c.crop ?? { x: 0, y: 0, w: 1, h: 1 };
    const cw = sw * crop.w, ch = sh * crop.h;
    const fit = fitOverride ?? c.fit;
    const base = fit === 'fill' ? Math.max(W / cw, H / ch) : Math.min(W / cw, H / ch);
    const tf = c.transform;
    const x = interp(c.keyframes, local, 'x', tf.x), y = interp(c.keyframes, local, 'y', tf.y);
    const sc = interp(c.keyframes, local, 'scale', tf.scale), rot = interp(c.keyframes, local, 'rotation', tf.rotation);
    const op = interp(c.keyframes, local, 'opacity', tf.opacity);
    const unit = Math.min(W, H) / 1080;
    const activeFx = activeEffects(c.effects, local);
    let shake = { x: 0, y: 0, r: 0 };
    const sk = activeFx.find((f) => f.id === 'shake');
    if (sk) shake = shakeOffset(t, sk.intensity / 100, unit);
    const dw = cw * base * sc * (e.scale ?? 1) * (e.sx ?? 1);
    const dh = ch * base * sc * (e.scale ?? 1) * (e.sy ?? 1);
    if (dw < 1 || dh < 1) return;

    const fxp = fitOverride ? { ...neutralFx(), crop: [crop.x, crop.y, crop.w, crop.h] as FxParams['crop'] } : buildFx(c.adjust, c.filter, c.filterStrength, activeFx, c.chroma, c.crop, t);
    if (e.fx) for (const [k, v] of Object.entries(e.fx)) (fxp as any)[k] = ((fxp as any)[k] ?? 0) + (v as number);
    const gl = getFx();
    let img: CanvasImageSource = el;
    let useCropRect = true;
    if (gl && !isNeutral(fxp)) {
      // process at the drawn size (capped) so quality matches output resolution
      const k = Math.min(1, gl.maxSize / Math.max(dw, dh), Math.max(W, H) * 1.5 / Math.max(dw, dh));
      img = gl.render(el, Math.max(1, dw * k), Math.max(1, dh * k), fxp, t);
      useCropRect = false;
    }
    ctx.save();
    ctx.globalAlpha = clamp01(op * (e.alpha ?? 1));
    ctx.globalCompositeOperation = c.blend;
    if (e.clip) e.clip(ctx);
    ctx.translate(x * W + (e.dx ?? 0) + shake.x, y * H + (e.dy ?? 0) + shake.y);
    ctx.rotate(((rot + (e.rot ?? 0) + shake.r) * Math.PI) / 180);
    ctx.scale(tf.flipH ? -1 : 1, tf.flipV ? -1 : 1);
    ctx.imageSmoothingQuality = 'high';
    if (useCropRect) ctx.drawImage(el, crop.x * sw, crop.y * sh, cw, ch, -dw / 2, -dh / 2, dw, dh);
    else ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
    // double exposure: blend a mirrored, enlarged copy of itself
    const de = activeFx.find((f) => f.id === 'doubleexp');
    if (de) {
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha *= 0.55 * (de.intensity / 100);
      ctx.scale(-1.25, 1.25);
      if (useCropRect) ctx.drawImage(el, crop.x * sw, crop.y * sh, cw, ch, -dw / 2, -dh / 2, dw, dh);
      else ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
    }
    ctx.restore();

    // 2D overlay effects (rain, snow, ...). Main clips: whole frame; overlay clips: their own box.
    if (!fitOverride) {
      for (const f of activeFx) {
        const def = EFFECTS.find((d) => d.id === f.id);
        if (!def?.overlay || def.overlay === 'doubleexp') continue;
        ctx.save();
        if (c.lane === 'overlay') { ctx.beginPath(); ctx.rect(x * W - dw / 2, y * H - dh / 2, dw, dh); ctx.clip(); }
        ctx.globalAlpha = clamp01(op * (e.alpha ?? 1));
        drawOverlayEffect(ctx, def.overlay, f.intensity / 100, t, W, H);
        ctx.restore();
      }
      // manual face / object blur regions (canvas-normalised, keyframable position)
      for (const r of c.blurRegions) {
        const rx = interpXY(r.keyframes, local, 'x', r.x), ry = interpXY(r.keyframes, local, 'y', r.y);
        blurRegion(ctx, rx * W, ry * H, r.w * W, r.h * H, r.amount, r.shape, r.pixelate);
      }
    }
  }

  private drawOverlay(ctx: CanvasRenderingContext2D, o: Overlay, local: number, W: number, H: number) {
    drawOverlayItem(ctx, o, local, W, H, o.mediaId ? this.images.get(o.mediaId) : undefined);
  }

  // ------------------------------------------------------------------ transitions (30)
  private drawTransition(ctx: CanvasRenderingContext2D, type: string, p: number, k: number, A: (e: Extra) => void, B: (e: Extra) => void, W: number, H: number, t: number) {
    const q = ease(p);
    const mid = p < 0.5;
    const tri = 1 - Math.abs(2 * p - 1); // 0 → 1 → 0
    const kk = 0.4 + k * 0.6;
    const flashRect = (color: string, a: number, op: GlobalCompositeOperation = 'source-over') => { ctx.save(); ctx.globalCompositeOperation = op; ctx.globalAlpha = clamp01(a); ctx.fillStyle = color; ctx.fillRect(0, 0, W, H); ctx.restore(); };
    switch (type) {
      case 'fade': if (mid) { A({ alpha: 1 - p * 2 }); } else { B({ alpha: p * 2 - 1 }); } break;
      case 'dissolve': A({}); B({ alpha: q }); break;
      case 'zoomin': A({ scale: 1 + q * kk, alpha: 1 - q }); B({ alpha: q, scale: 0.8 + 0.2 * q }); break;
      case 'zoomout': A({ scale: 1 - q * 0.4 * kk, alpha: 1 - q }); B({ scale: 1 + (1 - q) * 0.6 * kk, alpha: q }); break;
      case 'flash': A({}); B({ alpha: q }); flashRect('#fff', tri * kk); break;
      case 'shake': { const s = shakeOffset(t, tri * 2 * kk, Math.min(W, H) / 1080); A({ dx: s.x, dy: s.y, rot: s.r }); B({ alpha: q, dx: s.x, dy: s.y, rot: s.r }); break; }
      case 'slideleft': A({ dx: -q * W }); B({ dx: (1 - q) * W }); break;
      case 'slideright': A({ dx: q * W }); B({ dx: -(1 - q) * W }); break;
      case 'slideup': A({ dy: -q * H }); B({ dy: (1 - q) * H }); break;
      case 'slidedown': A({ dy: q * H }); B({ dy: -(1 - q) * H }); break;
      case 'swipe': A({}); B({ dx: (1 - q) * W, fx: { dir: tri * kk } }); break;
      case 'spin': if (mid) A({ rot: q * 180 * kk, scale: 1 - q * 0.8, alpha: 1 - q }); else { A({ alpha: 0 }); B({ rot: -(1 - q) * 180 * kk, scale: 0.2 + q * 0.8, alpha: q }); } break;
      case 'glitch': (mid ? A : B)({ fx: { glitch: tri * kk, rgb: tri * kk } }); if (tri > 0.6) flashRect('#ff2d95', 0.12 * tri, 'screen'); break;
      case 'blur': if (mid) A({ fx: { blur: tri * 100 * kk } }); else B({ fx: { blur: tri * 100 * kk } }); break;
      case 'lightleak': {
        A({}); B({ alpha: q });
        ctx.save(); ctx.globalCompositeOperation = 'screen';
        const g = ctx.createRadialGradient(W * q, H * 0.4, 0, W * q, H * 0.4, Math.max(W, H));
        g.addColorStop(0, `rgba(255,170,80,${0.9 * tri * kk})`); g.addColorStop(1, 'rgba(255,40,120,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore();
        break;
      }
      case 'filmburn': {
        A({}); B({ alpha: q });
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(W * 0.2, H * 0.8, 0, W * 0.2, H * 0.8, Math.max(W, H) * (0.3 + tri));
        g.addColorStop(0, `rgba(255,255,220,${tri * kk})`); g.addColorStop(0.4, `rgba(255,120,20,${0.8 * tri * kk})`); g.addColorStop(1, 'rgba(120,0,0,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore();
        break;
      }
      case 'cube': A({ sx: 1 - q, dx: -q * W / 2, alpha: 1 - q * 0.5 }); B({ sx: q, dx: (1 - q) * W / 2, alpha: 0.5 + q * 0.5 }); break;
      case 'flip': if (mid) A({ sx: Math.max(0.001, 1 - p * 2) }); else B({ sx: Math.max(0.001, p * 2 - 1) }); break;
      case 'wipe': A({}); B({ clip: (c) => { c.beginPath(); c.rect(0, 0, W * q, H); c.clip(); } }); break;
      case 'cinematic': {
        if (mid) A({}); else B({});
        const bar = (H / 2) * tri * (0.6 + 0.4 * kk);
        ctx.save(); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, bar); ctx.fillRect(0, H - bar, W, bar); ctx.restore();
        break;
      }
      case 'bounce': {
        A({});
        const b = p < 0.6 ? (p / 0.6) ** 2 : 1 - Math.abs(Math.sin((p - 0.6) * Math.PI * 5)) * (1 - p) * 0.35 * kk;
        B({ dy: -(1 - b) * H });
        break;
      }
      case 'circle': A({}); B({ clip: (c) => { c.beginPath(); c.arc(W / 2, H / 2, Math.hypot(W, H) / 2 * q, 0, Math.PI * 2); c.clip(); } }); break;
      case 'ripple': A({ fx: { fish: tri * kk } }); B({ alpha: q, fx: { fish: tri * kk } }); break;
      case 'pixelate': (mid ? A : B)({ fx: { pix: 0.002 + tri * 0.12 * kk } }); break;
      case 'stretch': if (mid) A({ sx: 1 + q * 2 * kk, alpha: 1 - q }); else B({ sx: 1 + (1 - q) * 2 * kk, alpha: q }); break;
      case 'motionblur': A({ dx: -q * W, fx: { dir: tri * 2 * kk } }); B({ dx: (1 - q) * W, fx: { dir: tri * 2 * kk } }); break;
      case 'lenszoom': if (mid) A({ scale: 1 + q * kk, fx: { fish: tri * kk } }); else B({ scale: 1 + (1 - q) * kk, fx: { fish: tri * kk } }); break;
      case 'colorflash': A({}); B({ alpha: q }); flashRect(p < 0.5 ? '#ff2d95' : '#9d3bff', tri * 0.8 * kk); break;
      case 'split': {
        A({});
        const n = 4;
        for (let i = 0; i < n; i++) {
          const dir = i % 2 ? 1 : -1;
          B({ dy: dir * (1 - q) * H, clip: (c) => { c.beginPath(); c.rect((W / n) * i, 0, W / n + 1, H); c.clip(); } });
        }
        break;
      }
      case 'crosszoom': if (mid) A({ scale: 1 + q * 1.5 * kk, fx: { blur: tri * 80 * kk } }); else B({ scale: 1 + (1 - q) * 1.5 * kk, fx: { blur: tri * 80 * kk } }); break;
      default: A({}); B({ alpha: q });
    }
  }
}

function activeEffects(list: EffectRef[], local: number) {
  return list.filter((f) => (f.from === undefined || local >= f.from) && (f.to === undefined || local <= f.to));
}

function interpXY(k: { t: number; x: number; y: number }[], t: number, prop: 'x' | 'y', base: number) {
  return interp(k.map((f) => ({ t: f.t, [prop]: f[prop] })), t, prop, base);
}

function fadeGain(c: Clip, local: number, dur: number) {
  let g = 1;
  if (c.fadeIn > 0) g *= clamp01(local / c.fadeIn);
  if (c.fadeOut > 0) g *= clamp01((dur - local) / c.fadeOut);
  return g;
}

/** Blur (or pixelate) a region of what is already on the canvas. */
export function blurRegion(ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number, h: number, amount: number, shape: 'rect' | 'ellipse', pixelate: boolean) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  const x0 = Math.max(0, Math.floor(cx - w / 2)), y0 = Math.max(0, Math.floor(cy - h / 2));
  const x1 = Math.min(W, Math.ceil(cx + w / 2)), y1 = Math.min(H, Math.ceil(cy + h / 2));
  const rw = x1 - x0, rh = y1 - y0;
  if (rw < 2 || rh < 2) return;
  let img: CanvasImageSource;
  const gl = getFx();
  if (gl && !pixelate) {
    const p = neutralFx();
    p.blur = amount;
    p.crop = [x0 / W, y0 / H, rw / W, rh / H];
    img = gl.render(ctx.canvas, rw, rh, p);
  } else {
    // pixelate fallback works everywhere: downscale then upscale without smoothing
    const n = Math.max(2, Math.round((rw * (101 - amount)) / 400));
    const t = document.createElement('canvas');
    t.width = n; t.height = Math.max(2, Math.round((n * rh) / rw));
    t.getContext('2d')!.drawImage(ctx.canvas, x0, y0, rw, rh, 0, 0, t.width, t.height);
    img = t;
  }
  ctx.save();
  ctx.beginPath();
  if (shape === 'ellipse') ctx.ellipse(cx, cy, w / 2, h / 2, 0, 0, Math.PI * 2); else ctx.rect(x0, y0, rw, rh);
  ctx.clip();
  ctx.imageSmoothingEnabled = !pixelate;
  ctx.drawImage(img, x0, y0, rw, rh);
  ctx.restore();
}

// ------------------------------------------------------------------ text, stickers, shapes, images
export function drawOverlayItem(ctx: CanvasRenderingContext2D, o: Overlay, local: number, W: number, H: number, image?: HTMLImageElement) {
  const u = Math.min(W, H) / 1080;
  let x = interp(o.keyframes, local, 'x', o.x) * W;
  let y = interp(o.keyframes, local, 'y', o.y) * H;
  let sc = interp(o.keyframes, local, 'scale', o.scale);
  const rot = interp(o.keyframes, local, 'rotation', o.rotation);
  let alpha = interp(o.keyframes, local, 'opacity', o.opacity);
  const inP = clamp01(local / 0.6), outP = clamp01((o.duration - local) / 0.6);
  let text = o.text;
  let glitch = 0, karaoke = -1;
  const applyAnim = (a: string, pr: number, dir: 1 | -1) => {
    const e = ease(pr);
    switch (a) {
      case 'fade': alpha *= e; break;
      case 'bounce': y -= (1 - e) * 200 * u * dir + Math.sin(pr * Math.PI * 3) * (1 - pr) * 30 * u; alpha *= Math.min(1, pr * 3); break;
      case 'pop': sc *= pr < 1 ? e * (1 + Math.sin(pr * Math.PI) * 0.25) : 1; break;
      case 'zoom': sc *= 0.2 + 0.8 * e; alpha *= e; break;
      case 'slide': x -= (1 - e) * W * 0.6 * dir; alpha *= e; break;
      case 'glitch': glitch = (1 - pr) > 0.02 ? 1 - pr : 0; alpha *= Math.min(1, pr * 2); break;
      case 'neon': alpha *= pr < 1 ? (Math.sin(local * 40) > 0 ? 1 : 0.3) : 1; break;
      case 'cinematic': alpha *= e; sc *= 1.1 - 0.1 * e; break;
      case 'typewriter': case 'letter': if (dir === 1) text = o.text.slice(0, Math.round(o.text.length * clamp01(local / Math.max(0.3, o.duration * 0.6)))); break;
      case 'word': if (dir === 1) { const w = o.text.split(/(\s+)/); const n = Math.ceil((w.length) * clamp01(local / Math.max(0.3, o.duration * 0.6))); text = w.slice(0, n).join(''); } break;
      case 'karaoke': if (dir === 1) karaoke = clamp01(local / o.duration); break;
    }
  };
  if (o.animIn && o.animIn !== 'none') applyAnim(o.animIn, ['typewriter', 'letter', 'word', 'karaoke'].includes(o.animIn) ? 1 : inP, 1);
  if (o.animOut && o.animOut !== 'none' && !['typewriter', 'letter', 'word', 'karaoke'].includes(o.animOut)) applyAnim(o.animOut, outP, -1);
  if (alpha <= 0.001 || sc <= 0.001) return;

  ctx.save();
  ctx.globalAlpha = clamp01(alpha);
  ctx.translate(x, y);
  ctx.rotate((rot * Math.PI) / 180);
  ctx.scale(sc, sc);

  if (o.kind === 'image' && image) {
    const s = ((o.w ?? 400) * u) / image.naturalWidth;
    ctx.drawImage(image, (-image.naturalWidth * s) / 2, (-image.naturalHeight * s) / 2, image.naturalWidth * s, image.naturalHeight * s);
  } else if (o.kind === 'shape') {
    drawShape(ctx, o, u);
  } else {
    if (o.widget === 'countdown') text = String(Math.max(0, Math.ceil(o.duration - local)));
    if (o.widget === 'clock') { const s = Math.floor(local); text = `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }
    if (glitch > 0) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha *= 0.7;
      drawText(ctx, o, text, u, -10 * u * glitch, 0, '#ff2a6d');
      drawText(ctx, o, text, u, 10 * u * glitch, 0, '#ff2d95');
      ctx.restore();
    }
    drawText(ctx, o, text, u, 0, 0, undefined, karaoke);
  }
  ctx.restore();
}


function drawText(ctx: CanvasRenderingContext2D, o: Overlay, text: string, u: number, ox: number, oy: number, forceColor?: string, karaoke = -1) {
  ctx.font = fontStr(o, u);
  ctx.textAlign = o.align;
  ctx.textBaseline = 'middle';
  if ('letterSpacing' in ctx) (ctx as any).letterSpacing = `${o.letterSpacing * u}px`;
  const lines = text.split('\n');
  const lh = o.size * u * o.lineHeight;
  const widths = lines.map((l) => ctx.measureText(l).width);
  const maxW = Math.max(1, ...widths);
  const totalH = lh * lines.length;
  const ax = o.align === 'left' ? -maxW / 2 : o.align === 'right' ? maxW / 2 : 0;
  if (o.bg && !forceColor) {
    const pad = o.size * u * 0.35;
    ctx.save(); ctx.fillStyle = o.bg;
    roundRect(ctx, -maxW / 2 - pad + ox, -totalH / 2 - pad * 0.6 + oy, maxW + pad * 2, totalH + pad * 1.2, pad * 0.8);
    ctx.fill(); ctx.restore();
  }
  if (o.curve && !forceColor && lines.length === 1) { drawCurved(ctx, o, lines[0], u); return; }
  let fill: string | CanvasGradient = forceColor ?? o.color;
  if (!forceColor && o.color2) {
    const g = ctx.createLinearGradient(-maxW / 2, 0, maxW / 2, 0);
    g.addColorStop(0, o.color); g.addColorStop(1, o.color2); fill = g;
  }
  lines.forEach((line, i) => {
    const ly = -totalH / 2 + lh * (i + 0.5) + oy;
    const lx = ax + ox;
    if (!forceColor && o.glow > 0) { ctx.save(); ctx.shadowColor = o.color; ctx.shadowBlur = o.glow * u; ctx.fillStyle = fill; ctx.fillText(line, lx, ly); ctx.fillText(line, lx, ly); ctx.restore(); }
    if (!forceColor && o.shadow > 0) { ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = o.shadow * u; ctx.shadowOffsetY = o.shadow * u * 0.3; }
    if (!forceColor && o.stroke > 0) { ctx.lineJoin = 'round'; ctx.lineWidth = o.stroke * u; ctx.strokeStyle = o.strokeColor; ctx.strokeText(line, lx, ly); }
    ctx.fillStyle = fill;
    ctx.fillText(line, lx, ly);
    ctx.shadowColor = 'transparent';
    if (karaoke >= 0) {
      ctx.save();
      const left = o.align === 'center' ? lx - widths[i] / 2 : o.align === 'right' ? lx - widths[i] : lx;
      ctx.beginPath(); ctx.rect(left, ly - lh / 2, widths[i] * karaoke, lh); ctx.clip();
      ctx.fillStyle = o.color2 ?? '#ff2d95';
      ctx.fillText(line, lx, ly);
      ctx.restore();
    }
  });
}

function drawCurved(ctx: CanvasRenderingContext2D, o: Overlay, line: string, u: number) {
  const total = ctx.measureText(line).width;
  const bend = o.curve / 100; // -1..1
  const radius = (total / Math.PI) / Math.max(0.05, Math.abs(bend));
  const sweep = total / radius;
  ctx.textAlign = 'center';
  let a = -sweep / 2;
  for (const ch of line) {
    const w = ctx.measureText(ch).width;
    const ang = a + w / radius / 2;
    ctx.save();
    if (bend > 0) { ctx.translate(Math.sin(ang) * radius, radius - Math.cos(ang) * radius); ctx.rotate(ang); }
    else { ctx.translate(Math.sin(ang) * radius, -(radius - Math.cos(ang) * radius)); ctx.rotate(-ang); }
    if (o.stroke > 0) { ctx.lineWidth = o.stroke * u; ctx.strokeStyle = o.strokeColor; ctx.strokeText(ch, 0, 0); }
    ctx.fillStyle = o.color; ctx.fillText(ch, 0, 0);
    ctx.restore();
    a += w / radius;
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function drawShape(ctx: CanvasRenderingContext2D, o: Overlay, u: number) {
  const w = (o.w ?? 300) * u, h = (o.h ?? 200) * u;
  ctx.lineWidth = Math.max(1, o.stroke * u);
  ctx.strokeStyle = o.strokeColor;
  ctx.fillStyle = o.fill ?? 'transparent';
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.beginPath();
  switch (o.shape) {
    case 'rect': roundRect(ctx, -w / 2, -h / 2, w, h, Math.min(w, h) * 0.08); break;
    case 'circle': ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2); break;
    case 'line': ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0); break;
    case 'arrow': {
      const hw = h * 0.5;
      ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2 - hw * 0.2, 0);
      ctx.moveTo(w / 2 - hw, -hw * 0.7); ctx.lineTo(w / 2, 0); ctx.lineTo(w / 2 - hw, hw * 0.7);
      break;
    }
    case 'bubble': {
      roundRect(ctx, -w / 2, -h / 2, w, h * 0.8, h * 0.2);
      ctx.moveTo(-w * 0.15, h * 0.3); ctx.lineTo(-w * 0.3, h / 2); ctx.lineTo(-w * 0.02, h * 0.3);
      break;
    }
    case 'star': for (let i = 0; i < 10; i++) { const r = i % 2 ? Math.min(w, h) * 0.22 : Math.min(w, h) / 2; const a = (i * Math.PI) / 5 - Math.PI / 2; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); break;
    case 'heart': {
      const s = Math.min(w, h) / 2;
      ctx.moveTo(0, s * 0.9);
      ctx.bezierCurveTo(-s * 1.6, -s * 0.2, -s * 0.6, -s * 1.3, 0, -s * 0.45);
      ctx.bezierCurveTo(s * 0.6, -s * 1.3, s * 1.6, -s * 0.2, 0, s * 0.9);
      break;
    }
  }
  if (o.fill && o.shape !== 'line' && o.shape !== 'arrow') ctx.fill();
  if (o.stroke > 0) ctx.stroke();
  if (o.shape === 'bubble' && o.text) {
    ctx.fillStyle = o.color; ctx.font = fontStr(o, u); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(o.text, 0, -h * 0.1);
  }
}

// ------------------------------------------------------------------ subtitles
export function drawSubtitle(ctx: CanvasRenderingContext2D, s: Subtitle, st: SubtitleStyle, t: number, W: number, H: number) {
  const u = Math.min(W, H) / 1080;
  const size = st.size * u;
  ctx.save();
  ctx.font = `700 ${Math.round(size)}px "${st.font}", Inter, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // wrap to 88% width
  const words = s.text.split(/\s+/);
  const lines: string[][] = [[]];
  for (const w of words) {
    const cur = lines[lines.length - 1];
    if (cur.length && ctx.measureText([...cur, w].join(' ')).width > W * 0.88) lines.push([w]); else cur.push(w);
  }
  const lh = size * 1.25;
  const prog = clamp01((t - s.start) / Math.max(0.1, s.end - s.start));
  const spoken = Math.floor(prog * words.length + 0.0001);
  let wi = 0;
  lines.forEach((line, li) => {
    const y = st.y * H - ((lines.length - 1) * lh) / 2 + li * lh;
    const text = line.join(' ');
    const width = ctx.measureText(text).width;
    if (st.style === 'box' || st.bg) {
      ctx.fillStyle = st.bg ?? 'rgba(0,0,0,.6)';
      roundRect(ctx, W / 2 - width / 2 - size * 0.3, y - lh / 2, width + size * 0.6, lh, size * 0.2);
      ctx.fill();
    }
    let x = W / 2 - width / 2;
    ctx.textAlign = 'left';
    for (const w of line) {
      const ww = ctx.measureText(w + ' ').width;
      const isNow = wi === spoken, done = wi < spoken;
      let color = st.color;
      if (st.style === 'karaoke' && done) color = st.highlight;
      if (st.style === 'word' && isNow) color = st.highlight;
      const show = st.style !== 'word' || wi <= spoken;
      if (show) {
        if (st.stroke > 0) { ctx.lineWidth = st.stroke * u; ctx.strokeStyle = st.strokeColor; ctx.lineJoin = 'round'; ctx.strokeText(w, x, y); }
        ctx.fillStyle = color; ctx.fillText(w, x, y);
      }
      x += ww; wi++;
    }
  });
  ctx.restore();
}

// ---------------------------------------------------------------- clip in/out animation and shape mask
const easeAnim = (k: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, k)), 3);
function animPart(id: string, k: number, dir: 1 | -1, local: number, W: number, H: number): Extra {
  const u = 1 - k; // 1 = fully "away", 0 = normal
  switch (id) {
    case 'fade': return { alpha: k };
    case 'zoomin': return { scale: 0.6 + 0.4 * k, alpha: k };
    case 'zoomout': return { scale: 1.4 - 0.4 * k, alpha: k };
    case 'slideleft': return { dx: dir * u * W };
    case 'slideright': return { dx: -dir * u * W };
    case 'slideup': return { dy: dir * u * H };
    case 'slidedown': return { dy: -dir * u * H };
    case 'spin': return { rot: -dir * u * 360, scale: Math.max(0.01, k), alpha: Math.min(1, k * 2) };
    case 'pop': return { scale: k < 0.7 ? Math.max(0.01, (k / 0.7) * 1.1) : 1.1 - ((k - 0.7) / 0.3) * 0.1, alpha: Math.min(1, k * 2) };
    case 'blur': return { fx: { blur: u * 100 }, alpha: Math.min(1, k * 1.5) };
    case 'swing': return { rot: u * 30 * Math.sin(k * Math.PI * 3), alpha: Math.min(1, k * 2) };
    case 'shake': return { dx: u * Math.sin(local * 70) * Math.min(W, H) * 0.04, dy: u * Math.cos(local * 53) * Math.min(W, H) * 0.03 };
    default: return {};
  }
}
function merge(a: Extra, b: Extra): Extra {
  const fx: FxPart = { ...(a.fx ?? {}) };
  for (const [k, v] of Object.entries(b.fx ?? {})) (fx as Record<string, number>)[k] = ((fx as Record<string, number>)[k] ?? 0) + (v as number);
  return {
    ...a,
    dx: (a.dx ?? 0) + (b.dx ?? 0), dy: (a.dy ?? 0) + (b.dy ?? 0), rot: (a.rot ?? 0) + (b.rot ?? 0),
    scale: (a.scale ?? 1) * (b.scale ?? 1), alpha: (a.alpha ?? 1) * (b.alpha ?? 1), fx: Object.keys(fx).length ? fx : a.fx,
  };
}
/** Exported for tests: the extra transform a clip's in/out animation adds at a given local time. */
export function clipAnimExtra(c: Clip, local: number, W: number, H: number): Extra {
  const len = clipDuration(c);
  let e: Extra = {};
  const a = c.anim;
  if (a?.in && a.in.id !== 'none' && a.in.dur > 0 && local < a.in.dur) e = merge(e, animPart(a.in.id, easeAnim(local / a.in.dur), 1, local, W, H));
  if (a?.out && a.out.id !== 'none' && a.out.dur > 0 && local > len - a.out.dur) e = merge(e, animPart(a.out.id, easeAnim((len - local) / a.out.dur), -1, local, W, H));
  return e;
}
export function maskPath(m: ClipMask, W: number, H: number): Path2D {
  const p = new Path2D();
  const w = Math.max(2, m.size * W), h = Math.max(2, (m.size * W) / Math.max(0.05, m.aspect));
  const cx = m.x * W, cy = m.y * H, r = (m.rotation * Math.PI) / 180;
  const pt = (x: number, y: number): [number, number] => [cx + x * Math.cos(r) - y * Math.sin(r), cy + x * Math.sin(r) + y * Math.cos(r)];
  const poly = (pts: [number, number][]) => { pts.forEach(([x, y], i) => { const [X, Y] = pt(x, y); if (i) p.lineTo(X, Y); else p.moveTo(X, Y); }); p.closePath(); };
  if (m.shape === 'circle') p.ellipse(cx, cy, w / 2, h / 2, r, 0, Math.PI * 2);
  else if (m.shape === 'rect') poly([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]);
  else if (m.shape === 'line') { const L = (W + H) * 2; poly([[-L, -L], [L, -L], [L, 0], [-L, 0]]); } // keeps one side of a line
  else if (m.shape === 'star') {
    const pts: [number, number][] = [];
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? 0.4 : 1; pts.push([Math.cos(a) * (w / 2) * rr, Math.sin(a) * (h / 2) * rr]); }
    poly(pts);
  } else { // heart
    const pts: [number, number][] = [];
    for (let i = 0; i < 64; i++) {
      const tt = (i / 64) * Math.PI * 2;
      const x = 16 * Math.pow(Math.sin(tt), 3), y = -(13 * Math.cos(tt) - 5 * Math.cos(2 * tt) - 2 * Math.cos(3 * tt) - Math.cos(4 * tt));
      pts.push([(x / 34) * w, (y / 34) * h + h * 0.05]);
    }
    poly(pts);
  }
  if (m.invert) p.rect(0, 0, W, H);
  return p;
}
function withClipAnimAndMask(c: Clip, local: number, W: number, H: number, e: Extra): Extra {
  let out = c.anim ? merge(e, clipAnimExtra(c, local, W, H)) : e;
  if (c.mask) {
    const prev = out.clip, m = c.mask;
    out = { ...out, clip: (ctx) => { prev?.(ctx); ctx.clip(maskPath(m, W, H), m.invert ? 'evenodd' : 'nonzero'); } };
  }
  return out;
}
