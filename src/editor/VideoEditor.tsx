// The video editor screen: preview, transport, timeline, toolbars and tool panels.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, Undo2, Redo2, Upload, Play, Pause, SkipBack, SkipForward, Maximize, Minimize, Scissors, Trash2, Copy, Gauge, Volume2, Palette,
  SlidersHorizontal, Wand2, Crop, Move, RotateCcw, Snowflake, Camera, Layers, Type, Smile, Music, Mic, Captions, LayoutGrid, Image as ImageIcon,
  Diamond, EyeOff, Pipette, Plus, VolumeX, FileAudio, ZoomIn, ZoomOut, Download, Sparkles, CircleDashed, Replace,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { Clip, Overlay, VideoProject, CropRect, MediaMeta } from '../lib/types';
import { getProject, putExport, uid } from '../lib/db';
import { useVideo, useNav, toast } from '../store/app';
import CropOverlay, { cropForRatio } from './CropOverlay';

const FREE_RATIO = { id: 'free', w: 0, h: 0 };
/** New clips get the crop shape last chosen in this project (e.g. 9:16), so the setting carries over. */
function withSavedCrop<C extends { crop?: CropRect; cropRatio?: VideoProject['cropRatio'] }>(q: VideoProject, c: C, m: MediaMeta): C {
  const r = q.cropRatio;
  if (!r || !(r.w > 0) || !m.width || !m.height || m.kind === 'audio') return c;
  return { ...c, crop: cropForRatio(m.width, m.height, r.w, r.h), cropRatio: { ...r } };
}
import { sizeFor } from '../lib/presets';
import { Renderer, frameTime } from '../lib/render';
import { activeClips, clipDuration, layoutMain, newAudio, newClip, projectDuration, splitAudioAt, splitClipAt, splitOverlayAt, freezeAt, voiceIntervals, duckFactor, audioDuration } from '../lib/timeline';
import { importFile, pickFiles, fmtTime, mediaURL, download, loadVideo, seek as seekVideo } from '../lib/media';
import { importMany } from '../pages/Home';
import Timeline, { type Sel } from './Timeline';
import ExportDialog from './ExportDialog';
import {
  AdjustPanel, AdjustCopyPaste, FilterPanel, EffectsPanel, TransitionPanel, SpeedPanel, TransformPanel, KeyframePanel, ChromaPanel, CropPanel,
  BlurRegionPanel, TextPanel, StickerPicker, AudioPanel, CanvasPanel, newText, clipLocal, activateLut, ClipAnimPanel, MaskPanel,
} from './panels';
import { CaptionsPanel } from './CaptionsPanel';
import { Btn, Slider } from '../components/ui';
import { neutralAdjust } from '../lib/types';
import { importFont, loadCustomFonts } from '../lib/fonts';
import { useT } from '../i18n';
import { LookSource } from './LookGrid';

type Tool = string | null;

