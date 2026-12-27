// Original editable templates. A template is a recipe: it builds a normal project from the user's media,
// so everything (timing, text, music, effects) stays fully editable afterwards.
import type { MediaMeta, Overlay, PhotoLayer, PhotoProject, VideoProject, Clip } from './types';
import { blankVideoProject } from './projects';
import { newClip, newAudio } from './timeline';
import { sizeFor } from './presets';
import { newText } from '../editor/panels';
import { uid } from './db';
import { fitText } from './textFit';

export const TEMPLATE_CATEGORIES = ['Trending', 'Birthday', 'Wedding', 'Love', 'Family', 'Travel', 'Cinematic', 'Motivation', 'Business', 'Festival', 'Before and After', 'Photo Beat', 'News', 'Educational', 'Professional Introduction', 'Anniversary', 'Graduation', 'Sports', 'Memories', 'Product Promotion'];

interface TextSpec { text: string; at: number | 'end'; dur: number; y: number; size: number; style: Partial<Overlay> }

export interface VideoTemplate {
  id: string; name: string; cat: string; aspect: [number, number]; per: number; // seconds per photo / max per clip
  transitions: string[]; trDur: number; filter?: string; effects?: { id: string; intensity: number }[];
  kenBurns: boolean; beat: boolean; texts: TextSpec[]; colors: [string, string];
}

const T = (text: string, at: number | 'end', dur: number, y: number, size: number, style: Partial<Overlay> = {}): TextSpec => ({ text, at, dur, y, size, style });

