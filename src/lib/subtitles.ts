// SRT / WebVTT parsing and writing.
import type { Subtitle } from './types';
import { uidPure } from './uid';

function parseTime(s: string): number {
  const m = s.trim().replace(',', '.').match(/^(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:\.(\d{1,3}))?$/);
  if (!m) return NaN;
  const [, h, mi, se, ms] = m;
  return (+(h ?? 0)) * 3600 + +mi * 60 + +se + (ms ? +ms.padEnd(3, '0') / 1000 : 0);
}

export function parseSubtitles(text: string): Subtitle[] {
  const out: Subtitle[] = [];
  const blocks = text.replace(/\r/g, '').replace(/^\uFEFF/, '').replace(/^WEBVTT[^\n]*\n/, '').split(/\n\s*\n/);
  for (const b of blocks) {
    const lines = b.split('\n').filter((l) => l.trim() !== '');
    const ti = lines.findIndex((l) => l.includes('-->'));
    if (ti < 0) continue;
    const [a, z] = lines[ti].split('-->');
    const start = parseTime(a), end = parseTime(z.trim().split(/\s+/)[0]);
    if (!isFinite(start) || !isFinite(end) || end <= start) continue;
    const txt = lines.slice(ti + 1).join('\n').replace(/<[^>]+>/g, '').trim();
    if (txt) out.push({ id: uidPure(), start, end, text: txt });
  }
  if (!out.length) throw new Error('No captions found. Use a valid .srt or .vtt file.');
  return out.sort((x, y) => x.start - y.start);
}

function fmt(t: number, sep: ',' | '.') {
  const ms = Math.round(t * 1000);
  const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60, r = ms % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}${sep}${String(r).padStart(3, '0')}`;
}

export function toSRT(subs: Subtitle[]) {
  return subs.map((s, i) => `${i + 1}\n${fmt(s.start, ',')} --> ${fmt(s.end, ',')}\n${s.text}\n`).join('\n');
}
export function toVTT(subs: Subtitle[]) {
  return 'WEBVTT\n\n' + subs.map((s) => `${fmt(s.start, '.')} --> ${fmt(s.end, '.')}\n${s.text}\n`).join('\n');
}
