// Original filter, effect, transition, animation and speed presets.
import type { Adjust, ChromaKey, CropRect, EffectRef } from './types';
import { hexToRgb01, neutralFx, type FxParams } from './glfx';

type FxPart = Partial<Omit<FxParams, 'key' | 'crop'>>;

export interface FilterPreset { id: string; name: string; cat: string; fx: FxPart }

const F = (cat: string, id: string, name: string, fx: FxPart): FilterPreset => ({ id, name, cat, fx });

export const FILTER_CATEGORIES = ['Cinematic', 'Portrait', 'Beauty', 'Food', 'Travel', 'Nature', 'Black and White', 'Warm', 'Cool', 'Vintage', 'Retro', 'Wedding', 'Night', 'HDR Style', 'Professional', 'Landscape'];

export const FILTERS: FilterPreset[] = [
  F('Cinematic', 'cine-teal', 'Teal Night', { teal: 0.9, contrast: 12, sat: -8, vig: 30 }),
  F('Cinematic', 'cine-blockbuster', 'Blockbuster', { teal: 0.6, contrast: 22, expo: -6, vig: 40, sharp: 10 }),
  F('Cinematic', 'cine-matte', 'Matte Film', { fade: 35, contrast: -8, sat: -15, temp: 6 }),
  F('Portrait', 'por-soft', 'Soft Skin', { bright: 4, contrast: -6, temp: 8, sat: -4, glow: 0.15 }),
  F('Portrait', 'por-clean', 'Clean', { expo: 6, high: -10, shad: 10, vib: 12 }),
  F('Beauty', 'bea-rose', 'Rose', { temp: 6, tint: -8, bright: 6, sat: 6, glow: 0.2 }),
  F('Beauty', 'bea-porcelain', 'Porcelain', { bright: 10, contrast: -10, sat: -12, glow: 0.25 }),
  F('Food', 'food-fresh', 'Fresh', { sat: 22, vib: 18, temp: 8, sharp: 12 }),
  F('Food', 'food-bistro', 'Bistro', { temp: 18, contrast: 10, sat: 10, vig: 25 }),
  F('Travel', 'trv-sunny', 'Sunny Day', { temp: 14, vib: 25, high: -8, shad: 10 }),
  F('Travel', 'trv-azure', 'Azure', { temp: -12, vib: 20, contrast: 8 }),
  F('Nature', 'nat-green', 'Evergreen', { hue: -6, sat: 18, vib: 15, shad: 8 }),
  F('Nature', 'nat-forest', 'Deep Forest', { contrast: 14, sat: 6, temp: -4, vig: 20 }),
  F('Black and White', 'bw-classic', 'Classic B&W', { bw: 1, contrast: 18 }),
  F('Black and White', 'bw-noir', 'Noir', { bw: 1, contrast: 40, expo: -8, vig: 45, grain: 18 }),
  F('Black and White', 'bw-silver', 'Silver', { bw: 1, contrast: -6, fade: 18 }),
  F('Warm', 'warm-golden', 'Golden Hour', { temp: 30, sat: 10, high: -6 }),
  F('Warm', 'warm-amber', 'Amber', { temp: 22, tint: 6, contrast: 6 }),
  F('Cool', 'cool-frost', 'Frost', { temp: -28, sat: -6, bright: 4 }),
  F('Cool', 'cool-arctic', 'Arctic', { temp: -18, tint: -6, contrast: 10, vib: 10 }),
  F('Vintage', 'vin-sepia', 'Sepia', { sepia: 0.85, fade: 15, vig: 30 }),
  F('Vintage', 'vin-faded', 'Faded Memory', { fade: 40, sat: -25, temp: 12, grain: 15 }),
  F('Retro', 'ret-70s', '70s', { temp: 20, tint: 10, fade: 20, sat: -10, grain: 20 }),
  F('Retro', 'ret-polar', 'Instant Film', { fade: 28, temp: 10, contrast: -10, hue: 6, vig: 25 }),
  F('Wedding', 'wed-ivory', 'Ivory', { bright: 8, temp: 8, sat: -10, glow: 0.2, fade: 10 }),
  F('Wedding', 'wed-blush', 'Blush', { tint: -10, temp: 6, bright: 6, glow: 0.15 }),
  F('Night', 'nig-neon', 'Neon City', { contrast: 18, sat: 30, temp: -10, tint: -12 }),
  F('Night', 'nig-lift', 'Night Lift', { shad: 30, expo: 10, sharp: 8, grain: 6 }),
  F('HDR Style', 'hdr-pop', 'HDR Pop', { clar: 40, shad: 30, high: -30, vib: 25 }),
  F('HDR Style', 'hdr-drama', 'Drama', { clar: 55, contrast: 20, sat: -10, vig: 35 }),
  F('Professional', 'pro-neutral', 'Neutral Pro', { contrast: 8, vib: 8, sharp: 8 }),
  F('Professional', 'pro-log', 'Log to Rec', { contrast: 35, sat: 25 }),
  F('Landscape', 'lan-vivid', 'Vivid Land', { sat: 20, vib: 25, clar: 20, high: -10 }),
  F('Landscape', 'lan-mist', 'Mist', { fade: 25, contrast: -12, temp: -6, bright: 6 }),
];