export const VIDEO_TEMPLATES: VideoTemplate[] = [
  { id: 'v-trend', name: 'Quick Cuts', cat: 'Trending', aspect: [9, 16], per: 1.2, transitions: ['zoomin', 'flash', 'glitch'], trDur: 0.3, filter: 'nig-neon', kenBurns: true, beat: true, texts: [T('VIBES ✨', 0, 2, 0.45, 150, { glow: 40, color: '#ff2d95', animIn: 'pop' })], colors: ['#ff2d95', '#9d3bff'] },
  { id: 'v-bday', name: 'Happy Birthday', cat: 'Birthday', aspect: [9, 16], per: 2.5, transitions: ['dissolve', 'zoomout', 'circle'], trDur: 0.6, filter: 'bea-rose', effects: [{ id: 'sparkle', intensity: 70 }], kenBurns: true, beat: false, texts: [T('Happy Birthday!', 0, 3.5, 0.2, 130, { color: '#ffe14d', stroke: 8, strokeColor: '#ff3d7f', animIn: 'bounce', font: 'Trebuchet MS' }), T('🎂🎉', 0.5, 3, 0.8, 160, { kind: 'sticker', animIn: 'pop' })], colors: ['#ffe14d', '#ff3d7f'] },
  { id: 'v-wed', name: 'Forever Begins', cat: 'Wedding', aspect: [16, 9], per: 3.5, transitions: ['dissolve', 'fade', 'lightleak'], trDur: 1.2, filter: 'wed-ivory', effects: [{ id: 'softglow', intensity: 40 }], kenBurns: true, beat: false, texts: [T('Our Wedding Day', 0, 4, 0.5, 120, { font: 'Georgia', italic: true, animIn: 'cinematic', animOut: 'fade' }), T('Forever & Always', 'end', 3.5, 0.5, 100, { font: 'Georgia', italic: true, animIn: 'fade' })], colors: ['#ffffff', '#f6d7c3'] },
  { id: 'v-love', name: 'Sweet Moments', cat: 'Love', aspect: [9, 16], per: 2.2, transitions: ['dissolve', 'circle'], trDur: 0.7, filter: 'bea-rose', effects: [{ id: 'bokeh', intensity: 50 }], kenBurns: true, beat: false, texts: [T('You & Me ❤️', 0, 3, 0.75, 120, { color: '#ffffff', glow: 30, animIn: 'typewriter' })], colors: ['#ff3d7f', '#ffffff'] },
  { id: 'v-family', name: 'Family Time', cat: 'Family', aspect: [16, 9], per: 3, transitions: ['dissolve', 'slideleft', 'wipe'], trDur: 0.8, filter: 'warm-golden', kenBurns: true, beat: false, texts: [T('Family', 0, 3, 0.5, 160, { font: 'Georgia', animIn: 'fade', animOut: 'fade' })], colors: ['#ffffff', '#ffd27a'] },
  { id: 'v-travel', name: 'Wanderlust', cat: 'Travel', aspect: [9, 16], per: 1.8, transitions: ['slideleft', 'swipe', 'crosszoom', 'motionblur'], trDur: 0.4, filter: 'trv-sunny', kenBurns: true, beat: true, texts: [T('WANDERLUST', 0, 2.5, 0.5, 140, { letterSpacing: 20, animIn: 'cinematic' }), T('📍 Your destination', 0.8, 2.5, 0.85, 60, { bg: 'rgba(0,0,0,0.55)', animIn: 'slide' })], colors: ['#ffffff', '#ff2d95'] },
  { id: 'v-cine', name: 'Cinematic Story', cat: 'Cinematic', aspect: [21, 9], per: 4, transitions: ['fade', 'cinematic', 'dissolve'], trDur: 1, filter: 'cine-teal', effects: [{ id: 'cinematic', intensity: 80 }, { id: 'grain', intensity: 30 }], kenBurns: true, beat: false, texts: [T('A STORY', 0.5, 3.5, 0.5, 110, { letterSpacing: 30, animIn: 'cinematic', animOut: 'fade', bold: false })], colors: ['#ffffff', '#cccccc'] },
  { id: 'v-motiv', name: 'Rise Up', cat: 'Motivation', aspect: [9, 16], per: 2, transitions: ['zoomin', 'flash', 'shake'], trDur: 0.35, filter: 'hdr-drama', kenBurns: true, beat: true, texts: [T('NEVER GIVE UP', 0, 2.5, 0.45, 140, { color: '#ffffff', stroke: 10, strokeColor: '#000000', animIn: 'zoom' }), T('Start today.', 'end', 2.5, 0.5, 110, { animIn: 'word' })], colors: ['#ffffff', '#ff5a36'] },
  { id: 'v-biz', name: 'Company Update', cat: 'Business', aspect: [16, 9], per: 3, transitions: ['wipe', 'slideup', 'dissolve'], trDur: 0.5, filter: 'pro-neutral', kenBurns: false, beat: false, texts: [T('Your Company', 0, 3, 0.45, 120, { bg: '#10081a', color: '#ff2d95', animIn: 'slide' }), T('Key message here', 1, 3, 0.62, 70, { animIn: 'fade' })], colors: ['#ff2d95', '#10081a'] },
  { id: 'v-fest', name: 'Festive Greetings', cat: 'Festival', aspect: [9, 16], per: 2.5, transitions: ['dissolve', 'lightleak', 'circle'], trDur: 0.8, filter: 'warm-amber', effects: [{ id: 'sparkle', intensity: 60 }], kenBurns: true, beat: false, texts: [T('Selamat Hari Raya', 0, 3.5, 0.2, 100, { color: '#ffe14d', font: 'Georgia', glow: 25, animIn: 'fade' }), T('Maaf Zahir & Batin', 0.8, 3, 0.3, 70, { animIn: 'fade' })], colors: ['#ffe14d', '#1f7a3a'] },
  { id: 'v-ba', name: 'Before → After', cat: 'Before and After', aspect: [9, 16], per: 2.5, transitions: ['wipe'], trDur: 0.8, kenBurns: false, beat: false, texts: [T('BEFORE', 0, 2.2, 0.1, 110, { bg: '#000000', animIn: 'pop' }), T('AFTER', 2.5, 2.5, 0.1, 110, { bg: '#ff2d95', color: '#10081a', animIn: 'pop' })], colors: ['#ffffff', '#ff2d95'] },
  { id: 'v-beat', name: 'Photo Beat', cat: 'Photo Beat', aspect: [9, 16], per: 0.6, transitions: ['flash', 'zoomin', 'shake', 'colorflash'], trDur: 0.15, effects: [{ id: 'rgbsplit', intensity: 20 }], kenBurns: true, beat: true, texts: [], colors: ['#ff2d95', '#9d3bff'] },
  { id: 'v-news', name: 'Breaking News', cat: 'News', aspect: [16, 9], per: 4, transitions: ['slideleft', 'wipe'], trDur: 0.4, filter: 'pro-neutral', kenBurns: false, beat: false, texts: [T('BREAKING NEWS', 0, 4, 0.82, 80, { bg: '#d4002a', color: '#ffffff', animIn: 'slide' }), T('Headline goes here', 0.4, 3.6, 0.92, 54, { bg: '#ffffff', color: '#111111', animIn: 'slide' })], colors: ['#d4002a', '#ffffff'] },
  { id: 'v-edu', name: 'Lesson Steps', cat: 'Educational', aspect: [16, 9], per: 4, transitions: ['slideleft'], trDur: 0.5, kenBurns: false, beat: false, texts: [T('Lesson title', 0, 3, 0.12, 90, { bg: '#9d3bff', animIn: 'slide' }), T('Step 1', 3, 3, 0.12, 80, { bg: '#ff2d95', color: '#10081a', animIn: 'pop' })], colors: ['#9d3bff', '#ff2d95'] },
  { id: 'v-intro', name: 'Meet Me', cat: 'Professional Introduction', aspect: [9, 16], per: 3, transitions: ['dissolve', 'slideup'], trDur: 0.6, filter: 'por-clean', kenBurns: true, beat: false, texts: [T('Hi, I’m Your Name', 0, 3, 0.72, 90, { animIn: 'typewriter', bg: 'rgba(0,0,0,0.5)' }), T('Your title · Company', 1, 3, 0.8, 55, { animIn: 'fade', color: '#ff2d95' })], colors: ['#ffffff', '#ff2d95'] },
  { id: 'v-anniv', name: 'Years Together', cat: 'Anniversary', aspect: [9, 16], per: 3, transitions: ['dissolve', 'lightleak'], trDur: 1, filter: 'wed-blush', effects: [{ id: 'bokeh', intensity: 45 }], kenBurns: true, beat: false, texts: [T('Happy Anniversary', 0, 3.5, 0.5, 110, { font: 'Georgia', italic: true, glow: 20, animIn: 'fade' })], colors: ['#ffd6e7', '#ffffff'] },
  { id: 'v-grad', name: 'Graduation Day', cat: 'Graduation', aspect: [9, 16], per: 2.5, transitions: ['zoomout', 'dissolve', 'flash'], trDur: 0.5, filter: 'pro-neutral', effects: [{ id: 'sparkle', intensity: 50 }], kenBurns: true, beat: false, texts: [T('Class of 2026 🎓', 0, 3.5, 0.2, 110, { color: '#ffe14d', stroke: 6, strokeColor: '#000', animIn: 'bounce' })], colors: ['#ffe14d', '#10081a'] },
  { id: 'v-sport', name: 'Game Highlights', cat: 'Sports', aspect: [16, 9], per: 1.5, transitions: ['zoomin', 'shake', 'motionblur', 'flash'], trDur: 0.25, filter: 'hdr-pop', kenBurns: true, beat: true, texts: [T('HIGHLIGHTS', 0, 2, 0.5, 170, { italic: true, color: '#ffffff', stroke: 10, strokeColor: '#ff5a36', animIn: 'zoom' })], colors: ['#ff5a36', '#ffffff'] },
  { id: 'v-memo', name: 'Old Memories', cat: 'Memories', aspect: [4, 3], per: 3, transitions: ['fade', 'filmburn', 'dissolve'], trDur: 1, effects: [{ id: 'oldfilm', intensity: 60 }], filter: 'vin-faded', kenBurns: true, beat: false, texts: [T('Remember when…', 0, 3.5, 0.85, 80, { font: 'Courier New', animIn: 'typewriter' })], colors: ['#f2e6c9', '#ffffff'] },
  { id: 'v-promo', name: 'Product Launch', cat: 'Product Promotion', aspect: [1, 1], per: 2, transitions: ['zoomin', 'slideleft', 'colorflash'], trDur: 0.35, filter: 'food-fresh', kenBurns: true, beat: true, texts: [T('NEW ARRIVAL', 0, 2.5, 0.15, 110, { bg: '#9d3bff', animIn: 'pop' }), T('Shop now →', 'end', 2.5, 0.85, 90, { bg: '#ff2d95', color: '#10081a', animIn: 'bounce' })], colors: ['#9d3bff', '#ff2d95'] },
];

