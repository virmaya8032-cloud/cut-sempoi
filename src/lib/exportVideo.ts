// Video export: frame-accurate rendering + WebCodecs hardware encoding, MP4 or WebM output.
// Falls back to real-time MediaRecorder capture where WebCodecs is unavailable.
import { Muxer as Mp4Muxer, ArrayBufferTarget as Mp4Target } from 'mp4-muxer';
import { Muxer as WebmMuxer, ArrayBufferTarget as WebmTarget } from 'webm-muxer';
import type { VideoProject } from './types';
import { Renderer } from './render';
import { projectDuration } from './timeline';
import { mixProject, SAMPLE_RATE } from './audioMix';
import { storageEstimate } from './db';

export type VCodec = 'avc' | 'hevc' | 'vp9' | 'av1';
export type Container = 'mp4' | 'webm';

export interface ExportOptions {
  width: number;
  height: number;
  fps: number;
  bitrate: number; // bits per second
  codec: VCodec;
  container: Container;
  includeAudio: boolean;
  normalizeAudio?: boolean;
  range?: [number, number]; // optional sub-range in seconds
  signal?: AbortSignal;
  onProgress?: (fraction: number, etaSeconds: number, stage: string) => void;
}

const CODEC_STRINGS: Record<VCodec, string[]> = {
  avc: ['avc1.640034', 'avc1.640033', 'avc1.640032', 'avc1.64002a', 'avc1.640028', 'avc1.4d0034', 'avc1.42003e', 'avc1.42001f'],
  hevc: ['hvc1.1.6.L153.B0', 'hev1.1.6.L153.B0', 'hvc1.1.6.L123.B0', 'hev1.1.6.L123.B0'],
  vp9: ['vp09.00.51.08', 'vp09.00.41.08', 'vp09.00.31.08', 'vp09.00.10.08'],
  av1: ['av01.0.13M.08', 'av01.0.12M.08', 'av01.0.08M.08', 'av01.0.04M.08'],
};

export function hasWebCodecs() { return typeof window !== 'undefined' && 'VideoEncoder' in window && 'VideoFrame' in window; }

/** Find an encoder config the device supports at EXACTLY this resolution (never silently downgrades). */
export async function findVideoConfig(codec: VCodec, width: number, height: number, fps: number, bitrate: number): Promise<VideoEncoderConfig | null> {
  if (!hasWebCodecs()) return null;
  for (const c of CODEC_STRINGS[codec]) {
    for (const hw of ['prefer-hardware', 'no-preference'] as HardwareAcceleration[]) {
      const cfg: VideoEncoderConfig = { codec: c, width, height, bitrate, framerate: fps, hardwareAcceleration: hw, latencyMode: 'quality' };
      if (codec === 'avc') (cfg as any).avc = { format: 'avc' };
      if (codec === 'hevc') (cfg as any).hevc = { format: 'hevc' };
      try { const r = await VideoEncoder.isConfigSupported(cfg); if (r.supported) return r.config ?? cfg; } catch { /* try next */ }
    }
  }
  return null;
}

export async function supportedCodecs(width: number, height: number, fps: number) {
  const out: VCodec[] = [];
  for (const c of ['avc', 'hevc', 'vp9', 'av1'] as VCodec[]) if (await findVideoConfig(c, width, height, fps, 8_000_000)) out.push(c);
  return out;
}

async function findAudioConfig(container: Container): Promise<{ cfg: AudioEncoderConfig; muxCodec: 'aac' | 'opus' } | null> {
  if (!('AudioEncoder' in window)) return null;
  const tries: { cfg: AudioEncoderConfig; muxCodec: 'aac' | 'opus' }[] = [];
  if (container === 'mp4') tries.push({ cfg: { codec: 'mp4a.40.2', sampleRate: SAMPLE_RATE, numberOfChannels: 2, bitrate: 192_000 }, muxCodec: 'aac' });
  tries.push({ cfg: { codec: 'opus', sampleRate: SAMPLE_RATE, numberOfChannels: 2, bitrate: 160_000 }, muxCodec: 'opus' });
  for (const t of tries) { try { if ((await AudioEncoder.isConfigSupported(t.cfg)).supported) return t; } catch { /* next */ } }
  return null;
}

export function estimateSize(seconds: number, videoBitrate: number, audio: boolean) {
  return Math.round((seconds * (videoBitrate + (audio ? 192_000 : 0))) / 8);
}

export function defaultBitrate(w: number, h: number, fps: number) {
  // ~0.1 bits per pixel per frame, a good quality target for H.264
  return Math.round(Math.min(120_000_000, Math.max(1_000_000, w * h * fps * 0.1)));
}

