// Pure timeline maths: layout, durations, splitting, keyframes. No DOM access.
import type { AudioClip, Clip, EffectRef, Keyframe, MediaMeta, Overlay, SpeedBase, VideoProject } from './types';
import { defaultTransform, neutralAdjust } from './types';
import { uidPure } from './uid';

export const MIN_CLIP = 0.1;

export function clipDuration(c: Clip): number {
  return Math.max(MIN_CLIP, (c.out - c.in) / (c.freeze !== undefined ? 1 : c.speed));
}

export interface Placed { clip: Clip; start: number; end: number; trans: number }

/** Main-lane clips play back to back; a transition overlaps the previous clip by its duration. */
export function layoutMain(clips: Clip[]): Placed[] {
  const out: Placed[] = [];
  let t = 0;
  for (const c of clips.filter((x) => x.lane === 'main')) {
    const d = clipDuration(c);
    const prev = out[out.length - 1];
    let trans = 0;
    if (prev && c.transitionIn && c.transitionIn.type !== 'none') {
      trans = Math.min(c.transitionIn.duration, d / 2, (prev.end - prev.start) / 2);
    }
    const start = Math.max(0, t - trans);
    out.push({ clip: c, start, end: start + d, trans });
    t = start + d;
  }
  return out;
}

export function projectDuration(p: Pick<VideoProject, 'clips' | 'overlays' | 'audio' | 'subtitles'>): number {
  let d = 0;
  const main = layoutMain(p.clips);
  if (main.length) d = main[main.length - 1].end;
  for (const c of p.clips) if (c.lane === 'overlay') d = Math.max(d, c.start + clipDuration(c));
  for (const o of p.overlays) d = Math.max(d, o.start + o.duration);
  for (const a of p.audio) d = Math.max(d, a.start + audioDuration(a));
  for (const s of p.subtitles) d = Math.max(d, s.end);
  return d;
}

export function audioDuration(a: AudioClip) { return Math.max(MIN_CLIP, (a.out - a.in) / a.speed); }

/** Map a time local to the clip (0..duration) to a time in the source media. */
export function sourceTime(c: Clip, local: number): number {
  if (c.freeze !== undefined) return c.freeze;
  const span = c.out - c.in;
  const s = Math.min(span, Math.max(0, local * c.speed));
  return c.reverse ? c.out - s : c.in + s;
}

/** All visual clips active at time t, bottom to top, with their local times. */
export function activeClips(p: VideoProject, t: number) {
  const res: { clip: Clip; local: number; start: number; end: number; trans: number; role: 'main' | 'incoming' | 'overlay' }[] = [];
  const main = layoutMain(p.clips);
  for (let i = 0; i < main.length; i++) {
    const m = main[i];
    if (t >= m.start && t < m.end) {
      res.push({ clip: m.clip, local: t - m.start, start: m.start, end: m.end, trans: m.trans, role: 'main' });
    }
  }
  // an active pair during a transition: the later clip is the incoming one
  if (res.length === 2) res[1].role = 'incoming';
  if (res.length > 2) res.splice(0, res.length - 2);
  const over = p.clips.filter((c) => c.lane === 'overlay').sort((a, b) => a.layer - b.layer);
  for (const c of over) {
    const d = clipDuration(c);
    if (t >= c.start && t < c.start + d) res.push({ clip: c, local: t - c.start, start: c.start, end: c.start + d, trans: 0, role: 'overlay' });
  }
  return res;
}

export function newClip(m: MediaMeta, lane: 'main' | 'overlay' = 'main', imageDuration = 3): Clip {
  return {
    id: uidPure(), mediaId: m.id, lane, start: 0, layer: 0, in: 0,
    out: m.kind === 'image' ? imageDuration : m.duration,
    speed: 1, reverse: false, volume: 1, muted: false, fadeIn: 0, fadeOut: 0, fit: lane === 'main' ? 'fit' : 'fit',
    transform: lane === 'overlay' ? { ...defaultTransform(), scale: 0.4, x: 0.72, y: 0.28 } : defaultTransform(),
    keyframes: [], blend: 'source-over', adjust: neutralAdjust(), filterStrength: 100, effects: [], blurRegions: [],
  };
}