export default function VideoEditor({ id }: { id: string }) {
  const t = useT();
  const { project: p, load, update, undo, redo, past, future, close } = useVideo();
  const go = useNav((s) => s.go);
  const navBack = useNav((s) => s.back);
  const [time, setTime] = useState(0);
  const [cropMatch, setCropMatch] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [sel, setSel] = useState<Sel>(null);
  const [tool, setTool] = useState<Tool>(null);
  const [pps, setPps] = useState(60);
  const [exporting, setExporting] = useState(false);
  const [fonts, setFonts] = useState<string[]>([]);
  const [recording, setRecording] = useState<MediaRecorder | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const renderer = useRef<Renderer | null>(null);
  const cropSource = useCallback(() => (sel?.type === 'clip' ? renderer.current?.source(sel.id) ?? null : null), [sel]);
  const timeRef = useRef(0);
  const playRef = useRef<{ t0: number; at: number } | null>(null);
  const previewStop = useRef<{ at: number; rest: number } | null>(null); // short auto-play after picking a look
  const dirtyFrames = useRef(30);
  const editingRef = useRef<string | undefined>(undefined);
  const recRef = useRef<MediaRecorder | null>(null);
  const [full, setFull] = useState(false);
  const audioEls = useRef(new Map<string, HTMLAudioElement>());
  const dragRef = useRef<{ x0: number; y0: number; ox: number; oy: number } | null>(null);

  // ---------- load project
  useEffect(() => {
    let alive = true;
    void getProject(id).then((proj) => {
      if (!alive) return;
      if (!proj || proj.kind !== 'video') { toast('Project not found', 'error'); go({ name: 'home' }, { replace: true }); return; }
      load(proj);
    });
    void loadCustomFonts().then(setFonts);
    const els = audioEls.current;
    return () => { alive = false; const rec = recRef.current; if (rec) { rec.onstop = null; rec.stream.getTracks().forEach((x) => x.stop()); recRef.current = null; } renderer.current?.dispose(); renderer.current = null; els.forEach((a) => a.pause()); close(); };
  }, [id, load, close, go]);

  const pRef = useRef(p);
  pRef.current = p;
  useEffect(() => {
    if (!p) return;
    if (!renderer.current) {
      renderer.current = new Renderer(() => pRef.current!);
      renderer.current.onFail = (name) => toast(`"${name}" could not be opened. Use Replace to choose the file again, or delete the clip.`, 'error');
    }
    // the timeline got shorter (delete, trim, speed): do not leave the playhead after the end
    const end = projectDuration(p);
    if (!playRef.current && timeRef.current > end) { timeRef.current = end; setTime(end); }
    void renderer.current.ensure(p).then(() => { dirtyFrames.current = 30; });
    // create music/voice elements now, so the Play tap can start them (iPhone needs that)
    void (async () => {
      for (const a of p.audio) {
        if (audioEls.current.has(a.id)) continue;
        try { const url = await mediaURL(a.mediaId); if (audioEls.current.has(a.id)) continue; const el = new Audio(url); el.preload = 'auto'; audioEls.current.set(a.id, el); } catch { /* missing file: reported elsewhere */ }
      }
    })();
    const lut = p.clips.find((c) => c.filter?.startsWith('lut:'))?.filter;
    if (lut) void activateLut(lut);
    dirtyFrames.current = 30;
  }, [p]);

  const duration = p ? projectDuration(p) : 0;

  // ---------- preview size: proxy resolution for smooth editing, full resolution only on export
  const previewSize = useMemo(() => {
    if (!p) return { w: 2, h: 2 };
    const k = Math.min(1, 720 / Math.min(p.width, p.height));
    return { w: Math.round(p.width * k), h: Math.round(p.height * k) };
  }, [p]);

  // ---------- audio track preview
  const syncAudio = useCallback((proj: VideoProject, tt: number, play: boolean) => {
    const voices = play ? voiceIntervals(proj) : [];
    for (const a of proj.audio) {
      const el = audioEls.current.get(a.id);
      if (!el) continue; // still loading, or the file is missing
      const local = tt - a.start, d = audioDuration(a);
      const active = local >= 0 && local < d;
      if (!active || !play) { if (!el.paused) el.pause(); continue; }
      const target = a.in + local * a.speed;
      let g = a.volume;
      if (a.fadeIn > 0) g *= Math.min(1, local / a.fadeIn);
      if (a.fadeOut > 0) g *= Math.min(1, (d - local) / a.fadeOut);
      if (a.ducking) g *= duckFactor(voices, tt); // same as the export mix
      const vol = Math.max(0, Math.min(1, g));
      if (Math.abs(el.volume - vol) > 0.01) el.volume = vol;
      if (el.playbackRate !== a.speed) el.playbackRate = a.speed;
      if (!el.seeking && Math.abs(el.currentTime - target) > 0.4) el.currentTime = target;
      if (el.paused) void el.play().catch(() => {});
    }
    for (const [aid, el] of audioEls.current) if (!proj.audio.find((a) => a.id === aid)) { el.pause(); audioEls.current.delete(aid); }
  }, []);

  // ---------- render loop
  useEffect(() => {
    let raf = 0;
    let lastUi = 0;
    let stallSince = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const proj = pRef.current, r = renderer.current, cv = canvas.current;
      if (!proj || !r || !cv) return;
      let masterId: string | undefined;
      if (playRef.current) {
        let tt = playRef.current.t0 + (now - playRef.current.at) / 1000;
        // follow the playing video's own clock when there is one (smooth on phones); re-anchor the wall clock to it
        const ck = r.clock(proj, timeRef.current);
        if (ck && Math.abs(ck.time - tt) < 2) { tt = ck.time; masterId = ck.id; playRef.current = { t0: tt, at: now }; stallSince = 0; }
        else if (r.stalled(proj, timeRef.current)) {
          // the video is still loading/buffering: hold the playhead instead of running ahead of the picture and sound
          if (!stallSince) stallSince = now;
          if (now - stallSince < 2500) { tt = timeRef.current; playRef.current = { t0: tt, at: now }; }
        } else stallSince = 0;
        const d = projectDuration(proj);
        const stop = previewStop.current;
        if (stop && tt >= stop.at) { previewStop.current = null; timeRef.current = Math.min(stop.rest, d); playRef.current = null; setPlaying(false); setTime(timeRef.current); r.pauseAll(); void syncAudio(proj, timeRef.current, false); dirtyFrames.current = 30; }
        else if (tt >= d) { previewStop.current = null; timeRef.current = d; playRef.current = null; setPlaying(false); r.pauseAll(); void syncAudio(proj, d, false); }
        else timeRef.current = tt;
        if (now - lastUi > 60) { setTime(timeRef.current); lastUi = now; }
        dirtyFrames.current = 2;
      }
      // at the very end nothing is playing any more: keep showing the last picture instead of black
      const shown = playRef.current ? timeRef.current : Math.min(timeRef.current, Math.max(0, projectDuration(proj) - 0.02));
      r.sync(proj, shown, !!playRef.current, masterId);
      if (playRef.current) void syncAudio(proj, timeRef.current, true);
      // slow phones can need seconds to decode a frame: keep drawing until it is there, never leave a black picture
      if (dirtyFrames.current < 3 && r.waiting(proj, shown)) dirtyFrames.current = 3;
      if (dirtyFrames.current > 0) {
        dirtyFrames.current--;
        r.editing = playRef.current ? undefined : editingRef.current;
        r.draw(cv.getContext('2d')!, proj, shown);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [syncAudio]);

  const seekTo = useCallback((tt: number) => {
    const d = pRef.current ? projectDuration(pRef.current) : 0;
    timeRef.current = Math.max(0, Math.min(tt, d));
    if (playRef.current) playRef.current = { t0: timeRef.current, at: performance.now() };
    setTime(timeRef.current);
    dirtyFrames.current = 30;
  }, []);

  const togglePlay = useCallback(() => {
    previewStop.current = null;
    if (playRef.current) {
      playRef.current = null; setPlaying(false); renderer.current?.pauseAll();
      if (pRef.current) void syncAudio(pRef.current, timeRef.current, false);
      dirtyFrames.current = 30;
    } else {
      const d = pRef.current ? projectDuration(pRef.current) : 0;
      if (timeRef.current >= d - 0.05) timeRef.current = 0;
      // iPhone/iPad: start (or unlock) every sound while we are still inside the user's tap
      if (pRef.current) {
        renderer.current?.startPlayback(pRef.current, timeRef.current);
        for (const a of pRef.current.audio) {
          const el = audioEls.current.get(a.id);
          if (!el) continue;
          const local = timeRef.current - a.start;
          if (local >= 0 && local < audioDuration(a)) {
            el.currentTime = a.in + local * a.speed;
            el.playbackRate = a.speed;
            void el.play().catch(() => {});
          } else if (el.paused) { el.play().catch(() => {}); el.pause(); }
        }
      }
      playRef.current = { t0: timeRef.current, at: performance.now() }; setPlaying(true);
    }
  }, [syncAudio]);

  /** Play just one part (a new animation or transition), then stop on a frame where the result is visible. */
  const playRange = (from: number, to: number, rest: number) => {
    if (playRef.current) togglePlay();
    seekTo(from);
    togglePlay();
    previewStop.current = { at: to, rest };
  };

  // Escape or the phone's Back gesture leaves real full screen: close our full-page preview too
  useEffect(() => {
    const f = () => { if (!document.fullscreenElement) setFull(false); };
    document.addEventListener('fullscreenchange', f);
    return () => document.removeEventListener('fullscreenchange', f);
  }, []);

  const step = (frames: number) => { if (p) seekTo(timeRef.current + frames / p.fps); };

  // ---------- keyboard shortcuts
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input,textarea,select')) return;
      if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
      else if (e.key === 'ArrowRight') step(e.shiftKey ? 10 : 1);
      else if (e.key === 'ArrowLeft') step(e.shiftKey ? -10 : -1);
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
      else if (e.key === 'Delete' || e.key === 'Backspace') deleteSel();
      else if (e.key.toLowerCase() === 's' && !e.ctrlKey) splitAtPlayhead();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const lookClipId = sel?.type === 'transition' ? sel.id : sel?.type === 'clip' ? sel.id : undefined;
  const lookSource = useCallback(() => (lookClipId ? renderer.current?.source(lookClipId) ?? null : null), [lookClipId]);

  if (!p) return <div className="h-full flex items-center justify-center text-white/60">Loading project…</div>;

  editingRef.current = sel?.type === 'overlay' ? sel.id : undefined;
  const selClip = sel?.type === 'clip' ? p.clips.find((c) => c.id === sel.id) : undefined;
  const selOverlay = sel?.type === 'overlay' ? p.overlays.find((o) => o.id === sel.id) : undefined;
  const selAudio = sel?.type === 'audio' ? p.audio.find((a) => a.id === sel.id) : undefined;
  const local = selClip ? clipLocal(p, selClip, time) : selOverlay ? Math.max(0, time - selOverlay.start) : 0;
  const updClip = (fn: (c: Clip) => void, m?: string) => selClip && update((q) => { fn(q.clips.find((c) => c.id === selClip.id)!); return q; }, m);
  const updOverlay = (patch: Partial<Overlay>, m?: string) => selOverlay && update((q) => { Object.assign(q.overlays.find((o) => o.id === selOverlay.id)!, patch); return q; }, m);

  // ---------- actions
  async function addMedia(lane: 'main' | 'overlay') {
    const files = await pickFiles('video/*,image/*');
    if (!files.length) return;
    const media = (await importMany(files)).filter((m) => m.kind !== 'audio');
    if (!media.length) return;
    update((q) => {
      q.media.push(...media);
      if (lane === 'main') {
        const mains = q.clips.filter((c) => c.lane === 'main');
        const others = q.clips.filter((c) => c.lane !== 'main');
        // insert after the clip under the playhead
        const at = layoutMain(q.clips).findIndex((m) => timeRef.current >= m.start && timeRef.current < m.end);
        mains.splice(at < 0 ? mains.length : at + 1, 0, ...media.map((m) => withSavedCrop(q, newClip(m), m)));
        q.clips = [...mains, ...others];
      } else {
        const layer = Math.max(-1, ...q.clips.filter((c) => c.lane === 'overlay').map((c) => c.layer)) + 1;
        for (const m of media) q.clips.push({ ...withSavedCrop(q, newClip(m, 'overlay'), m), start: timeRef.current, layer });
      }
      if (!q.thumb) q.thumb = media[0].thumb;
      return q;
    });
  }

  /** Swap the media of the selected clip, keeping its place, length and edits. */
  async function replaceClip() {
    if (!selClip) return;
    const files = await pickFiles('video/*,image/*');
    if (!files.length) return;
    const [m] = (await importMany(files.slice(0, 1))).filter((x) => x.kind !== 'audio');
    if (!m) return;
    const id = selClip.id;
    update((q) => {
      if (!q.media.some((x) => x.id === m.id)) q.media.push(m);
      const i = q.clips.findIndex((c) => c.id === id);
      if (i < 0) return q;
      const c = q.clips[i];
      const len = (c.out - c.in) || 3;
      const next: Clip = { ...c, mediaId: m.id, in: 0, out: m.kind === 'image' ? len : Math.min(m.duration, len), freeze: undefined, crop: undefined, cropRatio: undefined };
      q.clips[i] = withSavedCrop(q, next, m);
      return q;
    });
    toast('Clip replaced', 'ok');
  }

  /** Play the start or end of the selected clip, so the user sees the animation they picked. */
  function previewAnim(at: 'in' | 'out', dur: number) {
    if (!selClip || !p) return;
    const start = selClip.lane === 'main' ? layoutMain(p.clips).find((m) => m.clip.id === selClip.id)?.start ?? 0 : selClip.start;
    const end = start + clipDuration(selClip);
    if (at === 'in') playRange(start, Math.min(end, start + dur + 0.4), Math.min(end - 0.05, start + dur + 0.05));
    else playRange(Math.max(start, end - dur - 0.5), end - 0.02, Math.max(start, end - dur - 0.05));
  }

  /** Play the start or end of the selected text/sticker with the animation just picked. */
  function previewOverlayAnim(at: 'in' | 'out') {
    if (!selOverlay) return;
    const s = selOverlay.start, e = s + selOverlay.duration;
    if (at === 'in') playRange(s, Math.min(e - 0.02, s + 1.6), Math.min(e - 0.05, s + 1.6));
    else playRange(Math.max(s, e - 1.4), e - 0.02, Math.max(s, e - 0.8));
  }

  /** A tapped clip shows itself: jump into it when the playhead is somewhere else, so every edit is visible. */
  function showClip(clipId: string) {
    if (playRef.current || !p) return;
    const m = layoutMain(p.clips).find((x) => x.clip.id === clipId), c = p.clips.find((x) => x.id === clipId);
    if (!c) return;
    const from = m ? m.start + m.trans : c.start, to = m ? m.end : c.start + clipDuration(c);
    if (timeRef.current < from || timeRef.current >= to) seekTo(from);
  }

  /** Full screen. iPhone Safari has no full screen for pages, so the preview also covers the whole page by itself. */
  function fullScreen(on: boolean) {
    setFull(on);
    if (on) void stage.current?.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }

  /** Play across the cut into the clip, so the user sees the transition they picked. */
  function previewTransition(clipId: string, dur: number) {
    if (!p) return;
    const m = layoutMain(p.clips).find((x) => x.clip.id === clipId);
    if (!m) return;
    const cut = m.start + (m.trans ?? 0) - dur;
    playRange(Math.max(0, cut - 0.6), cut + dur + 0.5, Math.max(0, cut + dur / 2));
  }

  async function addAudio() {
    const files = await pickFiles('audio/*,.mp3,.wav,.m4a,.aac,.ogg,.opus,.flac');
    const media = (await importMany(files)).filter((m) => m.kind === 'audio');
    if (!media.length) return;
    update((q) => { q.media.push(...media); let s = timeRef.current; for (const m of media) { q.audio.push({ ...newAudio(m, s), ducking: true }); s += m.duration; } return q; });
    toast('Music added. Auto-duck is on — it lowers under speech. Turn it off in the audio panel.');
  }

  async function toggleRecord() {
    if (recording) { recording.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      const startAt = timeRef.current;
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = async () => {
        recRef.current = null;
        stream.getTracks().forEach((tr) => tr.stop());
        setRecording(null);
        if (playRef.current) togglePlay();
        const blob = new Blob(chunks, { type: rec.mimeType });
        try {
          const m = await importFile(new File([blob], `Voice-over ${new Date().toLocaleTimeString()}.${rec.mimeType.includes('mp4') ? 'm4a' : 'webm'}`, { type: rec.mimeType }));
          update((q) => { q.media.push(m); q.audio.push({ ...newAudio(m, startAt), track: 1 }); return q; });
          toast('Voice-over added', 'ok');
        } catch (e) { toast((e as Error).message, 'error'); }
      };
      rec.start();
      setRecording(rec);
      recRef.current = rec;
      if (!playRef.current) togglePlay();
    } catch { toast('Microphone permission was denied or no microphone is available.', 'error'); }
  }

  function splitAtPlayhead() {
    const tt = timeRef.current, cur = p!;
    const target = sel?.type === 'audio' || sel?.type === 'overlay' ? undefined : selClip ?? activeClips(cur, tt).find((a) => a.role === 'main')?.clip;
    const done = sel?.type === 'audio' ? splitAudioAt(cur.audio, sel.id, tt).length > cur.audio.length
      : sel?.type === 'overlay' ? splitOverlayAt(cur.overlays, sel.id, tt).length > cur.overlays.length
      : !!target && splitClipAt(cur, target.id, tt).length > cur.clips.length;
    if (!done) { toast('Move the playhead to the middle of the item, then split.', 'error'); return; }
    update((q) => {
      if (sel?.type === 'audio') q.audio = splitAudioAt(q.audio, sel.id, tt);
      else if (sel?.type === 'overlay') q.overlays = splitOverlayAt(q.overlays, sel.id, tt);
      else q.clips = splitClipAt(q, target!.id, tt);
      return q;
    });
  }

  function deleteSel() {
    if (!sel) return;
    update((q) => {
      if (sel.type === 'clip') q.clips = q.clips.filter((c) => c.id !== sel.id);
      if (sel.type === 'overlay') q.overlays = q.overlays.filter((o) => o.id !== sel.id);
      if (sel.type === 'audio') q.audio = q.audio.filter((a) => a.id !== sel.id);
      if (sel.type === 'subtitle') q.subtitles = q.subtitles.filter((s) => s.id !== sel.id);
      if (sel.type === 'transition') { const c = q.clips.find((x) => x.id === sel.id); if (c) c.transitionIn = undefined; }
      return q;
    });
    setSel(null); setTool(null);
  }

  function duplicateSel() {
    if (!sel) return;
    update((q) => {
      if (sel.type === 'clip') { const i = q.clips.findIndex((c) => c.id === sel.id); const c = q.clips[i]; const d = { ...structuredClone(c), id: uid(), transitionIn: undefined, speedCurve: undefined }; if (c.lane === 'overlay') d.start = c.start + clipDuration(c); q.clips.splice(i + 1, 0, d); }
      if (sel.type === 'overlay') { const o = q.overlays.find((x) => x.id === sel.id)!; q.overlays.push({ ...structuredClone(o), id: uid(), start: o.start + o.duration }); }
      if (sel.type === 'audio') { const a = q.audio.find((x) => x.id === sel.id)!; q.audio.push({ ...structuredClone(a), id: uid(), start: a.start + audioDuration(a) }); }
      return q;
    });
  }

  function freezeFrame() {
    if (!selClip) return;
    const tt = timeRef.current;
    update((q) => { q.clips = freezeAt(q, selClip.id, tt); return q; });
    toast('2-second freeze frame inserted', 'ok');
  }

  async function extractFrame() {
    const target = selClip ?? activeClips(p!, timeRef.current).find((a) => a.role === 'main')?.clip;
    if (!target) return;
    const meta = p!.media.find((m) => m.id === target.mediaId);
    if (meta?.kind !== 'video') { toast('Select a video clip', 'error'); return; }
    const v = await loadVideo(await mediaURL(meta.id));
    await seekVideo(v, frameTime(target, clipLocal(p!, target, timeRef.current)));
    const c = document.createElement('canvas');
    c.width = v.videoWidth; c.height = v.videoHeight; // original resolution
    c.getContext('2d')!.drawImage(v, 0, 0);
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/png'));
    const name = `${meta.name.replace(/\.[^.]+$/, '')}_frame_${timeRef.current.toFixed(2)}s.png`;
    await putExport(blob, { id: uid(), name, mime: 'image/png', size: blob.size, createdAt: Date.now(), width: c.width, height: c.height });
    download(blob, name);
    toast(`Frame saved at ${c.width}×${c.height}`, 'ok');
  }

  function extractAudio() {
    if (!selClip) return;
    const meta = p!.media.find((m) => m.id === selClip.mediaId);
    if (meta?.kind !== 'video' || selClip.freeze !== undefined) { toast('Select a video clip', 'error'); return; }
    if (selClip.reverse) { toast('Turn off Reverse first: only normal sound can be extracted.', 'error'); return; }
    const start = selClip.lane === 'main' ? layoutMain(p!.clips).find((m) => m.clip.id === selClip.id)!.start : selClip.start;
    update((q) => {
      const c = q.clips.find((x) => x.id === selClip.id)!;
      c.muted = true;
      q.audio.push({ id: uid(), mediaId: c.mediaId, start, in: c.in, out: c.out, volume: c.volume, fadeIn: c.fadeIn, fadeOut: c.fadeOut, speed: c.speed, track: 2, ducking: false, pan: 0 });
      return q;
    });
    toast('Audio extracted to its own track; the clip was muted.', 'ok');
  }

  async function addImageOverlay() {
    const files = await pickFiles('image/*');
    const media = (await importMany(files)).filter((m) => m.kind === 'image');
    if (!media.length) return;
    update((q) => {
      q.media.push(...media);
      for (const m of media) q.overlays.push({ ...newText(timeRef.current, ''), kind: 'image', mediaId: m.id, w: 400, animIn: 'fade', shadow: 0, x: 0.8, y: 0.15, duration: Math.max(3, projectDuration(q) - timeRef.current) });
      return q;
    });
  }

  const addOverlay = (patch: Partial<Overlay>) => {
    const o = { ...newText(timeRef.current), ...patch } as Overlay;
    update((q) => { q.overlays.push(o); return q; });
    setSel({ type: 'overlay', id: o.id });
    setTool('style');
  };

  // ---------- drag items directly on the preview
  const onStageDown = (e: React.PointerEvent) => {
    const target = selOverlay ?? (selClip?.lane === 'overlay' ? selClip : undefined);
    if (!target) return;
    const ox = 'transform' in target ? target.transform.x : target.x;
    const oy = 'transform' in target ? target.transform.y : target.y;
    dragRef.current = { x0: e.clientX, y0: e.clientY, ox, oy };
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onStageMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || !canvas.current) return;
    const r = canvas.current.getBoundingClientRect();
    const nx = d.ox + (e.clientX - d.x0) / r.width, ny = d.oy + (e.clientY - d.y0) / r.height;
    if (selOverlay) updOverlay({ x: nx, y: ny }, 'stage-drag');
    else if (selClip) updClip((c) => { c.transform.x = nx; c.transform.y = ny; }, 'stage-drag');
  };

  // ---------- toolbars
  const mainTools: [string, string, LucideIcon, () => void][] = [
    ['media', 'Add media', Plus, () => addMedia('main')],
    ['pip', 'Overlay', Layers, () => addMedia('overlay')],
    ['audio', 'Audio', Music, () => setTool('audio-add')],
    ['text', 'Text', Type, () => addOverlay({})],
    ['stickers', 'Stickers', Smile, () => setTool('stickers')],
    ['image', 'Image / logo', ImageIcon, addImageOverlay],
    ['captions', 'Captions', Captions, () => setTool('captions')],
    ['canvas', 'Canvas', LayoutGrid, () => setTool('canvas')],
    ['frame', 'Extract frame', Camera, extractFrame],
  ];
  const clipTools: [string, string, LucideIcon, () => void][] = selClip ? [
    ['split', 'Split', Scissors, splitAtPlayhead],
    ['speed', 'Speed', Gauge, () => setTool('speed')],
    ['volume', 'Volume', Volume2, () => setTool('volume')],
    ['filters', 'Filters', Palette, () => setTool('filters')],
    ['adjust', 'Adjust', SlidersHorizontal, () => setTool('adjust')],
    ['effects', 'Effects', Wand2, () => setTool('effects')],
    ['transform', 'Transform', Move, () => setTool('transform')],
    ['crop', 'Crop', Crop, () => {
      setTool('crop');
      // show a frame of this clip under the crop box
      if (selClip) {
        const start = selClip.lane === 'main' ? layoutMain(p.clips).find((m) => m.clip.id === selClip.id)?.start ?? 0 : selClip.start;
        const end = start + clipDuration(selClip);
        if (timeRef.current < start || timeRef.current >= end) seekTo(start + Math.min(0.05, (end - start) / 2));
      }
    }],
    ['anim', 'Animation', Sparkles, () => setTool('anim')],
    ['mask', 'Mask', CircleDashed, () => setTool('mask')],
    ['replace', 'Replace', Replace, replaceClip],
    ['keyframes', 'Keyframes', Diamond, () => setTool('keyframes')],
    ['chroma', 'Chroma key', Pipette, () => setTool('chroma')],
    ['blur', 'Face blur', EyeOff, () => setTool('blur')],
    ['reverse', selClip.reverse ? 'Un-reverse' : 'Reverse', RotateCcw, () => updClip((c) => { c.reverse = !c.reverse; })],
    ['freeze', 'Freeze', Snowflake, freezeFrame],
    ['frame', 'Extract frame', Camera, extractFrame],
    ['xaudio', 'Extract audio', FileAudio, extractAudio],
    ['mute', selClip.muted ? 'Unmute' : 'Mute', VolumeX, () => updClip((c) => { c.muted = !c.muted; })],
    ['dup', 'Duplicate', Copy, duplicateSel],
    ['del', 'Delete', Trash2, deleteSel],
  ] : [];
  const overlayTools: typeof clipTools = selOverlay ? [
    ['style', 'Edit', Type, () => setTool('style')],
    ['keyframes', 'Keyframes', Diamond, () => setTool('okeyframes')],
    ['split', 'Split', Scissors, splitAtPlayhead],
    ['dup', 'Duplicate', Copy, duplicateSel],
    ['del', 'Delete', Trash2, deleteSel],
  ] : [];
  const audioTools: typeof clipTools = selAudio ? [
    ['aedit', 'Volume & fades', Volume2, () => setTool('aedit')],
    ['split', 'Split', Scissors, splitAtPlayhead],
    ['dup', 'Duplicate', Copy, duplicateSel],
    ['del', 'Delete', Trash2, deleteSel],
  ] : [];
  const tools = selClip ? clipTools : selOverlay ? overlayTools : selAudio ? audioTools : sel?.type === 'subtitle' ? [['captions', 'Edit caption', Captions, () => setTool('captions')], ['del', 'Delete', Trash2, deleteSel]] as typeof clipTools : mainTools;

  const panelTool = sel?.type === 'transition' ? 'transition' : tool;

  function renderPanel() {
    switch (panelTool) {
      case 'transition': return <TransitionPanel p={p!} clipId={sel!.id} update={update} preview={previewTransition} />;
      case 'speed': return selClip && <SpeedPanel c={selClip} update={update} />;
      case 'volume': return selClip && (
        <div className="grid sm:grid-cols-2 gap-x-6">
          <Slider label="Volume" min={0} max={2} step={0.01} value={selClip.volume} onChange={(v) => updClip((c) => { c.volume = v; }, 'vol')} onReset={() => updClip((c) => { c.volume = 1; })} />
          {selClip.volume > 1 && <p className="text-[11px] text-white/50">The extra volume above 1.00 is added in the exported video; the preview plays at normal volume.</p>}
          <Slider label="Fade in (s)" min={0} max={5} step={0.1} value={selClip.fadeIn} onChange={(v) => updClip((c) => { c.fadeIn = v; }, 'fi')} />
          <Slider label="Fade out (s)" min={0} max={5} step={0.1} value={selClip.fadeOut} onChange={(v) => updClip((c) => { c.fadeOut = v; }, 'fo')} />
          {p!.media.find((m) => m.id === selClip.mediaId)?.kind === 'image' || selClip.freeze !== undefined ? (
            <Slider label="Duration (s)" min={0.2} max={60} step={0.1} value={selClip.out - selClip.in} onChange={(v) => updClip((c) => { c.out = c.in + v; }, 'dur')} />
          ) : null}
        </div>
      );
      case 'filters': return selClip && <FilterPanel value={selClip.filter} strength={selClip.filterStrength} onPick={(f) => updClip((c) => { c.filter = f; })} onStrength={(v) => updClip((c) => { c.filterStrength = v; }, 'fs')} onApplyAll={() => update((q) => { q.clips.forEach((c) => { c.filter = selClip.filter; c.filterStrength = selClip.filterStrength; }); return q; })} />;
      case 'adjust': return selClip && <AdjustPanel adjust={selClip.adjust} onChange={(k, v) => updClip((c) => { c.adjust[k] = v; }, 'adj-' + k)} onReset={() => updClip((c) => { c.adjust = neutralAdjust(); })} extra={<AdjustCopyPaste c={selClip} update={update} />} />;
      case 'effects': return selClip && <EffectsPanel effects={selClip.effects} clipDur={clipDuration(selClip)} onChange={(e) => updClip((c) => { c.effects = e; }, 'fx')} />;
      case 'transform': return selClip && <TransformPanel c={selClip} update={update} local={local} />;
      case 'crop': return selClip && <CropPanel c={selClip} p={p!} update={update} ratio={selClip.cropRatio ?? FREE_RATIO} matchFrame={cropMatch} setMatchFrame={setCropMatch} />;
      case 'keyframes': return selClip && <KeyframePanel item={{ ...selClip.transform, keyframes: selClip.keyframes }} local={local} duration={clipDuration(selClip)} onChange={(k) => updClip((c) => { c.keyframes = k; })} />;
      case 'okeyframes': return selOverlay && <KeyframePanel item={selOverlay} local={local} duration={selOverlay.duration} onChange={(k) => updOverlay({ keyframes: k })} />;
      case 'anim': return selClip && <ClipAnimPanel c={selClip} update={update} preview={previewAnim} />;
      case 'mask': return selClip && <MaskPanel c={selClip} update={update} />;
      case 'chroma': return selClip && <ChromaPanel c={selClip} update={update} />;
      case 'blur': return selClip && <BlurRegionPanel c={selClip} update={update} local={local} />;
      case 'style': return selOverlay && <TextPanel o={selOverlay} onChange={updOverlay} customFonts={fonts} previewAnim={previewOverlayAnim} onImportFont={async () => { try { const n = await importFont(); if (n) { setFonts((f) => [...new Set([...f, n])]); updOverlay({ font: n }); } } catch (e) { toast((e as Error).message, 'error'); } }} />;
      case 'stickers': return <StickerPicker onAdd={addOverlay} />;
      case 'aedit': return selAudio && <AudioPanel a={selAudio} update={update} />;
      case 'canvas': return <CanvasPanel p={p!} update={update} />;
      case 'captions': return <CaptionsPanel p={p!} update={update} time={time} selId={sel?.type === 'subtitle' ? sel.id : undefined} onSelect={(sid) => setSel({ type: 'subtitle', id: sid })} />;
      case 'audio-add': return (
        <div className="flex flex-wrap gap-2">
          <Btn kind="primary" onClick={addAudio}><Upload size={16} />Import music / sound</Btn>
          <Btn kind={recording ? 'danger' : 'soft'} onClick={toggleRecord}><Mic size={16} />{recording ? 'Stop recording' : 'Record voice-over'}</Btn>
          <p className="w-full text-xs text-white/50">Supported: MP3, WAV, M4A, AAC, OGG. Voice-over starts at the playhead and plays the video while you speak. Use only music you have the right to use.</p>
        </div>
      );
      default: return null;
    }
  }

  return (
    <div className="h-full flex flex-col bg-ink-900 safe-top safe-bottom">
      {/* top bar */}
      <header className="flex items-center gap-1 px-2 py-2 border-b border-white/5">
        <Btn title={t('Back')} onClick={navBack}><ArrowLeft size={20} /></Btn>
        <input value={p.name} onChange={(e) => update((q) => { q.name = e.target.value; return q; }, 'name')} className="flex-1 min-w-0 bg-transparent text-sm font-semibold outline-none focus:bg-ink-800 rounded px-2 py-1" aria-label="Project name" />
        <Btn title={t('Undo')} disabled={!past.length} onClick={undo}><Undo2 size={18} /></Btn>
        <Btn title={t('Redo')} disabled={!future.length} onClick={redo}><Redo2 size={18} /></Btn>
        <Btn kind="primary" onClick={() => { if (playRef.current) togglePlay(); setExporting(true); }} disabled={duration <= 0}><Download size={16} />{t('Export')}</Btn>
      </header>

      {/* preview */}
      <div ref={stage} className={full ? 'fixed inset-0 z-50 flex items-center justify-center bg-black' : 'flex-1 min-h-[18vh] flex items-center justify-center bg-ink-950 p-2 relative'}
        onPointerDown={onStageDown} onPointerMove={onStageMove} onPointerUp={() => (dragRef.current = null)}>
        <canvas ref={canvas} width={previewSize.w} height={previewSize.h} className="max-w-full max-h-full shadow-2xl" style={{ aspectRatio: `${p.width}/${p.height}`, touchAction: 'none' }} onDoubleClick={() => fullScreen(!full)} />
        {full && (
          <div className="absolute bottom-4 inset-x-0 flex justify-center gap-3 safe-bottom" onPointerDown={(e) => e.stopPropagation()}>
            <Btn title={playing ? 'Pause' : 'Play'} onClick={togglePlay} className="!rounded-full bg-black/60">{playing ? <Pause size={22} /> : <Play size={22} />}</Btn>
            <Btn title="Exit full screen" onClick={() => fullScreen(false)} className="!rounded-full bg-black/60"><Minimize size={22} /></Btn>
          </div>
        )}
        {tool === 'crop' && selClip && !full && (
          <CropOverlay clip={selClip} source={cropSource} update={update} ratio={selClip.cropRatio ?? FREE_RATIO} onCommit={(cr, src) => {
            // the video size follows the crop box (also for Free), so the result fills the frame without bars
            if (!cropMatch || !src.w || !src.h) return;
            update((q) => { const s = sizeFor(cr.w * src.w, cr.h * src.h, Math.min(q.width, q.height)); q.width = s.w; q.height = s.h; return q; }, 'crop-frame');
          }} />
        )}
        {!p.clips.length && !p.overlays.length && (
          <button onClick={() => addMedia('main')} className="absolute inset-0 m-auto w-48 h-28 rounded-2xl border-2 border-dashed border-turq/50 text-turq text-sm flex flex-col items-center justify-center gap-2"><Plus />Add videos or photos</button>
        )}
      </div>

      {/* transport */}
      <div className="flex items-center gap-1 px-2 py-1 text-xs">
        <span className="tabular-nums text-white/80 w-28">{fmtTime(time)} / {fmtTime(duration)}</span>
        <div className="flex-1 flex justify-center gap-1">
          <Btn title="Previous frame" onClick={() => step(-1)}><SkipBack size={18} /></Btn>
          <Btn title={playing ? 'Pause' : 'Play'} onClick={togglePlay} className="!rounded-full bg-white/10"><>{playing ? <Pause size={20} /> : <Play size={20} />}</></Btn>
          <Btn title="Next frame" onClick={() => step(1)}><SkipForward size={18} /></Btn>
        </div>
        <Btn title="Zoom out timeline" onClick={() => setPps(Math.max(8, pps / 1.4))}><ZoomOut size={16} /></Btn>
        <Btn title="Zoom in timeline" onClick={() => setPps(Math.min(600, pps * 1.4))}><ZoomIn size={16} /></Btn>
        <Btn title="Full screen" onClick={() => fullScreen(true)}><Maximize size={16} /></Btn>
      </div>

      <Timeline p={p} time={time} pps={pps} setPps={setPps} sel={sel} setSel={(s) => { setSel(s); setTool(null); }} onTapClip={showClip} compact={!!renderPanel()} seek={seekTo} update={update} onAddMedia={() => addMedia('main')} />

      {/* tool panel */}
      {renderPanel() && (
        <div className="max-h-[36vh] overflow-y-auto bg-ink-800 border-t border-white/5 p-3 animate-slideup">
          <div className="flex justify-end -mt-1 -mr-1"><button className="text-xs text-white/70 px-4 py-2 -my-1" onClick={() => { setTool(null); if (sel?.type === 'transition') setSel(null); }}>Done</button></div>
          <LookSource.Provider value={lookSource}>{renderPanel()}</LookSource.Provider>
        </div>
      )}

      {/* toolbar */}
      <nav className="flex gap-1 overflow-x-auto no-scrollbar px-2 py-2 border-t border-white/5 bg-ink-900 safe-bottom">
        {sel && <button onClick={() => { setSel(null); setTool(null); }} className="shrink-0 flex flex-col items-center justify-center w-16 text-[10px] text-white/60"><ArrowLeft size={20} />Back</button>}
        {tools.map(([key, label, Icon, fn]) => (
          <button key={key} onClick={fn} className={`shrink-0 flex flex-col items-center justify-center gap-1 w-16 py-1 rounded-xl text-[10px] transition ${tool === key ? 'text-turq bg-turq/10' : 'text-white/80 hover:bg-white/5'}`}>
            <Icon size={20} />{label}
          </button>
        ))}
      </nav>

      <ExportDialog open={exporting} onClose={() => setExporting(false)} p={p} />
    </div>
  );
}