let sharedCtx: AudioContext | null = null;
/**
 * Call synchronously inside the Export tap. iPhone/iPad keep an AudioContext created later (after awaits) suspended,
 * which made real-time exports silent.
 */
export function primeExportAudio() {
  try {
    if (!sharedCtx) sharedCtx = new AudioContext({ sampleRate: SAMPLE_RATE });
    if (sharedCtx.state === 'suspended') void sharedCtx.resume();
  } catch { /* no Web Audio: export will warn */ }
}

function assertComplete(r: Renderer, p: VideoProject) {
  const bad = r.missing(p);
  if (bad.length) throw new Error(`Could not open: ${bad.join(', ')}. Replace or delete it in the timeline, then export again. (Nothing was exported, so you do not get a video with black parts.)`);
}

class Aborted extends Error { constructor() { super('Export cancelled'); this.name = 'AbortError'; } }

export async function exportVideo(p: VideoProject, o: ExportOptions): Promise<Blob> {
  const total = projectDuration(p);
  if (total <= 0) throw new Error('The project is empty. Add a clip first.');
  const [t0, t1] = o.range ?? [0, total];
  const dur = t1 - t0;
  if (o.width % 2 || o.height % 2) throw new Error('Width and height must be even numbers.');

  const est = estimateSize(dur, o.bitrate, o.includeAudio);
  const { usage, quota } = await storageEstimate();
  if (quota && quota - usage < est * 1.3) throw new Error(`Not enough free storage. This export needs about ${(est / 1e6).toFixed(0)} MB. Free up space in Settings or choose a lower bitrate.`);

  if (!hasWebCodecs()) return exportRealtime(p, o, t0, t1);

  const vcfg = await findVideoConfig(o.codec, o.width, o.height, o.fps, o.bitrate);
  if (!vcfg) throw new Error(`This device cannot encode ${o.codec.toUpperCase()} at ${o.width}×${o.height}. Choose another codec or a lower resolution — Cut Sempoi never lowers it automatically.`);
  if (o.container === 'webm' && (o.codec === 'avc' || o.codec === 'hevc')) throw new Error('WebM supports VP9 or AV1 only. Choose MP4 for H.264/HEVC.');

  o.onProgress?.(0, 0, 'Mixing audio');
  const audio = o.includeAudio ? await mixProject(p, { normalize: o.normalizeAudio }) : null;
  const acfg = audio ? await findAudioConfig(o.container) : null;
  if (o.signal?.aborted) throw new Aborted();
  // This browser can encode video but not audio (older iPhone/iPad Safari): record in real time instead,
  // so the export keeps its sound rather than silently dropping it.
  if (audio && !acfg) return exportRealtime(p, o, t0, t1, audio);

  const fps = o.fps;
  let muxer: Mp4Muxer<Mp4Target> | WebmMuxer<WebmTarget>;
  if (o.container === 'mp4') {
    muxer = new Mp4Muxer({
      target: new Mp4Target(),
      video: { codec: o.codec, width: o.width, height: o.height, frameRate: fps },
      audio: acfg ? { codec: acfg.muxCodec, sampleRate: SAMPLE_RATE, numberOfChannels: 2 } : undefined,
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    });
  } else {
    muxer = new WebmMuxer({
      target: new WebmTarget(),
      video: { codec: o.codec === 'av1' ? 'V_AV1' : 'V_VP9', width: o.width, height: o.height, frameRate: fps },
      audio: acfg ? { codec: 'A_OPUS', sampleRate: SAMPLE_RATE, numberOfChannels: 2 } : undefined,
      firstTimestampBehavior: 'offset',
    });
  }

  let encErr: Error | null = null;
  const venc = new VideoEncoder({
    output: (chunk, meta) => (muxer as any).addVideoChunk(chunk, meta),
    error: (e) => { encErr = e as Error; },
  });
  venc.configure(vcfg);

  const canvas = document.createElement('canvas');
  canvas.width = o.width; canvas.height = o.height;
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: false })!;
  const r = new Renderer(() => p);
  try {
    o.onProgress?.(0, 0, 'Loading media');
    await r.ensure(p);
    assertComplete(r, p);
    const frames = Math.max(1, Math.round(dur * fps));
    const started = performance.now();
    const gop = Math.round(fps * 2);
    for (let i = 0; i < frames; i++) {
      if (o.signal?.aborted) throw new Aborted();
      if (encErr) throw encErr;
      const t = t0 + i / fps;
      await r.prepare(p, t);
      r.draw(ctx, p, t);
      const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
      venc.encode(frame, { keyFrame: i % gop === 0 });
      frame.close();
      while (venc.encodeQueueSize > 6) await new Promise((res) => setTimeout(res, 2));
      if (i % 3 === 0) {
        const el = (performance.now() - started) / 1000;
        const f = (i + 1) / frames;
        o.onProgress?.(f * (audio ? 0.95 : 1), (el / f) * (1 - f), `Rendering frame ${i + 1} of ${frames}`);
      }
    }
    await venc.flush();
    if (encErr) throw encErr;

    if (audio && acfg) {
      o.onProgress?.(0.96, 1, 'Encoding audio');
      await encodeAudio(audio, acfg.cfg, muxer, t0, dur, o.signal);
    }
    muxer.finalize();
    const buf = (muxer.target as Mp4Target | WebmTarget).buffer;
    o.onProgress?.(1, 0, 'Done');
    return new Blob([buf], { type: o.container === 'mp4' ? 'video/mp4' : 'video/webm' });
  } finally {
    try { venc.close(); } catch { /* already closed */ }
    r.dispose();
  }
}

