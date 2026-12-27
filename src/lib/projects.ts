// Creating, duplicating and renaming projects.
import { saveProject, uid, getProject } from './db';
import type { MediaMeta, PhotoProject, VideoProject } from './types';
import { neutralAdjust } from './types';
import { newClip } from './timeline';

export function defaultSubtitleStyle(): VideoProject['subtitleStyle'] {
  return { font: 'Inter', size: 54, color: '#ffffff', highlight: '#ff2d95', stroke: 6, strokeColor: '#000000', y: 0.86, style: 'plain' };
}

export function blankVideoProject(name = 'Untitled video', w = 1080, h = 1920, fps = 30): VideoProject {
  const now = Date.now();
  return {
    id: uid(), kind: 'video', name, createdAt: now, updatedAt: now, width: w, height: h, fps, background: '#000000',
    media: [], clips: [], overlays: [], audio: [], subtitles: [], subtitleStyle: defaultSubtitleStyle(), draft: true,
  };
}

/** New video project from imported media; canvas matches the first visual item's original resolution. */
export async function createVideoProject(media: MediaMeta[], name?: string): Promise<VideoProject> {
  const first = media.find((m) => m.kind !== 'audio');
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  const p = blankVideoProject(name ?? (first ? first.name.replace(/\.[^.]+$/, '') : 'Untitled video'),
    first ? even(first.width) : 1080, first ? even(first.height) : 1920);
  p.media = media;
  p.clips = media.filter((m) => m.kind !== 'audio').map((m) => newClip(m));
  p.thumb = first?.thumb;
  await saveProject(p);
  return p;
}

/** A photo project in memory (not saved). */
export function newPhotoProject(m: MediaMeta): PhotoProject {
  const now = Date.now();
  return {
    id: uid(), kind: 'photo', name: m.name.replace(/\.[^.]+$/, ''), createdAt: now, updatedAt: now, mediaId: m.id, media: [m],
    width: m.width, height: m.height, rotate: 0, straighten: 0, flipH: false, flipV: false, perspective: { h: 0, v: 0 },
    adjust: neutralAdjust(), filterStrength: 100, effects: [], layers: [], retouch: [], thumb: m.thumb,
  };
}
export async function createPhotoProject(m: MediaMeta): Promise<PhotoProject> {
  const p = newPhotoProject(m);
  await saveProject(p);
  return p;
}

export async function duplicateProject(id: string) {
  const p = await getProject(id);
  if (!p) return;
  const copy = { ...structuredClone(p), id: uid(), name: p.name + ' copy', createdAt: Date.now(), updatedAt: Date.now() };
  await saveProject(copy);
  return copy;
}
