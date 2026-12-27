// Importing, validating and probing local media files.
import { putMedia, uid, getMediaBlob } from './db';
import { create } from 'zustand';
import { logError } from './errorLog';
import type { MediaKind, MediaMeta } from './types';

const VIDEO_EXT = /\.(mp4|m4v|mov|webm|mkv|avi|3gp)$/i;
const IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif|tiff?|svg)$/i;
const AUDIO_EXT = /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac)$/i;

export function kindOf(file: File): MediaKind | null {
  // the type decides first: a voice recording is "audio/webm" in a .webm file, and must not be read as a video
  for (const k of ['video', 'image', 'audio'] as const) if (file.type.startsWith(k + '/')) return k;
  if (VIDEO_EXT.test(file.name)) return 'video';
  if (IMAGE_EXT.test(file.name)) return 'image';
  if (AUDIO_EXT.test(file.name)) return 'audio';
  return null;
}

const urlCache = new Map<string, string>();
const memBlobs = new Map<string, Blob>(); // files imported in this session (may still be saving)
/** The media file: from this session's import if available, otherwise from device storage. */
export async function mediaBlob(id: string): Promise<Blob | undefined> { return memBlobs.get(id) ?? getMediaBlob(id); }
/** Object URL for a stored media item (cached for the session). */
export async function mediaURL(id: string): Promise<string> {
  const c = urlCache.get(id);
  if (c) return c;
  const blob = await getMediaBlob(id);
  if (!blob) throw new Error('Media file is missing from local storage.');
  const u = URL.createObjectURL(blob);
  urlCache.set(id, u);
  return u;
}
/** Built-in sample pictures (template previews): kept in memory only, never saved or uploaded. */
export function registerMemoryMedia(id: string, blob: Blob) {
  if (urlCache.has(id)) return;
  memBlobs.set(id, blob);
  urlCache.set(id, URL.createObjectURL(blob));
}
export function forgetMemoryMedia(id: string) { releaseMediaURL(id); memBlobs.delete(id); }
export function releaseMediaURL(id: string) {
  const u = urlCache.get(id);
  if (u) { URL.revokeObjectURL(u); urlCache.delete(id); }
}

function withTimeout<T>(p: Promise<T>, ms: number, msg: string): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);
}

/**
 * Recordings made in the browser (voice-over, screen recordings) have no length in the file, so the browser
 * reports "Infinity". Jumping to the far end makes it find the real length.
 */
function knownDuration<E extends HTMLMediaElement>(m: E): Promise<E> {
  if (isFinite(m.duration)) return Promise.resolve(m);
  return new Promise((res) => {
    let over = false;
    const done = () => { if (over) return; over = true; clearTimeout(tm); m.removeEventListener('durationchange', check); m.removeEventListener('seeked', done); const back = () => { m.removeEventListener('seeked', back); clearTimeout(t2); res(m); }; const t2 = setTimeout(back, 1500); m.addEventListener('seeked', back); m.currentTime = 0; };
    const check = () => { if (isFinite(m.duration)) done(); };
    const tm = setTimeout(done, 5000);
    m.addEventListener('durationchange', check);
    m.addEventListener('seeked', done);
    m.currentTime = 1e7;
  });
}

export function loadVideo(url: string): Promise<HTMLVideoElement> {
  return withTimeout(new Promise((res, rej) => {
    const v = document.createElement('video');
    v.preload = 'auto';
    v.muted = true;
    v.defaultMuted = true;
    v.playsInline = true;
    v.setAttribute('playsinline', '');
    v.setAttribute('webkit-playsinline', '');
    v.setAttribute('muted', '');
    let settled = false;
    const ok = () => { if (settled) return; settled = true; v.pause(); void knownDuration(v).then(res); };
    v.onerror = () => { if (settled) return; settled = true; rej(new Error('This video format is not supported by your browser or the file is corrupted.')); };
    v.onloadeddata = ok;
    // iPhone/iPad Safari only fires "loadedmetadata" and never loads a frame until the video is played or seeked.
    // A muted inline play is always allowed there; we pause again as soon as the first frame is ready.
    v.onloadedmetadata = () => {
      if (v.readyState >= 2) return ok();
      v.addEventListener('timeupdate', ok, { once: true });
      v.addEventListener('seeked', ok, { once: true });
      v.play().catch(() => { try { v.currentTime = 0.001; } catch { /* ignore */ } });
    };
    v.src = url;
    v.load();
  }), 30000, 'Timed out reading the video. The file may be corrupted or too large for this device.');
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  return withTimeout(new Promise((res, rej) => {
    const i = new Image();
    i.decoding = 'async';
    i.onload = () => res(i);
    i.onerror = () => rej(new Error('This image format is not supported by your browser or the file is corrupted.'));
    i.src = url;
  }), 20000, 'Timed out reading the image.');
}