// ---- effects (shader-based parts + 2D overlay parts drawn by effects2d)
export interface EffectPreset { id: string; name: string; shader?: (k: number, t: number) => FxPart; overlay?: string; transformShake?: boolean }

export const EFFECTS: EffectPreset[] = [
  { id: 'cinematic', name: 'Cinematic', shader: (k) => ({ teal: 0.8 * k, contrast: 15 * k, vig: 30 * k }), overlay: 'letterbox' },
  { id: 'vhs', name: 'VHS Retro', shader: (k) => ({ rgb: 0.25 * k, scan: k, grain: 25 * k, sat: -15 * k, blur: 6 * k }), overlay: 'vhs' },
  { id: 'glitch', name: 'Glitch', shader: (k) => ({ glitch: k, rgb: 0.5 * k }) },
  { id: 'neon', name: 'Neon Glow', shader: (k) => ({ glow: 0.8 * k, sat: 40 * k, contrast: 15 * k }) },
  { id: 'motionblur', name: 'Motion Blur', shader: (k) => ({ dir: k }) },
  { id: 'shake', name: 'Camera Shake', transformShake: true },
  { id: 'rgbsplit', name: 'RGB Split', shader: (k) => ({ rgb: k }) },
  { id: 'grain', name: 'Film Grain', shader: (k) => ({ grain: 45 * k }) },
  { id: 'sparkle', name: 'Sparkle', overlay: 'sparkle' },
  { id: 'rain', name: 'Rain', overlay: 'rain', shader: (k) => ({ expo: -10 * k, temp: -10 * k }) },
  { id: 'snow', name: 'Snow', overlay: 'snow', shader: (k) => ({ temp: -12 * k, bright: 4 * k }) },
  { id: 'fire', name: 'Fire', overlay: 'fire', shader: (k) => ({ temp: 20 * k }) },
  { id: 'smoke', name: 'Smoke', overlay: 'smoke' },
  { id: 'lightning', name: 'Lightning', overlay: 'lightning' },
  { id: 'bokeh', name: 'Bokeh', overlay: 'bokeh' },
  { id: 'lightleak', name: 'Light Leak', overlay: 'lightleak' },
  { id: 'vintage', name: 'Vintage', shader: (k) => ({ sepia: 0.6 * k, fade: 20 * k, vig: 35 * k }) },
  { id: 'oldfilm', name: 'Old Film', shader: (k) => ({ bw: k, grain: 40 * k, vig: 50 * k, fade: 15 * k }), overlay: 'scratches' },
  { id: 'dreamy', name: 'Dreamy', shader: (k) => ({ glow: 0.6 * k, bright: 8 * k, sat: -10 * k, blur: 6 * k }) },
  { id: 'mirror', name: 'Mirror', shader: () => ({ mirror: 1 }) },
  { id: 'fisheye', name: 'Fisheye', shader: (k) => ({ fish: k }) },
  { id: 'pixelate', name: 'Pixelate', shader: (k) => ({ pix: 0.002 + k * 0.05 }) },
  { id: 'mosaic', name: 'Mosaic', shader: (k) => ({ pix: 0.02 + k * 0.1, poster: 0.3 * k }) },
  { id: 'lensflare', name: 'Lens Flare', overlay: 'lensflare' },
  { id: 'doubleexp', name: 'Double Exposure', overlay: 'doubleexp' },
  { id: 'bw', name: 'Black and White', shader: (k) => ({ bw: k }) },
  { id: 'comic', name: 'Comic Style', shader: (k) => ({ poster: 0.75 * k, edge: 0.6 * k, sat: 35 * k }) },
  { id: 'sketch', name: 'Sketch', shader: (k) => ({ edge: k, bw: k, bright: 10 * k }) },
  { id: 'cartoon', name: 'Cartoon Style', shader: (k) => ({ poster: 0.85 * k, sat: 30 * k, blur: 4 * k, edge: 0.3 * k }) },
  { id: 'softglow', name: 'Soft Glow', shader: (k) => ({ glow: 0.5 * k, bright: 4 * k }) },
];