export function newAudio(m: MediaMeta, start = 0): AudioClip {
  return { id: uidPure(), mediaId: m.id, start, in: 0, out: m.duration, volume: 1, fadeIn: 0, fadeOut: 0, speed: 1, track: 0, ducking: false, pan: 0 };
}

/** Keyframes of the part t0..t1 of an item, re-based to start at 0 (times multiplied by k). The motion stays continuous at the cuts. */
export function sliceKeyframes<K extends { t: number }>(kfs: K[], t0: number, t1: number, k = 1): K[] {
  if (!kfs.length) return [];
  const props = [...new Set(kfs.flatMap((f) => Object.keys(f)))].filter((x) => x !== 't');
  const at = (t: number) => {
    const o: Record<string, number> = { t };
    for (const p of props) if (kfs.some((f) => (f as Record<string, unknown>)[p] !== undefined)) o[p] = interp(kfs as unknown as Keyframe[], t, p as 'x', 0);
    return o as unknown as K;
  };
  const eps = 1e-6;
  return [at(t0), ...kfs.filter((f) => f.t > t0 + eps && f.t < t1 - eps), at(t1)].map((f) => ({ ...f, t: (f.t - t0) * k }));
}

function sliceEffects(list: EffectRef[], t0: number, t1: number, k = 1): EffectRef[] {
  return list.filter((e) => (e.from ?? 0) < t1 && (e.to ?? Infinity) > t0).map((e) => ({
    ...e,
    from: e.from === undefined ? undefined : Math.max(0, e.from - t0) * k,
    to: e.to === undefined ? undefined : (Math.min(t1, e.to) - t0) * k,
  }));
}

/** Everything timed inside a clip, for its part t0..t1. In/out animations and fades stay only at the clip's real ends. */
function sliceTimed(c: Clip, t0: number, t1: number, k: number, first: boolean, last: boolean) {
  const anim = { ...(first && c.anim?.in ? { in: c.anim.in } : {}), ...(last && c.anim?.out ? { out: c.anim.out } : {}) };
  return {
    keyframes: sliceKeyframes(c.keyframes, t0, t1, k),
    effects: sliceEffects(c.effects, t0, t1, k),
    blurRegions: c.blurRegions.map((r) => ({ ...r, keyframes: sliceKeyframes(r.keyframes, t0, t1, k) })),
    anim: Object.keys(anim).length ? anim : undefined,
    fadeIn: first ? c.fadeIn : 0,
    fadeOut: last ? c.fadeOut : 0,
  };
}

/** Split a main or overlay clip at timeline time t. Returns new clips array (or the same if t is not inside). */
export function splitClipAt(p: VideoProject, clipId: string, t: number): Clip[] {
  const c = p.clips.find((x) => x.id === clipId);
  if (!c) return p.clips;
  let start = c.start;
  if (c.lane === 'main') start = layoutMain(p.clips).find((x) => x.clip.id === clipId)!.start;
  const local = t - start;
  const d = clipDuration(c);
  if (local < MIN_CLIP || local > d - MIN_CLIP) return p.clips;
  const srcSpan = local * (c.freeze !== undefined ? 1 : c.speed);
  const a: Clip = { ...c, ...sliceTimed(c, 0, local, 1, true, false), speedCurve: undefined };
  const b: Clip = { ...c, ...sliceTimed(c, local, d, 1, false, true), id: uidPure(), transitionIn: undefined, speedCurve: undefined };
  if (c.reverse) { a.in = c.out - srcSpan; b.out = c.out - srcSpan; }
  else { a.out = c.in + srcSpan; b.in = c.in + srcSpan; }
  if (c.freeze !== undefined) { a.in = 0; a.out = local; b.in = 0; b.out = d - local; }
  if (c.lane === 'overlay') b.start = t;
  const i = p.clips.indexOf(c);
  return [...p.clips.slice(0, i), structuredClone(a), structuredClone(b), ...p.clips.slice(i + 1)];
}