export function loadAudio(url: string): Promise<HTMLAudioElement> {
  return withTimeout(new Promise((res, rej) => {
    const a = new Audio();
    a.preload = 'auto';
    a.onloadedmetadata = () => { a.onloadedmetadata = null; void knownDuration(a).then(res); };
    a.onerror = () => rej(new Error('This audio format is not supported or the file is corrupted.'));
    a.src = url;
  }), 20000, 'Timed out reading the audio file.');
}

export function seek(v: HTMLVideoElement, t: number): Promise<void> {
  const target = Math.max(0, Math.min(t, (v.duration || 0) - 0.001));
  if (Math.abs(v.currentTime - target) < 1e-4 && v.readyState >= 2) return Promise.resolve();
  return new Promise((res) => {
    const done = () => { v.removeEventListener('seeked', done); res(); };
    v.addEventListener('seeked', done);
    v.currentTime = target;
    setTimeout(done, 3000); // never hang forever on a broken seek
  });
}

const shownFrame = new WeakMap<HTMLVideoElement, { at: number; gap: number; held: boolean }>();
/** Time (s) of the source frame the element would draw right now, or null if the browser cannot tell. */
function drawnFrameTime(v: HTMLVideoElement): number | null {
  if (typeof VideoFrame === 'undefined') return null;
  try { const f = new VideoFrame(v); const t = f.timestamp / 1e6; f.close(); return t; } catch { return null; }
}
/**
 * Seek for export: also checks that the wanted frame is really there. On a busy device the browser says "seeked" a
 * moment before the picture changes, and the previous frame would be exported again.
 */
export async function seekExact(v: HTMLVideoElement, t: number): Promise<void> {
  await seek(v, t);
  const last = shownFrame.get(v);
  let at = drawnFrameTime(v);
  if (at === null) return;
  // still the old frame although the wanted time is past it: give the browser a moment to swap the picture
  const stale = () => !!last && at === last.at && !last.held && (v.currentTime < last.at - 0.002 || v.currentTime >= last.at + last.gap - 0.002);
  for (const end = performance.now() + 150; stale() && performance.now() < end;) { await new Promise((r) => setTimeout(r, 4)); at = drawnFrameTime(v) ?? at; }
  const gap = last ? Math.abs(at - last.at) : 0;
  // "held": waited and it did not change, so this frame really lasts longer (screen recordings do this)
  shownFrame.set(v, { at, gap: gap > 0 ? (last!.gap ? Math.min(last!.gap, gap) : gap) : last?.gap ?? 0, held: gap === 0 && (stale() || !!last?.held) });
}

function thumbFrom(src: CanvasImageSource, w: number, h: number): string {
  const s = 160 / Math.max(w, h);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * s));
  c.height = Math.max(1, Math.round(h * s));
  c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.7);
}

// Copying a big phone video into IndexedDB can take many seconds. The editor does not wait for it:
// it plays the picked file straight away, and the copy finishes in the background.
export const useSaving = create<{ pending: number; failed: string[] }>(() => ({ pending: 0, failed: [] }));
const saves = new Set<Promise<void>>();
/** Resolves when every imported file has been stored on the device. */
export async function whenMediaSaved() { while (saves.size) await Promise.allSettled([...saves]); }
function storeInBackground(file: Blob, meta: MediaMeta) {
  useSaving.setState((s) => ({ pending: s.pending + 1 }));
  const job = putMedia(file, meta)
    .catch((e) => {
      logError('import-store', e);
      useSaving.setState((s) => ({ failed: [...s.failed, `${meta.name}: ${(e as Error).message}`] }));
    })
    .finally(() => { saves.delete(job); useSaving.setState((s) => ({ pending: s.pending - 1 })); });
  saves.add(job);
}
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => { if (saves.size) { e.preventDefault(); e.returnValue = ''; } });
}