/** Build an editable video project from a template, the user's media and optional music + beat times. */
export function buildVideoFromTemplate(tpl: VideoTemplate, media: MediaMeta[], music?: MediaMeta, cutLengths?: number[], short = 1080): VideoProject {
  const { w, h } = sizeFor(tpl.aspect[0], tpl.aspect[1], short);
  const p = blankVideoProject(tpl.name, w, h, 30);
  p.media = [...media, ...(music ? [music] : [])];
  const visual = media.filter((m) => m.kind !== 'audio');
  p.clips = visual.map((m, i) => {
    const per = cutLengths?.[i] ?? tpl.per;
    const c: Clip = newClip(m, 'main', per);
    c.fit = 'fill';
    if (m.kind === 'video') c.out = Math.min(m.duration, Math.max(per, Math.min(m.duration, tpl.per * 2)));
    if (cutLengths && m.kind === 'video') c.out = Math.min(m.duration, per);
    if (tpl.filter) c.filter = tpl.filter;
    c.effects = (tpl.effects ?? []).map((e) => ({ ...e }));
    if (i > 0 && tpl.transitions.length) c.transitionIn = { type: tpl.transitions[i % tpl.transitions.length], duration: Math.min(tpl.trDur, per / 2.5), intensity: 70 };
    if (tpl.kenBurns && m.kind === 'image') {
      const d = c.out - c.in;
      const zoomIn = i % 2 === 0;
      c.keyframes = [{ t: 0, scale: zoomIn ? 1 : 1.15, x: 0.5, y: 0.5 }, { t: d, scale: zoomIn ? 1.15 : 1, x: i % 3 === 0 ? 0.47 : 0.53, y: 0.5 }];
    }
    return c;
  });
  const total = p.clips.reduce((a, c, i) => a + (c.out - c.in) / c.speed - (i > 0 ? c.transitionIn?.duration ?? 0 : 0), 0);
  p.overlays = tpl.texts.map((t) => {
    const start = t.at === 'end' ? Math.max(0, total - t.dur) : t.at;
    return fitText({ ...newText(start, t.text), duration: Math.min(t.dur, Math.max(0.5, total - start)), y: t.y, size: t.size, ...t.style } as Overlay, w, h);
  });
  if (music) {
    const a = newAudio(music, 0);
    a.out = Math.min(music.duration, total);
    a.fadeOut = Math.min(2, total / 4);
    p.audio = [a];
    for (const c of p.clips) c.muted = true; // template music replaces clip audio (unmute any clip to keep it)
  }
  p.thumb = visual[0]?.thumb;
  return p;
}