async function encodeAudio(buf: AudioBuffer, cfg: AudioEncoderConfig, muxer: any, t0: number, dur: number, signal?: AbortSignal) {
  let err: Error | null = null;
  const enc = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: (e) => { err = e as Error; } });
  enc.configure(cfg);
  const start = Math.floor(t0 * SAMPLE_RATE);
  const end = Math.min(buf.length, start + Math.ceil(dur * SAMPLE_RATE));
  const L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L;
  const chunk = 4800;
  for (let s = start; s < end; s += chunk) {
    if (signal?.aborted) throw new Aborted();
    if (err) throw err;
    const n = Math.min(chunk, end - s);
    const planar = new Float32Array(n * 2);
    planar.set(L.subarray(s, s + n), 0);
    planar.set(R.subarray(s, s + n), n);
    const ad = new AudioData({ format: 'f32-planar', sampleRate: SAMPLE_RATE, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(((s - start) / SAMPLE_RATE) * 1e6), data: planar });
    enc.encode(ad);
    ad.close();
    while (enc.encodeQueueSize > 20) await new Promise((res) => setTimeout(res, 2));
  }
  await enc.flush();
  enc.close();
  if (err) throw err;
}

/** Fallback for browsers without WebCodecs: plays the timeline in real time and records the canvas. */
async function exportRealtime(p: VideoProject, o: ExportOptions, t0: number, t1: number, mixed?: AudioBuffer | null): Promise<Blob> {
  if (!('MediaRecorder' in window)) throw new Error('This browser cannot export video. Please update your browser.');
  const canvas = document.createElement('canvas');
  canvas.width = o.width; canvas.height = o.height;
  const ctx = canvas.getContext('2d')!;
  const r = new Renderer(() => p);
  r.silent = true; // the mixed soundtrack is recorded instead; nothing plays out loud during export
  await r.ensure(p);
  assertComplete(r, p);
  const stream = canvas.captureStream(o.fps);
  let src: AudioBufferSourceNode | null = null;
  if (o.includeAudio) {
    const audio = mixed !== undefined ? mixed : await mixProject(p, { normalize: o.normalizeAudio });
    if (audio) {
      primeExportAudio();
      const ac = sharedCtx!;
      if (ac.state === 'suspended') await ac.resume().catch(() => {});
      if (ac.state !== 'running') throw new Error('This browser blocked the audio for the export. Tap Export again, or turn off "Include audio".');
      src = ac.createBufferSource();
      src.buffer = audio;
      const dest = ac.createMediaStreamDestination();
      src.connect(dest);
      dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
    }
  }
  const mime = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9,opus', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: o.bitrate });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => chunks.push(e.data);
  const done = new Promise<void>((res) => (rec.onstop = () => res()));
  rec.start(500);
  src?.start(0, t0); // start the soundtrack together with the recorder (A/V sync)
  const begin = performance.now();
  await new Promise<void>((res, rej) => {
    const loop = () => {
      if (o.signal?.aborted) { try { src?.stop(); } catch { /* ignore */ } rec.stop(); r.dispose(); rej(new Aborted()); return; }
      const t = t0 + (performance.now() - begin) / 1000;
      if (t >= t1) { res(); return; }
      r.sync(p, t, true);
      r.draw(ctx, p, t);
      o.onProgress?.((t - t0) / (t1 - t0), t1 - t, 'Recording in real time');
      requestAnimationFrame(loop);
    };
    loop();
  });
  try { src?.stop(); } catch { /* ignore */ }
  rec.stop();
  await done;
  r.dispose();
  return new Blob(chunks, { type: mime.split(';')[0] || 'video/webm' });
}
