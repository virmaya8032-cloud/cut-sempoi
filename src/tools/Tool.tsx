// All standalone tools. Video tools build a temporary project and reuse the tested export engine.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Upload, Download, Share2, Play } from 'lucide-react';
import Page from '../components/Page';
import { useT } from '../i18n';
import { Btn, Seg, Slider, Field, Progress } from '../components/ui';
import { TOOLS } from './Toolbox';
import { pickFiles, fmtBytes, fmtTime, download, share, loadImage, mediaURL, loadVideo, seek } from '../lib/media';
import { importMany } from '../pages/Home';
import type { MediaMeta, VideoProject } from '../lib/types';
import { neutralAdjust } from '../lib/types';
import { blankVideoProject, createVideoProject, createPhotoProject } from '../lib/projects';
import { newClip, projectDuration } from '../lib/timeline';
import ExportDialog from '../editor/ExportDialog';
import { exportVideo, defaultBitrate, primeExportAudio } from '../lib/exportVideo';
import { mixProject, encodeWav } from '../lib/audioMix';
import { putExport, uid } from '../lib/db';
import { Renderer } from '../lib/render';
import { GifEncoder, buildPalette } from '../lib/gif';
import { useNav, toast } from '../store/app';
import { canEncode, type PhotoFormat } from '../photo/photoExport';
import { getFx } from '../lib/glfx';
import { buildFx } from '../lib/presets';
import { sizeFor } from '../lib/presets';

export default function Tool({ tool }: { tool: string }) {
  const tt = useT();
  const def = TOOLS.find((t) => t.id === tool);
  const title = tt(tool === 'enhance' ? '4K Quality Enhancer' : def?.name ?? 'Tool');
  return (
    <Page title={title}>
      <ToolBody tool={tool} />
    </Page>
  );
}

function ToolBody({ tool }: { tool: string }) {
  switch (tool) {
    case 'video-compress': return <VideoExportTool kind="compress" />;
    case 'video-convert': return <VideoExportTool kind="convert" />;
    case 'video-resize': return <VideoExportTool kind="resize" />;
    case 'video-merge': return <VideoExportTool kind="merge" />;
    case 'video-speed': return <VideoExportTool kind="speed" />;
    case 'image-to-video': return <VideoExportTool kind="images" />;
    case 'video-enhance': return <VideoExportTool kind="enhance" />;
    case 'video-split': return <VideoSplitter />;
    case 'video-to-audio': return <VideoToAudio />;
    case 'audio-cut': return <AudioCutter />;
    case 'video-to-gif': return <VideoToGif />;
    case 'frame-extract': return <FrameExtractor />;
    case 'video-meta': return <MetaViewer />;
    case 'video-blur': return <OpenInEditor kind="video" />;
    case 'bg-remove': return <OpenInEditor kind="photo" />;
    case 'photo-compress': return <BatchPhoto preset="compress" />;
    case 'photo-convert': return <BatchPhoto preset="convert" />;
    case 'photo-resize': return <BatchPhoto preset="resize" />;
    case 'image-to-png': return <BatchPhoto preset="png" />;
    case 'jpg-to-png': return <BatchPhoto preset="png" accept="image/jpeg,.jpg,.jpeg" />;
    case 'heic-to-jpg': return <BatchPhoto preset="jpg" accept="image/heic,image/heif,.heic,.heif" />;
    case 'collage': return <Collage />;
    case 'photo-enhance': case 'upscale-4k': case 'enhance': return <Enhancer initial={tool === 'photo-enhance' ? 1920 : 3840} />;
    default: return <p className="text-white/60">Unknown tool.</p>;
  }
}

async function pickMedia(accept: string, multiple = false, kind?: MediaMeta['kind']) {
  const m = await importMany(await pickFiles(accept, multiple));
  return kind ? m.filter((x) => x.kind === kind) : m;
}

