// Offline audio mix of the whole project (clip audio + music/voice tracks) with Web Audio.
import type { VideoProject } from './types';
import { clipDuration, layoutMain, audioDuration, duckFactor } from './timeline';
import { mediaBlob as getMediaBlob } from './media';

export const SAMPLE_RATE = 48000;
const cache = new Map<string, AudioBuffer | null>();

/** Decoded sound is big (about 23 MB per minute): let it go after an export so phones do not run out of memory. */
export function clearDecodedAudio() { cache.clear(); }

/** Decode a media item's audio track (null if it has none or the browser cannot decode it). */
export async function decodeMedia(mediaId: string): Promise<AudioBuffer | null> {
  if (cache.has(mediaId)) return cache.get(mediaId)!;
  const blob = await getMediaBlob(mediaId);
  if (!blob) return null;
  let buf: AudioBuffer | null = null;
  try {
    const ctx = new OfflineAudioContext(2, 1, SAMPLE_RATE);
    buf = await ctx.decodeAudioData(await blob.arrayBuffer());
  } catch { buf = null; }
  cache.set(mediaId, buf);
  return buf;
}

function reversed(ctx: BaseAudioContext, b: AudioBuffer, from: number, to: number) {
  const s0 = Math.floor(from * b.sampleRate), s1 = Math.min(b.length, Math.ceil(to * b.sampleRate));
  const out = ctx.createBuffer(b.numberOfChannels, Math.max(1, s1 - s0), b.sampleRate);
  for (let c = 0; c < b.numberOfChannels; c++) {
    const src = b.getChannelData(c), dst = out.getChannelData(c);
    for (let i = 0; i < dst.length; i++) dst[i] = src[s1 - 1 - i] ?? 0;
  }
  return out;
}

export interface MixOptions { normalize?: boolean }

/** Names of video files whose sound could not be read during the last mix (shown after export). */
export let lastMixUnreadable: string[] = [];