/** Split a text/sticker at timeline time t; the motion continues and the in/out animation is not repeated at the cut. */
export function splitOverlayAt(list: Overlay[], id: string, t: number): Overlay[] {
  const o = list.find((x) => x.id === id);
  if (!o || t <= o.start + MIN_CLIP || t >= o.start + o.duration - MIN_CLIP) return list;
  const local = t - o.start;
  const a: Overlay = { ...o, duration: local, animOut: 'none', keyframes: sliceKeyframes(o.keyframes, 0, local) };
  const b: Overlay = { ...o, id: uidPure(), start: t, duration: o.duration - local, animIn: 'none', keyframes: sliceKeyframes(o.keyframes, local, o.duration) };
  const i = list.indexOf(o);
  return [...list.slice(0, i), structuredClone(a), structuredClone(b), ...list.slice(i + 1)];
}

/** Insert a still of `dur` seconds at timeline time t of a clip (before, inside or after it when t is at an edge). */
export function freezeAt(p: VideoProject, clipId: string, t: number, dur = 2): Clip[] {
  const c = p.clips.find((x) => x.id === clipId);
  if (!c) return p.clips;
  const start = c.lane === 'main' ? layoutMain(p.clips).find((x) => x.clip.id === clipId)!.start : c.start;
  const d = clipDuration(c), local = Math.max(0, Math.min(d, t - start));
  const tf = { ...c.transform };
  for (const k of ['x', 'y', 'scale', 'rotation', 'opacity'] as const) tf[k] = interp(c.keyframes, local, k, tf[k]);
  const src = c.freeze ?? Math.max(c.in, Math.min(c.out - 0.01, sourceTime(c, local)));
  const still: Clip = { ...c, id: uidPure(), freeze: src, in: 0, out: dur, speed: 1, transform: tf, keyframes: [], anim: undefined, transitionIn: undefined, speedCurve: undefined, start: start + local };
  const clips = splitClipAt(p, clipId, start + local);
  const i = clips.findIndex((x) => x.id === clipId);
  const before = clips.length === p.clips.length && local < d / 2; // too close to the start to split
  const out = [...clips.slice(0, before ? i : i + 1), still, ...clips.slice(before ? i : i + 1)];
  if (c.lane !== 'overlay') return out;
  return out.map((x) => (x !== still && x.lane === 'overlay' && x.layer === c.layer && x.start >= still.start - 1e-6 ? { ...x, start: x.start + dur } : x));
}

/** Times when someone is heard (clips with sound, voice-over): music with "ducking" gets quieter there. */
export function voiceIntervals(p: VideoProject): [number, number][] {
  const heard = (c: Clip) => { const m = p.media.find((x) => x.id === c.mediaId); return m?.kind === 'video' && m.hasAudio && !c.muted && c.volume > 0 && c.freeze === undefined; };
  return [
    ...layoutMain(p.clips).filter((m) => heard(m.clip)).map((m): [number, number] => [m.start, m.end]),
    ...p.clips.filter((c) => c.lane === 'overlay' && heard(c)).map((c): [number, number] => [c.start, c.start + clipDuration(c)]),
    ...p.audio.filter((a) => !a.ducking && a.volume > 0).map((a): [number, number] => [a.start, a.start + audioDuration(a)]),
  ];
}
/** Ducking factor at time t: 1 normally, 0.25 under a voice, with 0.3 s ramps. Used by the preview and the export. */
export function duckFactor(voices: [number, number][], t: number) {
  let f = 1;
  for (const [s, e] of voices) { const away = t < s ? s - t : t > e ? t - e : 0; f = Math.min(f, 0.25 + 0.75 * Math.min(1, away / 0.3)); }
  return f;
}

export function splitAudioAt(list: AudioClip[], id: string, t: number): AudioClip[] {
  const a = list.find((x) => x.id === id);
  if (!a) return list;
  const local = t - a.start;
  if (local < MIN_CLIP || local > audioDuration(a) - MIN_CLIP) return list;
  const cut = a.in + local * a.speed;
  const left = { ...a, out: cut, fadeOut: 0 };
  const right = { ...a, id: uidPure(), in: cut, start: t, fadeIn: 0 };
  const i = list.indexOf(a);
  return [...list.slice(0, i), left, right, ...list.slice(i + 1)];
}