// ------------------------------------------------------------------ photo templates
export interface PhotoTemplate { id: string; name: string; cat: string; filter?: string; canvas?: { r: [number, number]; color: string; pad: number }; layers: (w: number, h: number) => Partial<Overlay>[] }

const L = (o: Partial<Overlay>): Partial<Overlay> => o;

export const PHOTO_TEMPLATES: PhotoTemplate[] = [
  { id: 'p-trend', name: 'Neon Frame', cat: 'Trending', filter: 'nig-neon', layers: () => [L({ kind: 'shape', shape: 'rect', w: 1000, h: 1000, stroke: 18, strokeColor: '#ff2d95', x: 0.5, y: 0.5, scale: 1 }), L({ text: 'MOOD', size: 160, y: 0.88, glow: 40, color: '#ff2d95' })] },
  { id: 'p-bday', name: 'Birthday Card', cat: 'Birthday', filter: 'bea-rose', canvas: { r: [4, 5], color: '#ffe8f1', pad: 0.12 }, layers: () => [L({ text: 'Happy Birthday!', size: 90, y: 0.05, color: '#ff3d7f', font: 'Trebuchet MS' }), L({ kind: 'sticker', text: '🎂', size: 160, x: 0.85, y: 0.92 }), L({ kind: 'sticker', text: '🎈', size: 140, x: 0.12, y: 0.92 })] },
  { id: 'p-wed', name: 'Wedding Ivory', cat: 'Wedding', filter: 'wed-ivory', canvas: { r: [4, 5], color: '#fbf7f0', pad: 0.1 }, layers: () => [L({ text: 'Our Wedding', size: 84, y: 0.95, color: '#8a6d4b', font: 'Georgia', italic: true, shadow: 0 })] },
  { id: 'p-love', name: 'Love Note', cat: 'Love', filter: 'wed-blush', layers: () => [L({ kind: 'shape', shape: 'heart', w: 220, h: 220, fill: '#ff3d7f', stroke: 0, x: 0.85, y: 0.12 }), L({ text: 'Love you', size: 120, y: 0.86, font: 'Brush Script MT', color: '#ffffff', glow: 20 })] },
  { id: 'p-family', name: 'Family Polaroid', cat: 'Family', filter: 'warm-golden', canvas: { r: [5, 6], color: '#ffffff', pad: 0.08 }, layers: () => [L({ text: 'Family ♥', size: 100, y: 0.93, color: '#333333', font: 'Comic Sans MS', shadow: 0 })] },
  { id: 'p-travel', name: 'Postcard', cat: 'Travel', filter: 'trv-sunny', layers: () => [L({ text: 'Greetings from', size: 60, y: 0.07, color: '#ffffff', italic: true }), L({ text: 'PARADISE', size: 170, y: 0.2, color: '#ffe14d', stroke: 10, strokeColor: '#10081a' })] },
  { id: 'p-cine', name: 'Cinema Still', cat: 'Cinematic', filter: 'cine-teal', canvas: { r: [21, 9], color: '#000000', pad: 0 }, layers: () => [L({ text: '“Every frame tells a story.”', size: 60, y: 0.9, color: '#ffe9a8', italic: true, shadow: 0 })] },
  { id: 'p-motiv', name: 'Quote Card', cat: 'Motivation', filter: 'hdr-drama', layers: () => [L({ text: 'Dream big.\nWork hard.', size: 140, y: 0.5, color: '#ffffff', stroke: 0, shadow: 30, lineHeight: 1.1 })] },
  { id: 'p-biz', name: 'Business Banner', cat: 'Business', filter: 'pro-neutral', layers: () => [L({ kind: 'shape', shape: 'rect', w: 2200, h: 260, fill: 'rgba(16,8,26,0.75)', stroke: 0, y: 0.88 }), L({ text: 'Your Company · your.site', size: 80, y: 0.88, color: '#ff2d95', shadow: 0 })] },
  { id: 'p-fest', name: 'Raya Greeting', cat: 'Festival', filter: 'warm-amber', canvas: { r: [4, 5], color: '#0f3b22', pad: 0.1 }, layers: () => [L({ text: 'Selamat Hari Raya', size: 88, y: 0.05, color: '#ffe14d', font: 'Georgia', glow: 20 }), L({ text: 'Maaf Zahir & Batin', size: 64, y: 0.95, color: '#ffffff' })] },
  { id: 'p-ba', name: 'Before | After', cat: 'Before and After', layers: () => [L({ kind: 'shape', shape: 'line', w: 3000, h: 20, stroke: 8, strokeColor: '#ffffff', rotation: 90 }), L({ text: 'BEFORE', size: 80, x: 0.25, y: 0.08, bg: '#000000' }), L({ text: 'AFTER', size: 80, x: 0.75, y: 0.08, bg: '#ff2d95', color: '#10081a' })] },
  { id: 'p-beat', name: 'Pop Art', cat: 'Photo Beat', filter: undefined, layers: () => [L({ text: 'POP!', size: 220, x: 0.75, y: 0.2, color: '#ffe14d', stroke: 14, strokeColor: '#ff3d7f', rotation: -12 })] },
  { id: 'p-news', name: 'News Lower Third', cat: 'News', layers: () => [L({ text: 'BREAKING', size: 70, x: 0.2, y: 0.84, bg: '#d4002a' }), L({ text: 'Your headline here', size: 60, x: 0.5, y: 0.92, bg: '#ffffff', color: '#111111' })] },
  { id: 'p-edu', name: 'Explainer', cat: 'Educational', layers: () => [L({ kind: 'shape', shape: 'arrow', w: 400, h: 120, stroke: 14, strokeColor: '#ffe14d', x: 0.35, y: 0.35, rotation: 30 }), L({ kind: 'shape', shape: 'circle', w: 300, h: 300, stroke: 12, strokeColor: '#ffe14d', x: 0.55, y: 0.5 }), L({ text: 'Look here!', size: 90, x: 0.3, y: 0.2, bg: '#9d3bff' })] },
  { id: 'p-intro', name: 'Profile Card', cat: 'Professional Introduction', filter: 'por-clean', canvas: { r: [1, 1], color: '#10081a', pad: 0.12 }, layers: () => [L({ text: 'Your Name', size: 100, y: 0.05, color: '#ffffff' }), L({ text: 'Title · Company', size: 60, y: 0.95, color: '#ff2d95' })] },
  { id: 'p-anniv', name: 'Anniversary', cat: 'Anniversary', filter: 'wed-blush', layers: () => [L({ text: '10 Years', size: 180, y: 0.45, color: '#ffffff', font: 'Georgia', italic: true, glow: 30 }), L({ text: 'and counting ♥', size: 70, y: 0.58 })] },
  { id: 'p-grad', name: 'Graduate', cat: 'Graduation', filter: 'pro-neutral', layers: () => [L({ kind: 'sticker', text: '🎓', size: 200, x: 0.85, y: 0.12 }), L({ text: 'Class of 2026', size: 130, y: 0.88, color: '#ffe14d', stroke: 8, strokeColor: '#10081a' })] },
  { id: 'p-sport', name: 'Match Day', cat: 'Sports', filter: 'hdr-pop', layers: () => [L({ text: 'MATCH DAY', size: 170, y: 0.12, italic: true, color: '#ffffff', stroke: 12, strokeColor: '#ff5a36' }), L({ text: '3 - 1', size: 140, y: 0.88, bg: '#ff5a36' })] },
  { id: 'p-memo', name: 'Vintage Memory', cat: 'Memories', filter: 'vin-sepia', canvas: { r: [5, 6], color: '#f2e6c9', pad: 0.08 }, layers: () => [L({ text: 'Summer 1998', size: 90, y: 0.93, color: '#5a4630', font: 'Courier New', shadow: 0 })] },
  { id: 'p-promo', name: 'Sale Poster', cat: 'Product Promotion', filter: 'food-fresh', layers: () => [L({ kind: 'shape', shape: 'star', w: 420, h: 420, fill: '#ff3d7f', stroke: 0, x: 0.82, y: 0.18 }), L({ text: '50%\nOFF', size: 100, x: 0.82, y: 0.18, color: '#ffffff', lineHeight: 1 }), L({ text: 'Limited time only', size: 80, y: 0.9, bg: '#10081a', color: '#ff2d95' })] },
];

