import { describe, it, expect } from 'vitest';
import { layoutMain, clipDuration, splitClipAt, sourceTime, projectDuration, interp, applySpeedCurve, splitAudioAt, snap, newClip, newAudio, splitOverlayAt, freezeAt, removeSpeedCurve, duckFactor } from '../../src/lib/timeline';
import { blankVideoProject } from '../../src/lib/projects';
import { newText } from '../../src/editor/panels';
import type { MediaMeta } from '../../src/lib/types';

const vid = (id: string, d: number): MediaMeta => ({ id, name: id, kind: 'video', mime: 'video/mp4', size: 1, width: 1920, height: 1080, duration: d, hasAudio: true });

describe('timeline', () => {
  it('lays out main clips back to back', () => {
    const p = blankVideoProject();
    p.clips = [newClip(vid('a', 4)), newClip(vid('b', 3))];
    const l = layoutMain(p.clips);
    expect(l.map((x) => [x.start, x.end])).toEqual([[0, 4], [4, 7]]);
    expect(projectDuration(p)).toBe(7);
  });
  it('transitions overlap the previous clip', () => {
    const p = blankVideoProject();
    p.clips = [newClip(vid('a', 4)), newClip(vid('b', 3))];
    p.clips[1].transitionIn = { type: 'fade', duration: 1, intensity: 50 };
    expect(projectDuration(p)).toBe(6);
  });
  it('speed changes duration', () => {
    const c = newClip(vid('a', 4)); c.speed = 2;
    expect(clipDuration(c)).toBe(2);
    c.speed = 0.1;
    expect(clipDuration(c)).toBeCloseTo(40);
  });
  it('splits a clip into two that keep total duration and source continuity', () => {
    const p = blankVideoProject();
    p.clips = [newClip(vid('a', 10))];
    p.clips[0].speed = 2;
    const parts = splitClipAt(p, p.clips[0].id, 2);
    expect(parts).toHaveLength(2);
    expect(parts[0].out).toBeCloseTo(4);
    expect(parts[1].in).toBeCloseTo(4);
    expect(clipDuration(parts[0]) + clipDuration(parts[1])).toBeCloseTo(5);
  });
  it('maps reverse clips to source time backwards', () => {
    const c = newClip(vid('a', 10)); c.reverse = true;
    expect(sourceTime(c, 0)).toBe(10);
    expect(sourceTime(c, 3)).toBe(7);
  });
  it('freeze frame always shows one source time', () => {
    const c = newClip(vid('a', 10)); c.freeze = 4.2; c.in = 0; c.out = 2;
    expect(sourceTime(c, 1.5)).toBe(4.2);
    expect(clipDuration(c)).toBe(2);
  });
  it('interpolates keyframes with easing', () => {
    const k = [{ t: 0, x: 0 }, { t: 2, x: 1 }];
    expect(interp(k, -1, 'x', 0.5)).toBe(0);
    expect(interp(k, 1, 'x', 0.5)).toBeCloseTo(0.5);
    expect(interp(k, 3, 'x', 0.5)).toBe(1);
    expect(interp([], 1, 'x', 0.5)).toBe(0.5);
  });
  it('speed curve splits into segments covering the whole source', () => {
    const c = newClip(vid('a', 8));
    const out = applySpeedCurve([c], c.id, [1, 0.5, 2, 1]);
    expect(out).toHaveLength(4);
    expect(out[0].in).toBe(0); expect(out[3].out).toBe(8);
    expect(out.map(clipDuration).reduce((a, b) => a + b)).toBeCloseTo(2 + 4 + 1 + 2);
  });
  it('splits audio', () => {
    const a = newAudio(vid('m', 10), 5);
    const r = splitAudioAt([a], a.id, 8);
    expect(r).toHaveLength(2);
    expect(r[1].start).toBe(8); expect(r[1].in).toBe(3);
  });
  it('snaps to nearby points', () => {
    expect(snap(4.05, [0, 4, 7], 0.1)).toBe(4);
    expect(snap(4.5, [0, 4, 7], 0.1)).toBe(4.5);
  });
});

describe('split, speed curve and freeze keep the edits right', () => {
  const setup = () => {
    const p = blankVideoProject();
    const c = newClip(vid('a', 10));
    c.keyframes = [{ t: 0, x: 0 }, { t: 10, x: 1 }];
    c.effects = [{ id: 'shake', intensity: 50, from: 3, to: 6 }];
    c.anim = { in: { id: 'fade', dur: 0.5 }, out: { id: 'zoom', dur: 0.5 } };
    c.fadeIn = 1; c.fadeOut = 1;
    p.clips = [c];
    return { p, c };
  };
  it('the halves of a split clip do not share settings', () => {
    const { p, c } = setup();
    const [a, b] = structuredClone(splitClipAt(p, c.id, 4));
    a.adjust.brightness = 80; a.transform.scale = 2;
    expect(b.adjust.brightness).toBe(0); expect(b.transform.scale).toBe(1);
  });
  it('motion, effect times, animations and fades continue at the cut', () => {
    const { p, c } = setup();
    const [a, b] = splitClipAt(p, c.id, 4);
    expect(interp(a.keyframes, 4, 'x', 0)).toBeCloseTo(0.4, 1);
    expect(interp(b.keyframes, 0, 'x', 0)).toBeCloseTo(interp(a.keyframes, 4, 'x', 0));
    expect(interp(b.keyframes, 6, 'x', 0)).toBeCloseTo(1);
    expect([a.effects[0].from, a.effects[0].to]).toEqual([3, 4]);
    expect([b.effects[0].from, b.effects[0].to]).toEqual([0, 2]);
    expect([a.anim?.in?.id, a.anim?.out, b.anim?.in, b.anim?.out?.id]).toEqual(['fade', undefined, undefined, 'zoom']);
    expect([a.fadeIn, a.fadeOut, b.fadeIn, b.fadeOut]).toEqual([1, 0, 0, 1]);
  });
  it('a second speed curve replaces the first, and removing it restores the clip', () => {
    const { c } = setup();
    const one = applySpeedCurve([c], c.id, [2, 0.5, 2, 0.5]);
    const two = applySpeedCurve(one, one[2].id, [1, 0.25]);
    expect(two).toHaveLength(2);
    const back = removeSpeedCurve(two, two[1].id);
    expect(back).toHaveLength(1);
    expect([back[0].in, back[0].out, back[0].speed, back[0].keyframes, back[0].anim]).toEqual([0, 10, 1, c.keyframes, c.anim]);
  });
  it('freeze goes inside the clip, or before/after it at the edges', () => {
    const { p, c } = setup();
    expect(freezeAt(p, c.id, 4).map((x) => x.freeze)).toEqual([undefined, 4, undefined]);
    expect(freezeAt(p, c.id, 0).map((x) => x.freeze)).toEqual([0, undefined]);
    expect(freezeAt(p, c.id, 10).map((x) => x.freeze === undefined)).toEqual([true, false]);
  });
  it('a split text does not repeat its animation at the cut', () => {
    const o = { ...newText(0), duration: 4, animIn: 'pop', animOut: 'fade' };
    const [a, b] = splitOverlayAt([o], o.id, 2);
    expect([a.animIn, a.animOut, b.animIn, b.animOut, b.start, b.duration]).toEqual(['pop', 'none', 'none', 'fade', 2, 2]);
  });
  it('ducking stays low across overlapping voices', () => {
    const v: [number, number][] = [[1, 3], [2, 5]];
    expect([0, 1, 2.9, 3.1, 5, 6].map((t) => duckFactor(v, t))).toEqual([1, 0.25, 0.25, 0.25, 0.25, 1]);
  });
});
