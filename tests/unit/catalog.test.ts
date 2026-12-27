import { describe, it, expect } from 'vitest';
import { TRANSITIONS, EFFECTS, FILTERS, FILTER_CATEGORIES, TEXT_ANIMS, SPEED_PRESETS, sizeFor, buildFx } from '../../src/lib/presets';
import { parseSubtitles, toSRT, toVTT } from '../../src/lib/subtitles';
import { parseCube } from '../../src/lib/glfx';
import { neutralAdjust } from '../../src/lib/types';

describe('catalog meets spec counts', () => {
  it('has at least 30 transitions and 30 effects', () => { expect(TRANSITIONS.length).toBeGreaterThanOrEqual(30); expect(EFFECTS.length).toBeGreaterThanOrEqual(30); });
  it('every filter category has filters', () => { expect(FILTER_CATEGORIES).toHaveLength(16); for (const c of FILTER_CATEGORIES) expect(FILTERS.some((f) => f.cat === c)).toBe(true); });
  it('has all 13 text animations (incl. none) and 7 speed presets', () => { expect(TEXT_ANIMS.length).toBeGreaterThanOrEqual(13); expect(SPEED_PRESETS).toHaveLength(7); });
  it('computes even sizes for aspect ratios', () => {
    expect(sizeFor(9, 16, 2160)).toEqual({ w: 2160, h: 3840 });
    expect(sizeFor(16, 9, 2160)).toEqual({ w: 3840, h: 2160 });
    expect(sizeFor(21, 9, 1080).w % 2).toBe(0);
  });
  it('builds shader params from filter + effects', () => {
    const p = buildFx(neutralAdjust(), 'bw-classic', 100, [{ id: 'grain', intensity: 100 }], undefined, undefined, 0);
    expect(p.bw).toBe(1); expect(p.grain).toBeGreaterThan(0);
  });
});

describe('subtitles', () => {
  const srt = '1\n00:00:01,000 --> 00:00:02,500\nHello\n\n2\n00:00:03,000 --> 00:00:04,000\nApa khabar\n';
  it('parses SRT and round-trips', () => {
    const s = parseSubtitles(srt);
    expect(s).toHaveLength(2);
    expect(s[0].start).toBe(1); expect(s[0].end).toBe(2.5); expect(s[1].text).toBe('Apa khabar');
    expect(parseSubtitles(toSRT(s)).map((x) => x.text)).toEqual(['Hello', 'Apa khabar']);
    expect(toVTT(s).startsWith('WEBVTT')).toBe(true);
    expect(parseSubtitles(toVTT(s))[0].end).toBe(2.5);
  });
  it('rejects garbage', () => { expect(() => parseSubtitles('nonsense')).toThrow(); });
});

describe('LUT', () => {
  it('parses a 2x2x2 cube', () => {
    const txt = 'LUT_3D_SIZE 2\n' + Array.from({ length: 8 }, (_, i) => `${i & 1} ${(i >> 1) & 1} ${(i >> 2) & 1}`).join('\n');
    expect(parseCube(txt).size).toBe(2);
  });
  it('rejects incomplete cube', () => { expect(() => parseCube('LUT_3D_SIZE 4\n0 0 0')).toThrow(); });
});