/** Combine adjustments, a filter preset, effects, chroma key and crop into shader params. */
export function buildFx(adj: Adjust, filterId: string | undefined, strength: number, effects: EffectRef[], chroma: ChromaKey | undefined, crop: CropRect | undefined, t: number): FxParams {
  const p = neutralFx();
  p.bright = adj.brightness; p.contrast = adj.contrast; p.sat = adj.saturation; p.expo = adj.exposure;
  p.high = adj.highlights; p.shad = adj.shadows; p.temp = adj.temperature; p.tint = adj.tint; p.vib = adj.vibrance;
  p.fade = adj.fade; p.vig = adj.vignette; p.grain = adj.grain; p.sharp = adj.sharpen; p.clar = adj.clarity;
  p.hue = adj.hue; p.blur = adj.blur; p.denoise = (adj.denoise ?? 0) / 100;
  const add = (part: FxPart, k: number) => {
    for (const [key, v] of Object.entries(part)) (p as any)[key] = ((p as any)[key] ?? 0) + (v as number) * k;
  };
  if (filterId?.startsWith('lut:')) p.lutAmt = strength / 100;
  else if (filterId) {
    const f = FILTERS.find((x) => x.id === filterId);
    if (f) add(f.fx, strength / 100);
  }
  for (const e of effects) {
    const def = EFFECTS.find((x) => x.id === e.id);
    if (def?.shader) add(def.shader(e.intensity / 100, t), 1);
  }
  for (const k of ['bw', 'sepia', 'poster', 'edge', 'glow', 'teal', 'mirror'] as const) p[k] = Math.min(1, p[k]);
  if (chroma?.enabled) { p.keyOn = 1; p.key = hexToRgb01(chroma.color); p.keySim = chroma.similarity / 100; p.keySmooth = chroma.smoothness / 100; }
  if (crop) p.crop = [crop.x, crop.y, crop.w, crop.h];
  return p;
}

// ---- transitions (implemented in render.ts)
export const TRANSITIONS: { id: string; name: string }[] = [
  ['fade', 'Fade'], ['dissolve', 'Dissolve'], ['zoomin', 'Zoom In'], ['zoomout', 'Zoom Out'], ['flash', 'Flash'],
  ['shake', 'Camera Shake'], ['slideleft', 'Slide Left'], ['slideright', 'Slide Right'], ['slideup', 'Slide Up'],
  ['slidedown', 'Slide Down'], ['swipe', 'Swipe'], ['spin', 'Spin'], ['glitch', 'Glitch'], ['blur', 'Blur'],
  ['lightleak', 'Light Leak'], ['filmburn', 'Film Burn'], ['cube', 'Cube'], ['flip', 'Flip'], ['wipe', 'Wipe'],
  ['cinematic', 'Cinematic'], ['bounce', 'Bounce'], ['circle', 'Circular Reveal'], ['ripple', 'Ripple'],
  ['pixelate', 'Pixelate'], ['stretch', 'Stretch'], ['motionblur', 'Motion Blur'], ['lenszoom', 'Lens Zoom'],
  ['colorflash', 'Color Flash'], ['split', 'Split Screen'], ['crosszoom', 'Cross Zoom'],
].map(([id, name]) => ({ id, name }));