/** Linear keyframe interpolation for one property, falling back to the base value. */
export function interp(kfs: Keyframe[], t: number, prop: keyof Omit<Keyframe, 't'>, base: number): number {
  const ks = kfs.filter((k) => k[prop] !== undefined).sort((a, b) => a.t - b.t);
  if (!ks.length) return base;
  if (t <= ks[0].t) return ks[0][prop]!;
  if (t >= ks[ks.length - 1].t) return ks[ks.length - 1][prop]!;
  for (let i = 0; i < ks.length - 1; i++) {
    const a = ks[i], b = ks[i + 1];
    if (t >= a.t && t <= b.t) {
      const u = (t - a.t) / (b.t - a.t || 1);
      const e = u * u * (3 - 2 * u); // smoothstep easing
      return a[prop]! + (b[prop]! - a[prop]!) * e;
    }
  }
  return base;
}

/** Undo a speed curve: joins its parts back into the original clip (only if all of them are still there, side by side). */
export function removeSpeedCurve(clips: Clip[], clipId: string): Clip[] {
  const c = clips.find((x) => x.id === clipId), sc = c?.speedCurve;
  if (!c || !sc) return clips;
  const parts = clips.filter((x) => x.speedCurve?.group === sc.group);
  const i = clips.indexOf(parts[0]);
  const together = parts.every((x, n) => clips[i + n] === x);
  const span = parts.reduce((a, x) => a + x.out - x.in, 0);
  if (!together || Math.abs(span - (sc.base.out - sc.base.in)) > 1e-3) return clips;
  return [...clips.slice(0, i), { ...c, ...sc.base, start: parts[0].start, transitionIn: parts[0].transitionIn, speedCurve: undefined }, ...clips.slice(i + parts.length)];
}

/** Split a clip into parts with different speeds (speed ramp). A curve chosen before is replaced, not cut up again. */
export function applySpeedCurve(clips: Clip[], clipId: string, curve: number[]): Clip[] {
  clips = removeSpeedCurve(clips, clipId);
  const c = clips.find((x) => x.id === clipId);
  if (!c || c.freeze !== undefined) return clips;
  const span = (c.out - c.in) / curve.length, step = clipDuration(c) / curve.length;
  const base: SpeedBase = { in: c.in, out: c.out, speed: c.speed, keyframes: c.keyframes, effects: c.effects, anim: c.anim, fadeIn: c.fadeIn, fadeOut: c.fadeOut, blurRegions: c.blurRegions, transitionIn: c.transitionIn, start: c.start };
  const group = uidPure(), last = curve.length - 1;
  const parts: Clip[] = curve.map((s, i) => ({
    ...c,
    ...sliceTimed(c, step * i, step * (i + 1), c.speed / s, i === 0, i === last),
    id: i === 0 ? c.id : uidPure(),
    in: c.reverse ? c.out - span * (i + 1) : c.in + span * i,
    out: c.reverse ? c.out - span * i : c.in + span * (i + 1),
    speed: s,
    transitionIn: i === 0 ? c.transitionIn : undefined,
    speedCurve: { group, base },
    start: c.start,
  }));
  if (c.lane === 'overlay') { let t = c.start; for (const p of parts) { p.start = t; t += clipDuration(p); } }
  const i = clips.indexOf(c);
  return [...clips.slice(0, i), ...parts.map((x) => structuredClone(x)), ...clips.slice(i + 1)];
}

export function overlayActive(o: Overlay, t: number) { return t >= o.start && t < o.start + o.duration; }

export function snap(t: number, points: number[], tolerance: number) {
  let best = t, bd = tolerance;
  for (const p of points) { const d = Math.abs(p - t); if (d < bd) { bd = d; best = p; } }
  return best;
}

export function snapPoints(p: VideoProject, playhead: number): number[] {
  const pts = [0, playhead];
  for (const m of layoutMain(p.clips)) pts.push(m.start, m.end);
  for (const c of p.clips) if (c.lane === 'overlay') pts.push(c.start, c.start + clipDuration(c));
  for (const o of p.overlays) pts.push(o.start, o.start + o.duration);
  for (const a of p.audio) pts.push(a.start, a.start + audioDuration(a));
  return pts;
}
