import { describe, it, expect } from 'vitest';
import { GifEncoder, buildPalette } from '../../src/lib/gif';
import { cutsFromBeats } from '../../src/lib/beats';

describe('gif encoder', () => {
  it('writes a valid GIF89a header and trailer', async () => {
    const px = new Uint8ClampedArray(4 * 4 * 4).map((_, i) => (i % 4 === 3 ? 255 : (i * 37) % 256));
    const enc = new GifEncoder(4, 4, buildPalette([px]));
    enc.addFrame(px, 100); enc.addFrame(px, 100);
    const b = new Uint8Array(await enc.finish().arrayBuffer());
    expect(String.fromCharCode(...b.slice(0, 6))).toBe('GIF89a');
    expect(b[b.length - 1]).toBe(0x3b);
  });
});
describe('beats', () => {
  it('builds cut lengths from beats respecting minimum length', () => {
    expect(cutsFromBeats([0.5, 1, 1.6, 3, 4.5], 3, 1, 2)).toEqual([1, 2, 1.5]);
    expect(cutsFromBeats([], 2, 1, 2.5)).toEqual([2.5, 2.5]);
  });
});