/** Validate and store an imported file. Throws a friendly error on unsupported/corrupted files. */
export async function importFile(file: File): Promise<MediaMeta> {
  const kind = kindOf(file);
  if (!kind) throw new Error(`"${file.name}" is not a supported media file.`);
  if (file.size === 0) throw new Error(`"${file.name}" is empty.`);
  const id = uid();
  const url = URL.createObjectURL(file);
  try {
    let meta: MediaMeta;
    if (kind === 'video') {
      const v = await loadVideo(url);
      if (!isFinite(v.duration) || v.duration <= 0) throw new Error(`"${file.name}": the length of this video could not be read.`);
      if (!v.videoWidth) throw new Error(`"${file.name}" has no video track that this browser can decode.`);
      await seek(v, Math.min(0.5, v.duration / 2));
      const anyV = v as any;
      const hasAudio = anyV.mozHasAudio ?? (anyV.audioTracks ? anyV.audioTracks.length > 0 : true);
      meta = { id, name: file.name, kind, mime: file.type || 'video/*', size: file.size, width: v.videoWidth, height: v.videoHeight, duration: v.duration, hasAudio: !!hasAudio, thumb: thumbFrom(v, v.videoWidth, v.videoHeight) };
      v.removeAttribute('src'); v.load();
    } else if (kind === 'image') {
      const img = await loadImage(url);
      meta = { id, name: file.name, kind, mime: file.type || 'image/*', size: file.size, width: img.naturalWidth, height: img.naturalHeight, duration: 0, hasAudio: false, thumb: thumbFrom(img, img.naturalWidth, img.naturalHeight) };
    } else {
      const a = await loadAudio(url);
      if (!isFinite(a.duration) || a.duration <= 0) throw new Error(`"${file.name}" could not be read as audio.`);
      meta = { id, name: file.name, kind, mime: file.type || 'audio/*', size: file.size, width: 0, height: 0, duration: a.duration, hasAudio: true };
    }
    urlCache.set(id, url); // usable immediately in this session
    memBlobs.set(id, file);
    storeInBackground(file, meta);
    return meta;
  } catch (e) {
    URL.revokeObjectURL(url);
    if (/\.(heic|heif)$/i.test(file.name)) throw new Error(`"${file.name}": HEIC/HEIF can only be opened in browsers that support it (Safari). Convert it to JPG on your phone first, or open Cut Sempoi in Safari.`);
    throw e;
  }
}

/** Store a generated blob (e.g. recorded voice-over, extracted frame) as media. */
export async function importBlob(blob: Blob, name: string): Promise<MediaMeta> {
  return importFile(new File([blob], name, { type: blob.type }));
}

export function fmtTime(s: number, frac = true) {
  if (!isFinite(s)) s = 0;
  const m = Math.floor(s / 60);
  const sec = s - m * 60;
  return `${m}:${frac ? sec.toFixed(1).padStart(4, '0') : Math.floor(sec).toString().padStart(2, '0')}`;
}
export function fmtBytes(n: number) {
  if (n < 1024) return n + ' B';
  if (n < 1024 ** 2) return (n / 1024).toFixed(1) + ' KB';
  if (n < 1024 ** 3) return (n / 1024 ** 2).toFixed(1) + ' MB';
  return (n / 1024 ** 3).toFixed(2) + ' GB';
}
export function resLabel(w: number, h: number) {
  const s = Math.min(w, h);
  if (s >= 2160) return '4K';
  if (s >= 1440) return '2K';
  if (s >= 1080) return '1080p';
  if (s >= 720) return '720p';
  return `${s}p`;
}

export function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

export async function share(blob: Blob, name: string) {
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); } catch (e) { if ((e as Error).name !== 'AbortError') { download(blob, name); return false; } } // closing the share sheet is not an error
    return true;
  }
  download(blob, name);
  return false;
}

export function pickFiles(accept: string, multiple = true): Promise<File[]> {
  return new Promise((res) => {
    // iPhone/iPad Safari only delivers the chosen files reliably when the input is part of the page.
    const i = document.createElement('input');
    i.type = 'file';
    i.accept = accept;
    i.multiple = multiple;
    i.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0';
    document.body.appendChild(i);
    const done = (files: File[]) => { res(files); setTimeout(() => i.remove(), 1000); };
    i.addEventListener('change', () => done(Array.from(i.files ?? [])), { once: true });
    i.addEventListener('cancel', () => done([]), { once: true });
    i.click();
  });
}