function Result({ blob, name }: { blob: Blob; name: string }) {
  const url = useMemo(() => URL.createObjectURL(blob), [blob]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return (
    <div className="card p-3 mt-3 space-y-2">
      {blob.type.startsWith('video') ? <video src={url} controls playsInline className="w-full max-h-64 rounded-lg bg-black" />
        : blob.type.startsWith('audio') ? <audio src={url} controls className="w-full" />
        : <img src={url} alt="" className="max-h-64 mx-auto rounded-lg checker" />}
      <div className="flex items-center gap-2 text-xs">
        <span className="flex-1 truncate">{name} · {fmtBytes(blob.size)}</span>
        <Btn kind="soft" onClick={() => share(blob, name)}><Share2 size={14} />Share</Btn>
        <Btn kind="primary" onClick={() => download(blob, name)}><Download size={14} />Save</Btn>
      </div>
    </div>
  );
}

const base = (n: string) => n.replace(/\.[^.]+$/, '').replace(/[^\w\- ]+/g, '');

// ------------------------------------------------------------------ video tools built on the export dialog
function VideoExportTool({ kind }: { kind: 'compress' | 'convert' | 'resize' | 'merge' | 'speed' | 'images' | 'enhance' }) {
  const [p, setP] = useState<VideoProject | null>(null);
  const [open, setOpen] = useState(false);
  const [speed, setSpeed] = useState(2);
  const [aspect, setAspect] = useState('9:16');
  const [fit, setFit] = useState<'fit' | 'fill'>('fit');
  const [per, setPer] = useState(3);
  const [enh, setEnh] = useState({ sharpen: 35, denoise: 25, lowlight: 0, color: 20, contrast: 15 });
  const load = async () => {
    const media = kind === 'images' ? await pickMedia('image/*', true, 'image') : await pickMedia('video/*', kind === 'merge', 'video');
    if (!media.length) return;
    const proj = await createVideoProject(media, kind === 'merge' ? 'Merged video' : base(media[0].name));
    if (kind === 'images') proj.clips.forEach((c) => { c.out = per; });
    setP(proj);
  };
  // derive the project actually exported from the tool's settings
  const final = useMemo(() => {
    if (!p) return null;
    const q = structuredClone(p);
    if (kind === 'speed') q.clips.forEach((c) => { c.speed = speed; });
    if (kind === 'images') q.clips.forEach((c, i) => { c.out = per; c.fit = 'fill'; if (i) c.transitionIn = { type: 'dissolve', duration: Math.min(0.6, per / 3), intensity: 60 }; });
    if (kind === 'resize') { const [a, b] = aspect.split(':').map(Number); const s = sizeFor(a, b, Math.min(q.width, q.height)); q.width = s.w; q.height = s.h; q.clips.forEach((c) => { c.fit = fit; }); if (fit === 'fit') q.background = 'blur'; }
    if (kind === 'enhance') q.clips.forEach((c) => { c.adjust = { ...neutralAdjust(), sharpen: enh.sharpen, denoise: enh.denoise, shadows: enh.lowlight, exposure: enh.lowlight / 3, vibrance: enh.color, saturation: enh.color / 3, contrast: enh.contrast, clarity: enh.sharpen / 2 }; });
    return q;
  }, [p, kind, speed, per, aspect, fit, enh]);
  const src = p?.media[0];
  return (
    <div className="space-y-3">
      <Btn kind="primary" onClick={load}><Upload size={16} />{kind === 'images' ? 'Choose photos' : kind === 'merge' ? 'Choose videos to merge' : 'Choose a video'}</Btn>
      {p && final && (
        <div className="card p-4 space-y-2">
          <div className="text-sm">{p.media.length} file(s) · {p.media.map((m) => `${m.width}×${m.height}`).join(', ')} · {fmtTime(projectDuration(final))} · {fmtBytes(p.media.reduce((a, m) => a + m.size, 0))}</div>
          {kind === 'compress' && src && <p className="text-xs text-white/60">Tip: choose a lower resolution and/or move the bitrate slider left. Original bitrate ≈ {((src.size * 8) / Math.max(1, src.duration) / 1e6).toFixed(1)} Mbps; suggested ≈ {(defaultBitrate(p.width, p.height, 30) / 2e6).toFixed(1)} Mbps.</p>}
          {kind === 'convert' && <p className="text-xs text-white/60">Pick MP4 (H.264/HEVC/AV1) or WebM (VP9/AV1) in the export dialog.</p>}
          {kind === 'speed' && <Slider label="Speed" display={`${speed}x`} min={-1} max={2} step={0.01} value={Math.log10(speed)} onChange={(v) => setSpeed(Math.round(10 ** v * 100) / 100)} />}
          {kind === 'images' && <Slider label="Seconds per image" min={0.5} max={10} step={0.1} value={per} onChange={setPer} />}
          {kind === 'resize' && (<>
            <Field label="Aspect ratio"><Seg value={aspect} options={['9:16', '16:9', '1:1', '4:5', '3:4', '21:9'].map((a) => ({ v: a, label: a }))} onChange={setAspect} /></Field>
            <Field label="Fit"><Seg value={fit} options={[{ v: 'fit', label: 'Fit (blurred background)' }, { v: 'fill', label: 'Fill (crop)' }]} onChange={setFit} /></Field>
          </>)}
          {kind === 'enhance' && (<>
            <Slider label="Sharpen / detail" min={0} max={100} value={enh.sharpen} onChange={(v) => setEnh({ ...enh, sharpen: v })} />
            <Slider label="Noise & compression artifact reduction" min={0} max={100} value={enh.denoise} onChange={(v) => setEnh({ ...enh, denoise: v })} />
            <Slider label="Low-light boost" min={0} max={100} value={enh.lowlight} onChange={(v) => setEnh({ ...enh, lowlight: v })} />
            <Slider label="Colour restoration" min={0} max={100} value={enh.color} onChange={(v) => setEnh({ ...enh, color: v })} />
            <Slider label="Contrast" min={0} max={100} value={enh.contrast} onChange={(v) => setEnh({ ...enh, contrast: v })} />
            <p className="text-xs text-amber-300">Choosing a resolution above the source (e.g. 4K from 1080p) produces upscaled 4K, not native 4K. Enhancement improves clarity but cannot recreate detail that was never recorded.</p>
          </>)}
          <Btn kind="primary" onClick={() => setOpen(true)}><Play size={16} />Export…</Btn>
        </div>
      )}
      {final && <ExportDialog open={open} onClose={() => setOpen(false)} p={final} />}
    </div>
  );
}

function OpenInEditor({ kind }: { kind: 'video' | 'photo' }) {
  const go = useNav((s) => s.go);
  const run = async () => {
    const m = await pickMedia(kind === 'video' ? 'video/*' : 'image/*', false, kind === 'video' ? 'video' : 'image');
    if (!m.length) return;
    if (kind === 'video') { const p = await createVideoProject(m); toast('Tap the clip, then "Face blur" to add blur regions that follow faces or objects.'); go({ name: 'video', id: p.id }); }
    else { const p = await createPhotoProject(m[0]); sessionStorage.setItem('cs-photo-tab', 'background'); go({ name: 'photo', id: p.id }); }
  };
  return (
    <div className="space-y-2">
      <p className="text-sm text-white/70">{kind === 'video' ? 'Blur or pixelate faces, number plates or objects. Regions can be keyframed to follow movement.' : 'Remove or replace the background. Auto removal works best on plain backgrounds; refine with the Erase/Keep brushes. Export as transparent PNG.'}</p>
      <Btn kind="primary" onClick={run}><Upload size={16} />Choose {kind === 'video' ? 'a video' : 'a photo'}</Btn>
    </div>
  );
}

// ------------------------------------------------------------------ splitter
function VideoSplitter() {
  const [m, setM] = useState<MediaMeta | null>(null);
  const [mode, setMode] = useState<'parts' | 'length'>('parts');
  const [n, setN] = useState(2);
  const [len, setLen] = useState(15);
  const [prog, setProg] = useState<{ f: number; label: string } | null>(null);
  const [results, setResults] = useState<{ blob: Blob; name: string }[]>([]);
  const abort = useRef<AbortController | null>(null);
  const segs = useMemo(() => {
    if (!m) return [];
    const L = mode === 'parts' ? m.duration / n : len;
    const out: [number, number][] = [];
    for (let t = 0; t < m.duration - 0.05; t += L) out.push([t, Math.min(m.duration, t + L)]);
    return out;
  }, [m, mode, n, len]);
  const run = async () => {
    if (!m) return;
    const p = blankVideoProject(base(m.name), Math.round(m.width / 2) * 2, Math.round(m.height / 2) * 2);
    p.media = [m]; p.clips = [newClip(m)];
    primeExportAudio();
    abort.current = new AbortController();
    const out: { blob: Blob; name: string }[] = [];
    try {
      for (let i = 0; i < segs.length; i++) {
        const blob = await exportVideo(p, { width: p.width, height: p.height, fps: 30, bitrate: defaultBitrate(p.width, p.height, 30), codec: 'avc', container: 'mp4', includeAudio: true, range: segs[i], signal: abort.current.signal,
          onProgress: (f) => setProg({ f: (i + f) / segs.length, label: `Part ${i + 1} of ${segs.length}` }) });
        const name = `${base(m.name)}_part${i + 1}.mp4`;
        await putExport(blob, { id: uid(), name, mime: blob.type, size: blob.size, createdAt: Date.now(), width: p.width, height: p.height, duration: segs[i][1] - segs[i][0] });
        out.push({ blob, name });
        setResults([...out]);
      }
    } catch (e) { toast((e as Error).message, 'error'); }
    setProg(null);
  };
  return (
    <div className="space-y-3">
      <Btn kind="primary" onClick={async () => { const [x] = await pickMedia('video/*', false, 'video'); if (x) { setM(x); setResults([]); } }}><Upload size={16} />Choose a video</Btn>
      {m && (
        <div className="card p-4 space-y-2">
          <div className="text-sm">{m.name} · {fmtTime(m.duration)}</div>
          <Seg value={mode} options={[{ v: 'parts', label: 'Equal parts' }, { v: 'length', label: 'Fixed length' }]} onChange={setMode} />
          {mode === 'parts' ? <Slider label="Parts" min={2} max={20} value={n} onChange={setN} /> : <Slider label="Length" unit="s" min={1} max={180} value={len} onChange={setLen} />}
          <p className="text-xs text-white/60">{segs.length} parts: {segs.map(([a, b]) => `${fmtTime(a)}–${fmtTime(b)}`).join(', ')}</p>
          {prog ? <Progress value={prog.f} label={prog.label} onCancel={() => abort.current?.abort()} /> : <Btn kind="primary" onClick={run}>Split and export</Btn>}
        </div>
      )}
      {results.map((r) => <Result key={r.name} blob={r.blob} name={r.name} />)}
    </div>
  );
}

// ------------------------------------------------------------------ audio
function VideoToAudio() {
  const [res, setRes] = useState<{ blob: Blob; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    const [m] = await pickMedia('video/*,audio/*');
    if (!m) return;
    setBusy(true);
    const p = blankVideoProject();
    p.media = [m];
    if (m.kind === 'video') p.clips = [newClip(m)]; else p.audio = [{ id: uid(), mediaId: m.id, start: 0, in: 0, out: m.duration, volume: 1, fadeIn: 0, fadeOut: 0, speed: 1, track: 0, ducking: false, pan: 0 }];
    const buf = await mixProject(p);
    setBusy(false);
    if (!buf) { toast('This file has no audio track that can be decoded.', 'error'); return; }
    const blob = encodeWav(buf);
    const name = base(m.name) + '.wav';
    await putExport(blob, { id: uid(), name, mime: 'audio/wav', size: blob.size, createdAt: Date.now(), duration: buf.duration });
    setRes({ blob, name });
  };
  return (
    <div className="space-y-2">
      <p className="text-sm text-white/70">Extracts the soundtrack as a lossless WAV file (48 kHz stereo).</p>
      <p className="text-xs text-amber-300">MP3 encoding is not built in yet (no free MP3 encoder is bundled). WAV opens everywhere and can be shared directly.</p>
      <Btn kind="primary" onClick={run} disabled={busy}><Upload size={16} />{busy ? 'Extracting…' : 'Choose a video'}</Btn>
      {res && <Result {...res} />}
    </div>
  );
}

function AudioCutter() {
  const [m, setM] = useState<MediaMeta | null>(null);
  const [a, setA] = useState(0);
  const [b, setB] = useState(0);
  const [fi, setFi] = useState(0);
  const [fo, setFo] = useState(0);
  const [res, setRes] = useState<{ blob: Blob; name: string } | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const load = async () => { const [x] = await pickMedia('audio/*,video/*,.mp3,.wav,.m4a,.aac,.ogg'); if (x) { setM(x); setA(0); setB(x.duration); setRes(null); audio.current = new Audio(await mediaURL(x.id)); } };
  const preview = () => { const el = audio.current; if (!el) return; el.currentTime = a; void el.play(); const stop = () => { if (el.currentTime >= b) { el.pause(); el.removeEventListener('timeupdate', stop); } }; el.addEventListener('timeupdate', stop); };
  const run = async () => {
    if (!m) return;
    const p = blankVideoProject();
    p.media = [m];
    p.audio = [{ id: uid(), mediaId: m.id, start: 0, in: a, out: b, volume: 1, fadeIn: fi, fadeOut: fo, speed: 1, track: 0, ducking: false, pan: 0 }];
    const buf = await mixProject(p);
    if (!buf) { toast('Could not decode this audio.', 'error'); return; }
    const blob = encodeWav(buf);
    const name = `${base(m.name)}_cut.wav`;
    await putExport(blob, { id: uid(), name, mime: 'audio/wav', size: blob.size, createdAt: Date.now(), duration: buf.duration });
    setRes({ blob, name });
  };
  return (
    <div className="space-y-3">
      <Btn kind="primary" onClick={load}><Upload size={16} />Choose audio or video</Btn>
      {m && (
        <div className="card p-4">
          <div className="text-sm mb-2">{m.name} · {fmtTime(m.duration)}</div>
          <Slider label="Start" display={fmtTime(a)} min={0} max={m.duration} step={0.05} value={a} onChange={(v) => setA(Math.min(v, b - 0.1))} />
          <Slider label="End" display={fmtTime(b)} min={0} max={m.duration} step={0.05} value={b} onChange={(v) => setB(Math.max(v, a + 0.1))} />
          <Slider label="Fade in (s)" min={0} max={10} step={0.1} value={fi} onChange={setFi} />
          <Slider label="Fade out (s)" min={0} max={10} step={0.1} value={fo} onChange={setFo} />
          <div className="flex gap-2"><Btn kind="soft" onClick={preview}><Play size={14} />Preview</Btn><Btn kind="primary" onClick={run}>Cut (WAV)</Btn></div>
        </div>
      )}
      {res && <Result {...res} />}
    </div>
  );
}

// ------------------------------------------------------------------ GIF
function VideoToGif() {
  const [m, setM] = useState<MediaMeta | null>(null);
  const [start, setStart] = useState(0);
  const [dur, setDur] = useState(3);
  const [width, setWidth] = useState(480);
  const [fps, setFps] = useState(12);
  const [prog, setProg] = useState<number | null>(null);
  const [res, setRes] = useState<{ blob: Blob; name: string } | null>(null);
  const run = async () => {
    if (!m) return;
    const w = Math.round(width / 2) * 2, h = Math.round((w * m.height) / m.width / 2) * 2;
    const p = blankVideoProject('gif', w, h, fps);
    p.media = [m]; p.clips = [newClip(m)];
    const r = new Renderer(() => p);
    await r.ensure(p);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    const frames: Uint8ClampedArray[] = [];
    const n = Math.max(1, Math.round(dur * fps));
    setProg(0);
    for (let i = 0; i < n; i++) {
      const t = Math.min(m.duration - 0.01, start + i / fps);
      await r.prepare(p, t); r.draw(ctx, p, t);
      frames.push(ctx.getImageData(0, 0, w, h).data);
      setProg((i / n) * 0.7);
    }
    r.dispose();
    const enc = new GifEncoder(w, h, buildPalette(frames.filter((_, i) => i % Math.max(1, Math.floor(n / 8)) === 0)));
    for (let i = 0; i < frames.length; i++) { enc.addFrame(frames[i], 1000 / fps); if (i % 4 === 0) { setProg(0.7 + (i / n) * 0.3); await new Promise((res) => setTimeout(res, 0)); } }
    const blob = enc.finish();
    const name = `${base(m.name)}.gif`;
    await putExport(blob, { id: uid(), name, mime: 'image/gif', size: blob.size, createdAt: Date.now(), width: w, height: h, duration: dur, fps });
    setProg(null);
    setRes({ blob, name });
  };
  return (
    <div className="space-y-3">
      <Btn kind="primary" onClick={async () => { const [x] = await pickMedia('video/*', false, 'video'); if (x) { setM(x); setRes(null); setDur(Math.min(3, x.duration)); } }}><Upload size={16} />Choose a video</Btn>
      {m && (
        <div className="card p-4">
          <Slider label="Start" display={fmtTime(start)} min={0} max={Math.max(0, m.duration - 0.2)} step={0.05} value={start} onChange={setStart} />
          <Slider label="Length" display={`${dur.toFixed(1)}s`} min={0.2} max={Math.min(15, m.duration - start)} step={0.1} value={dur} onChange={setDur} />
          <Field label="Width"><Seg value={width} options={[240, 320, 480, 640, 800].map((v) => ({ v, label: `${v}px` }))} onChange={setWidth} /></Field>
          <Field label="Frame rate"><Seg value={fps} options={[8, 10, 12, 15, 20].map((v) => ({ v, label: `${v}` }))} onChange={setFps} /></Field>
          {prog !== null ? <Progress value={prog} label="Making GIF" /> : <Btn kind="primary" onClick={run}>Create GIF</Btn>}
        </div>
      )}
      {res && <Result {...res} />}
    </div>
  );
}

// ------------------------------------------------------------------ frames & metadata
function FrameExtractor() {
  const [m, setM] = useState<MediaMeta | null>(null);
  const [t, setT] = useState(0);
  const [every, setEvery] = useState(0);
  const [out, setOut] = useState<{ blob: Blob; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const grab = async (times: number[]) => {
    if (!m) return;
    setBusy(true);
    const v = await loadVideo(await mediaURL(m.id));
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
    const res: { blob: Blob; name: string }[] = [];
    for (const tt of times) {
      await seek(v, tt + 0.001);
      c.getContext('2d')!.drawImage(v, 0, 0);
      const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/png'));
      const name = `${base(m.name)}_${tt.toFixed(2)}s.png`;
      await putExport(blob, { id: uid(), name, mime: 'image/png', size: blob.size, createdAt: Date.now(), width: c.width, height: c.height });
      res.push({ blob, name });
    }
    setOut(res); setBusy(false);
    toast(`${res.length} frame(s) saved at ${c.width}×${c.height} (original resolution)`, 'ok');
  };
  return (
    <div className="space-y-3">
      <Btn kind="primary" onClick={async () => { const [x] = await pickMedia('video/*', false, 'video'); if (x) { setM(x); setOut([]); } }}><Upload size={16} />Choose a video</Btn>
      {m && (
        <div className="card p-4">
          <Slider label="Time" display={fmtTime(t)} min={0} max={m.duration} step={1 / 30} value={t} onChange={setT} />
          <Btn kind="primary" disabled={busy} onClick={() => grab([t])}>Extract this frame</Btn>
          <Slider label={every ? `Every ${every}s (${Math.floor(m.duration / every) + 1} frames)` : 'Batch: off'} min={0} max={30} step={0.5} value={every} onChange={setEvery} />
          {every > 0 && <Btn kind="soft" disabled={busy} onClick={() => grab(Array.from({ length: Math.min(200, Math.floor(m.duration / every) + 1) }, (_, i) => Math.min(m.duration - 0.01, i * every)))}>Extract all</Btn>}
        </div>
      )}
      {out.slice(0, 6).map((r) => <Result key={r.name} {...r} />)}
      {out.length > 6 && <p className="text-xs text-white/50">…and {out.length - 6} more in My Exports.</p>}
    </div>
  );
}

function MetaViewer() {
  const [info, setInfo] = useState<[string, string][] | null>(null);
  const run = async () => {
    const [f] = await pickFiles('video/*', false);
    if (!f) return;
    const url = URL.createObjectURL(f);
    try {
      const v = await loadVideo(url);
      let fps = 'unknown';
      if ('requestVideoFrameCallback' in v) {
        v.muted = true;
        const times: number[] = [];
        await new Promise<void>((res) => {
          const cb = (_: number, md: { mediaTime: number }) => { times.push(md.mediaTime); if (times.length < 30) (v as any).requestVideoFrameCallback(cb); else res(); };
          (v as any).requestVideoFrameCallback(cb);
          void v.play();
          setTimeout(res, 3000);
        });
        v.pause();
        if (times.length > 5) { const d = (times[times.length - 1] - times[0]) / (times.length - 1); if (d > 0) fps = (1 / d).toFixed(2); }
      }
      const anyV = v as any;
      const g = (a: number, b: number): number => (b ? g(b, a % b) : a);
      const gg = g(v.videoWidth, v.videoHeight);
      setInfo([
        ['File name', f.name], ['Type', f.type || 'unknown'], ['File size', fmtBytes(f.size)], ['Last modified', new Date(f.lastModified).toLocaleString()],
        ['Resolution', `${v.videoWidth} × ${v.videoHeight}`], ['Aspect ratio', `${v.videoWidth / gg}:${v.videoHeight / gg}`], ['Duration', `${v.duration.toFixed(3)} s (${fmtTime(v.duration)})`],
        ['Frame rate (measured)', fps], ['Average bitrate', `${((f.size * 8) / v.duration / 1e6).toFixed(2)} Mbps`],
        ['Audio track', anyV.mozHasAudio !== undefined ? (anyV.mozHasAudio ? 'Yes' : 'No') : anyV.audioTracks ? (anyV.audioTracks.length ? 'Yes' : 'No') : 'Unknown in this browser'],
      ]);
    } catch (e) { toast((e as Error).message, 'error'); }
    URL.revokeObjectURL(url);
  };
  return (
    <div className="space-y-3">
      <Btn kind="primary" onClick={run}><Upload size={16} />Choose a video</Btn>
      {info && <dl className="card p-4 grid grid-cols-2 gap-y-1 text-sm">{info.map(([k, v]) => <div key={k} className="contents"><dt className="text-white/60">{k}</dt><dd className="break-all">{v}</dd></div>)}</dl>}
      <p className="text-[11px] text-white/40">Read locally; the file is not stored or uploaded.</p>
    </div>
  );
}

// ------------------------------------------------------------------ batch photo tools
function BatchPhoto({ preset, accept = 'image/*,.heic,.heif' }: { preset: 'compress' | 'convert' | 'resize' | 'png' | 'jpg'; accept?: string }) {
  const [files, setFiles] = useState<File[]>([]);
  const [format, setFormat] = useState<PhotoFormat>(preset === 'png' ? 'image/png' : preset === 'compress' || preset === 'jpg' ? 'image/jpeg' : 'image/webp');
  const [quality, setQuality] = useState(preset === 'compress' ? 75 : 92);
  const [maxSide, setMaxSide] = useState(preset === 'compress' ? 2560 : preset === 'resize' ? 1920 : 0);
  const [fmts, setFmts] = useState<PhotoFormat[]>([]);
  const [out, setOut] = useState<{ blob: Blob; name: string; before: number }[]>([]);
  const [busy, setBusy] = useState(0);
  useEffect(() => { void Promise.all((['image/jpeg', 'image/png', 'image/webp', 'image/avif'] as PhotoFormat[]).map(async (f) => ((await canEncode(f)) ? f : null))).then((l) => setFmts(l.filter(Boolean) as PhotoFormat[])); }, []);
  const runningRef = useRef(false);
  const run = async () => {
    if (runningRef.current) return; // a double tap must not process (and store) every photo twice
    runningRef.current = true;
    const res: typeof out = [];
    for (let i = 0; i < files.length; i++) {
      setBusy((i + 0.5) / files.length);
      const f = files[i];
      const url = URL.createObjectURL(f);
      try {
        const img = await loadImage(url);
        const k = maxSide ? Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight)) : 1;
        const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        const ctx = c.getContext('2d')!;
        if (format === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, c.width, c.height);
        const blob: Blob = await new Promise((r, j) => c.toBlob((b) => (b ? r(b) : j(new Error('Encoding failed'))), format, quality / 100));
        const name = `${base(f.name)}.${format.split('/')[1].replace('jpeg', 'jpg')}`;
        await putExport(blob, { id: uid(), name, mime: format, size: blob.size, createdAt: Date.now(), width: c.width, height: c.height });
        res.push({ blob, name, before: f.size });
      } catch { toast(`${f.name}: ${/heic|heif/i.test(f.name) ? 'this browser cannot open HEIC (use Safari on iPhone/Mac).' : 'could not be read.'}`, 'error'); }
      URL.revokeObjectURL(url);
    }
    setOut(res); setBusy(0);
    runningRef.current = false;
  };
  return (
    <div className="space-y-3">
      <Btn kind="primary" onClick={async () => { setFiles(await pickFiles(accept, true)); setOut([]); }}><Upload size={16} />Choose photos ({files.length})</Btn>
      <div className="card p-4 space-y-2">
        <Field label="Format"><Seg value={format} options={fmts.map((f) => ({ v: f, label: f.split('/')[1].toUpperCase().replace('JPEG', 'JPG') }))} onChange={setFormat} /></Field>
        {format !== 'image/png' && <Slider label="Quality" min={30} max={100} value={quality} onChange={setQuality} />}
        <Field label="Maximum size (long side)"><Seg value={maxSide} options={[0, 1080, 1920, 2560, 3840].map((v) => ({ v, label: v ? `${v}px` : 'Original' }))} onChange={setMaxSide} /></Field>
        <p className="text-[11px] text-white/50">Location and camera metadata are removed from converted files.</p>
        {busy ? <Progress value={busy} label="Processing" /> : <Btn kind="primary" disabled={!files.length} onClick={run}>Process {files.length} photo(s)</Btn>}
      </div>
      {out.length > 0 && (
        <div className="card p-3 space-y-1">
          {out.map((r) => (
            <div key={r.name} className="flex items-center gap-2 text-xs">
              <span className="flex-1 truncate">{r.name}</span>
              <span className="text-white/60">{fmtBytes(r.before)} → <b className={r.blob.size < r.before ? 'text-turq' : ''}>{fmtBytes(r.blob.size)}</b></span>
              <Btn kind="soft" onClick={() => download(r.blob, r.name)}><Download size={14} /></Btn>
            </div>
          ))}
          <Btn kind="primary" onClick={() => out.forEach((r, i) => setTimeout(() => download(r.blob, r.name), i * 300))}>Save all</Btn>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ collage
const LAYOUTS: { id: string; name: string; cells: [number, number, number, number][] }[] = [
  { id: '2h', name: '2 side by side', cells: [[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]] },
  { id: '2v', name: '2 stacked', cells: [[0, 0, 1, 0.5], [0, 0.5, 1, 0.5]] },
  { id: '3a', name: '1 + 2', cells: [[0, 0, 0.6, 1], [0.6, 0, 0.4, 0.5], [0.6, 0.5, 0.4, 0.5]] },
  { id: '3h', name: '3 columns', cells: [[0, 0, 1 / 3, 1], [1 / 3, 0, 1 / 3, 1], [2 / 3, 0, 1 / 3, 1]] },
  { id: '4', name: '2 × 2', cells: [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]] },
  { id: '6', name: '3 × 2', cells: Array.from({ length: 6 }, (_, i) => [(i % 3) / 3, Math.floor(i / 3) / 2, 1 / 3, 1 / 2] as [number, number, number, number]) },
  { id: '9', name: '3 × 3', cells: Array.from({ length: 9 }, (_, i) => [(i % 3) / 3, Math.floor(i / 3) / 3, 1 / 3, 1 / 3] as [number, number, number, number]) },
];

function Collage() {
  const [imgs, setImgs] = useState<HTMLImageElement[]>([]);
  const [layout, setLayout] = useState('4');
  const [ratio, setRatio] = useState<'1:1' | '4:5' | '9:16' | '16:9'>('1:1');
  const [gap, setGap] = useState(12);
  const [radius, setRadius] = useState(16);
  const [bg, setBg] = useState('#ffffff');
  const view = useRef<HTMLCanvasElement>(null);
  const L = LAYOUTS.find((l) => l.id === layout)!;
  const render = (long: number) => {
    const [a, b] = ratio.split(':').map(Number);
    const W = a >= b ? long : Math.round((long * a) / b), H = a >= b ? Math.round((long * b) / a) : long;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    const g = (gap / 1000) * Math.min(W, H);
    L.cells.forEach(([x, y, w, h], i) => {
      const img = imgs[i % Math.max(1, imgs.length)];
      const cx = g / 2 + x * (W - g) + g / 2, cy = g / 2 + y * (H - g) + g / 2;
      const cw = w * (W - g) - g, ch = h * (H - g) - g;
      ctx.save();
      ctx.beginPath();
      const r = (radius / 1000) * Math.min(W, H);
      if (ctx.roundRect) ctx.roundRect(cx, cy, cw, ch, r); else ctx.rect(cx, cy, cw, ch);
      ctx.clip();
      if (img) { const k = Math.max(cw / img.naturalWidth, ch / img.naturalHeight); ctx.drawImage(img, cx + (cw - img.naturalWidth * k) / 2, cy + (ch - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k); }
      else { ctx.fillStyle = '#25253a'; ctx.fillRect(cx, cy, cw, ch); }
      ctx.restore();
    });
    return c;
  };
  useEffect(() => { const v = view.current; if (!v) return; const c = render(800); v.width = c.width; v.height = c.height; v.getContext('2d')!.drawImage(c, 0, 0); });
  const save = async (long: number) => {
    const c = render(long);
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.92));
    const name = `collage_${c.width}x${c.height}.jpg`;
    await putExport(blob, { id: uid(), name, mime: 'image/jpeg', size: blob.size, createdAt: Date.now(), width: c.width, height: c.height });
    download(blob, name);
  };
  return (
    <div className="space-y-3">
      <Btn kind="primary" onClick={async () => { const fs = await pickFiles('image/*', true); const loaded: HTMLImageElement[] = []; for (const f of fs.slice(0, 9)) { try { loaded.push(await loadImage(URL.createObjectURL(f))); } catch { toast(`${f.name} could not be opened`, 'error'); } } setImgs(loaded); }}><Upload size={16} />Choose up to 9 photos ({imgs.length})</Btn>
      <canvas ref={view} className="max-w-full max-h-[50vh] mx-auto rounded-xl" />
      <div className="card p-4 space-y-2">
        <Field label="Layout"><div className="flex flex-wrap gap-1">{LAYOUTS.map((l) => <button key={l.id} onClick={() => setLayout(l.id)} className={`px-3 py-1.5 rounded-lg text-xs ${layout === l.id ? 'bg-turq text-ink-950' : 'bg-ink-700'}`}>{l.name}</button>)}</div></Field>
        <Field label="Shape"><Seg value={ratio} options={['1:1', '4:5', '9:16', '16:9'].map((r) => ({ v: r as typeof ratio, label: r }))} onChange={setRatio} /></Field>
        <Slider label="Spacing" min={0} max={60} value={gap} onChange={setGap} />
        <Slider label="Corner radius" min={0} max={80} value={radius} onChange={setRadius} />
        <label className="flex items-center gap-2 text-sm">Border colour <input type="color" value={bg} onChange={(e) => setBg(e.target.value)} /></label>
        <div className="flex gap-2"><Btn kind="primary" disabled={!imgs.length} onClick={() => save(2160)}><Download size={16} />Save 2160px</Btn><Btn kind="soft" disabled={!imgs.length} onClick={() => save(4096)}>Save 4096px</Btn></div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ enhancer / upscaler (photo)
function Enhancer({ initial }: { initial: number }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [name, setName] = useState('');
  const [target, setTarget] = useState(initial);
  const [o, setO] = useState({ sharpen: 40, denoise: 30, lowlight: 0, color: 20, contrast: 15, restore: false, portrait: false });
  const [cmp, setCmp] = useState(50);
  const [res, setRes] = useState<{ blob: Blob; name: string } | null>(null);
  const after = useRef<HTMLCanvasElement>(null);
  const beforeC = useRef<HTMLCanvasElement>(null);
  const go = useNav((s) => s.go);
  const longSide = img ? Math.max(img.naturalWidth, img.naturalHeight) : 0;
  const upscale = img ? target > longSide : false;

  const enhance = (src: HTMLImageElement, long: number, enhanceOn: boolean) => {
    const k = long / Math.max(src.naturalWidth, src.naturalHeight);
    const W = Math.round(src.naturalWidth * k), H = Math.round(src.naturalHeight * k);
    // step-wise high-quality resampling (2x per step) gives cleaner edges than one big jump
    let cur: HTMLCanvasElement | HTMLImageElement = src, cw = src.naturalWidth, ch = src.naturalHeight;
    while (cw * 2 < W) { const c = document.createElement('canvas'); c.width = cw * 2; c.height = ch * 2; const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high'; x.drawImage(cur, 0, 0, c.width, c.height); cur = c; cw *= 2; ch *= 2; }
    const out = document.createElement('canvas'); out.width = W; out.height = H;
    const ctx = out.getContext('2d')!; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(cur, 0, 0, W, H);
    if (!enhanceOn) return out;
    const gl = getFx();
    if (!gl || W > gl.maxSize || H > gl.maxSize) return out;
    const adj = { ...neutralAdjust(), sharpen: o.sharpen * (upscale ? 1.2 : 1), denoise: o.denoise + (o.restore ? 20 : 0), shadows: o.lowlight, exposure: o.lowlight / 3, vibrance: o.color + (o.restore ? 20 : 0), contrast: o.contrast, clarity: o.sharpen / 2, highlights: -o.lowlight / 3 };
    if (o.portrait) { adj.denoise += 15; adj.temperature = 4; }
    const p = buildFx(adj, undefined, 0, [], undefined, undefined, 0);
    if (o.restore) { p.fade = 0; p.contrast += 10; }
    const r = gl.render(out, W, H, p);
    const fin = document.createElement('canvas'); fin.width = W; fin.height = H; fin.getContext('2d')!.drawImage(r, 0, 0);
    return fin;
  };
  useEffect(() => {
    if (!img || !after.current || !beforeC.current) return;
    const prev = Math.min(900, target);
    const a = enhance(img, prev, true), b = enhance(img, prev, false);
    for (const [cv, c] of [[after.current, a], [beforeC.current, b]] as const) { cv.width = c.width; cv.height = c.height; cv.getContext('2d')!.drawImage(c, 0, 0); }
  });
  const save = async () => {
    if (!img) return;
    const c = enhance(img, target, true);
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.95));
    const n = `${base(name)}_${upscale ? 'upscaled' : 'enhanced'}_${c.width}x${c.height}.jpg`;
    await putExport(blob, { id: uid(), name: n, mime: 'image/jpeg', size: blob.size, createdAt: Date.now(), width: c.width, height: c.height });
    setRes({ blob, name: n });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Btn kind="primary" onClick={async () => { const [f] = await pickFiles('image/*', false); if (f) { setImg(await loadImage(URL.createObjectURL(f))); setName(f.name); setRes(null); } }}><Upload size={16} />Choose a photo</Btn>
        <Btn kind="soft" onClick={() => go({ name: 'tool', tool: 'video-enhance' })}>Enhance a video instead</Btn>
      </div>
      {img && (
        <>
          <div className="relative mx-auto w-fit max-w-full">
            <canvas ref={after} className="block max-w-full max-h-[50vh]" />
            <canvas ref={beforeC} className="absolute inset-0 w-full h-full" style={{ clipPath: `inset(0 ${100 - cmp}% 0 0)` }} />
            <div className="absolute top-0 bottom-0 w-0.5 bg-white" style={{ left: `${cmp}%` }} />
            <span className="absolute top-2 left-2 text-[10px] bg-black/60 rounded px-1.5">Original (resized)</span>
            <span className="absolute top-2 right-2 text-[10px] bg-black/60 rounded px-1.5">Enhanced</span>
            <input type="range" className="cs-range absolute bottom-2 left-4 right-4" min={0} max={100} value={cmp} onChange={(e) => setCmp(+e.target.value)} aria-label="Before and after" />
          </div>
          <div className="card p-4 space-y-2">
            <div className="text-sm">Source: {img.naturalWidth}×{img.naturalHeight}</div>
            <Field label="Output (long side)"><Seg value={target} options={[{ v: 1280, label: 'HD' }, { v: 1920, label: 'Full HD' }, { v: 2560, label: '2K' }, { v: 3840, label: '4K' }]} onChange={setTarget} /></Field>
            <p className={`text-xs ${upscale ? 'text-amber-300' : 'text-white/60'}`}>{upscale ? `Upscaled ${target}px from ${longSide}px — this is upscaled ${target >= 3840 ? '4K' : 'resolution'}, not native. Sharpening improves clarity but cannot restore detail that was never captured.` : 'Native resolution or downscale: no upscaling involved.'}</p>
            <Slider label="Sharpen / detail" min={0} max={100} value={o.sharpen} onChange={(v) => setO({ ...o, sharpen: v })} />
            <Slider label="Noise & artifact reduction" min={0} max={100} value={o.denoise} onChange={(v) => setO({ ...o, denoise: v })} />
            <Slider label="Low-light boost" min={0} max={100} value={o.lowlight} onChange={(v) => setO({ ...o, lowlight: v })} />
            <Slider label="Colour restoration" min={0} max={100} value={o.color} onChange={(v) => setO({ ...o, color: v })} />
            <Slider label="Contrast" min={0} max={100} value={o.contrast} onChange={(v) => setO({ ...o, contrast: v })} />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={o.portrait} onChange={(e) => setO({ ...o, portrait: e.target.checked })} />Portrait mode (gentle skin noise reduction, no face reshaping)</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={o.restore} onChange={(e) => setO({ ...o, restore: e.target.checked })} />Old photo restoration (denoise + colour + contrast; use Retouch → Heal for scratches)</label>
            <Btn kind="primary" onClick={save}><Download size={16} />Enhance &amp; save</Btn>
            <p className="text-[11px] text-white/40">Runs on your device using GPU shaders. AI super-resolution models are not included in this version.</p>
          </div>
        </>
      )}
      {res && <Result {...res} />}
    </div>
  );
}