export const TEXT_ANIMS: { id: string; name: string }[] = [
  ['none', 'None'], ['typewriter', 'Typewriter'], ['fade', 'Fade'], ['bounce', 'Bounce'], ['pop', 'Pop Up'],
  ['zoom', 'Zoom'], ['slide', 'Slide'], ['glitch', 'Glitch'], ['neon', 'Neon Flicker'], ['karaoke', 'Karaoke'],
  ['word', 'Word by Word'], ['letter', 'Letter by Letter'], ['cinematic', 'Cinematic Title'],
].map(([id, name]) => ({ id, name }));

/** Clip in/out animations (video and photo clips). */
export const CLIP_ANIMS: { id: string; name: string }[] = [
  ['none', 'None'], ['fade', 'Fade'], ['zoomin', 'Zoom In'], ['zoomout', 'Zoom Out'], ['slideleft', 'Slide Left'], ['slideright', 'Slide Right'],
  ['slideup', 'Slide Up'], ['slidedown', 'Slide Down'], ['spin', 'Spin'], ['pop', 'Pop'], ['blur', 'Blur'], ['swing', 'Swing'], ['shake', 'Shake'],
].map(([id, name]) => ({ id, name }));
export const MASK_SHAPES: { id: 'circle' | 'rect' | 'heart' | 'star' | 'line'; name: string }[] = [
  { id: 'circle', name: 'Circle' }, { id: 'rect', name: 'Rectangle' }, { id: 'heart', name: 'Heart' }, { id: 'star', name: 'Star' }, { id: 'line', name: 'Split line' },
];

/** Speed presets are expressed as constant-speed segments the clip is split into. */
export const SPEED_PRESETS: { id: string; name: string; curve: number[] }[] = [
  { id: 'montage', name: 'Montage', curve: [2, 0.5, 2, 0.5] },
  { id: 'hero', name: 'Hero', curve: [1, 0.25, 0.25, 1] },
  { id: 'bullet', name: 'Bullet Time', curve: [2, 0.2, 0.2, 2] },
  { id: 'jumpcut', name: 'Jump Cut', curve: [4, 1, 4, 1] },
  { id: 'flashin', name: 'Flash In', curve: [4, 2, 1, 1] },
  { id: 'flashout', name: 'Flash Out', curve: [1, 1, 2, 4] },
  { id: 'cinematic', name: 'Cinematic', curve: [1, 0.5, 0.5, 0.5] },
];

export const ASPECTS: { id: string; name: string; w: number; h: number }[] = [
  { id: '9:16', name: '9:16 TikTok / Reels / Shorts', w: 9, h: 16 },
  { id: '16:9', name: '16:9 YouTube', w: 16, h: 9 },
  { id: '1:1', name: '1:1 Instagram', w: 1, h: 1 },
  { id: '4:5', name: '4:5 Facebook / Instagram', w: 4, h: 5 },
  { id: '3:4', name: '3:4 Portrait', w: 3, h: 4 },
  { id: '4:3', name: '4:3 Standard', w: 4, h: 3 },
  { id: '2:3', name: '2:3 Photography', w: 2, h: 3 },
  { id: '3:2', name: '3:2 Photography', w: 3, h: 2 },
  { id: '21:9', name: '21:9 Cinematic', w: 21, h: 9 },
];

/** Canvas size for an aspect ratio at a given short-side resolution (even numbers for encoders). */
export function sizeFor(aw: number, ah: number, short: number) {
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  return aw >= ah ? { w: even((short * aw) / ah), h: even(short) } : { w: even(short), h: even((short * ah) / aw) };
}