export function applyPhotoTemplate(p: PhotoProject, tpl: PhotoTemplate): PhotoProject {
  const q = structuredClone(p);
  q.filter = tpl.filter; q.filterStrength = 100;
  if (tpl.canvas) {
    const [a, b] = tpl.canvas.r;
    const baseW = q.rotate % 180 ? q.height : q.width, baseH = q.rotate % 180 ? q.width : q.height;
    const inner = { w: baseW * (1 + tpl.canvas.pad * 2), h: baseH * (1 + tpl.canvas.pad * 2) };
    const s = Math.max(inner.w / a, inner.h / b);
    q.canvas = { w: Math.round(a * s), h: Math.round(b * s), color: tpl.canvas.color };
  }
  const layers: PhotoLayer[] = tpl.layers(q.width, q.height).map((o) => ({
    id: uid(), kind: o.kind === 'shape' ? 'shape' : o.kind === 'sticker' ? 'sticker' : 'text', visible: true,
    overlay: fitText({ ...newText(0), duration: 1e9, animIn: 'none', animOut: 'none', ...o } as Overlay, q.canvas?.w ?? (q.rotate % 180 ? q.height : q.width), q.canvas?.h ?? (q.rotate % 180 ? q.width : q.height)),
  }));
  q.layers = [...q.layers, ...layers];
  return q;
}