export async function mixProject(p: VideoProject, opts: MixOptions = {}): Promise<AudioBuffer | null> {
  const dur = Math.max(0.1, ...[0, ...layoutMain(p.clips).map((m) => m.end), ...p.audio.map((a) => a.start + audioDuration(a)), ...p.clips.filter((c) => c.lane === 'overlay').map((c) => c.start + clipDuration(c))]);
  const ctx = new OfflineAudioContext(2, Math.ceil(dur * SAMPLE_RATE), SAMPLE_RATE);
  let any = false;
  const voiceIntervals: [number, number][] = [];
  const unreadable = new Set<string>();

  const schedule = async (mediaId: string, at: number, srcIn: number, srcOut: number, speed: number, reverse: boolean, volume: number, fadeIn: number, fadeOut: number, pan: number) => {
    const buf = await decodeMedia(mediaId);
    if (!buf || volume <= 0) return false;
    const src = ctx.createBufferSource();
    const length = (srcOut - srcIn) / speed;
    if (fadeIn + fadeOut > length) { const k = length / (fadeIn + fadeOut); fadeIn *= k; fadeOut *= k; }
    if (reverse) { src.buffer = reversed(ctx, buf, srcIn, srcOut); } else { src.buffer = buf; }
    src.playbackRate.value = speed; // note: changes pitch, like tape speed
    const g = ctx.createGain();
    g.gain.setValueAtTime(fadeIn > 0 ? 0 : volume, at);
    if (fadeIn > 0) g.gain.linearRampToValueAtTime(volume, at + fadeIn);
    if (fadeOut > 0) { g.gain.setValueAtTime(volume, Math.max(at, at + length - fadeOut)); g.gain.linearRampToValueAtTime(0, at + length); }
    let node: AudioNode = g;
    if (pan) { const pn = ctx.createStereoPanner(); pn.pan.value = pan; g.connect(pn); node = pn; }
    src.connect(g);
    node.connect(ctx.destination);
    src.start(at, reverse ? 0 : srcIn, reverse ? srcOut - srcIn : srcOut - srcIn);
    src.stop(at + length);
    any = true;
    return true;
  };

  const mains = layoutMain(p.clips);
  for (const [i, m] of mains.entries()) {
    const c = m.clip;
    if (c.muted || c.freeze !== undefined) continue;
    const meta = p.media.find((x) => x.id === c.mediaId);
    if (meta?.kind !== 'video') continue;
    if (meta.hasAudio && c.volume > 0 && !(await decodeMedia(c.mediaId))) unreadable.add(meta.name);
    if (await schedule(c.mediaId, m.start, c.in, c.out, c.speed, c.reverse, c.volume, Math.max(c.fadeIn, m.trans), Math.max(c.fadeOut, mains[i + 1]?.trans ?? 0), 0)) voiceIntervals.push([m.start, m.end]);
  }
  for (const c of p.clips.filter((x) => x.lane === 'overlay')) {
    if (c.muted || c.freeze !== undefined) continue;
    const meta = p.media.find((x) => x.id === c.mediaId);
    if (meta?.kind !== 'video') continue;
    if (meta.hasAudio && c.volume > 0 && !(await decodeMedia(c.mediaId))) unreadable.add(meta.name);
    if (await schedule(c.mediaId, c.start, c.in, c.out, c.speed, c.reverse, c.volume, c.fadeIn, c.fadeOut, 0)) voiceIntervals.push([c.start, c.start + clipDuration(c)]);
  }
  // non-ducking audio tracks (e.g. voice-over) also count as "voice" for ducking
  for (const a of p.audio.filter((x) => !x.ducking)) {
    if (await schedule(a.mediaId, a.start, a.in, a.out, a.speed, false, a.volume, a.fadeIn, a.fadeOut, a.pan)) voiceIntervals.push([a.start, a.start + audioDuration(a)]);
  }
  for (const a of p.audio.filter((x) => x.ducking)) {
    const buf = await decodeMedia(a.mediaId);
    if (!buf) continue;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = a.speed;
    const g = ctx.createGain();
    const end = a.start + audioDuration(a);
    // the same gain the preview uses, sampled every 50 ms
    const gainAt = (t: number) => a.volume * duckFactor(voiceIntervals, t)
      * (a.fadeIn > 0 ? Math.min(1, (t - a.start) / a.fadeIn) : 1) * (a.fadeOut > 0 ? Math.min(1, Math.max(0, end - t) / a.fadeOut) : 1);
    let prev = gainAt(a.start);
    g.gain.setValueAtTime(prev, a.start);
    for (let t = a.start + 0.05, flat = true; t < end; t += 0.05) {
      const v = gainAt(t);
      if (v !== prev) { if (flat) g.gain.setValueAtTime(prev, t - 0.05); g.gain.linearRampToValueAtTime(v, t); flat = false; } else flat = true;
      prev = v;
    }
    const pn = ctx.createStereoPanner(); pn.pan.value = a.pan;
    src.connect(g).connect(pn).connect(ctx.destination);
    src.start(a.start, a.in, a.out - a.in);
    src.stop(end);
    any = true;
  }
  lastMixUnreadable = [...unreadable];
  if (!any) return null;
  const out = await ctx.startRendering();
  if (opts.normalize) normalize(out, 0.95);
  else softLimit(out);
  return out;
}

export function normalize(b: AudioBuffer, peak = 0.95) {
  let max = 0;
  for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) max = Math.max(max, Math.abs(d[i])); }
  if (max < 1e-4) return;
  const k = peak / max;
  for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] *= k; }
}

function softLimit(b: AudioBuffer) {
  for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) > 0.98) d[i] = Math.tanh(d[i]); }
}

/** 16-bit PCM WAV encoder. */
export function encodeWav(b: AudioBuffer): Blob {
  const ch = b.numberOfChannels, len = b.length, rate = b.sampleRate;
  const buf = new ArrayBuffer(44 + len * ch * 2);
  const v = new DataView(buf);
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + len * ch * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, len * ch * 2, true);
  const chans = Array.from({ length: ch }, (_, i) => b.getChannelData(i));
  let o = 44;
  for (let i = 0; i < len; i++) for (let c = 0; c < ch; c++) { const s = Math.max(-1, Math.min(1, chans[c][i])); v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2; }
  return new Blob([buf], { type: 'audio/wav' });
}
