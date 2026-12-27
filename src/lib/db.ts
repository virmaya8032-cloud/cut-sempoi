// Local persistence: IndexedDB for projects, media blobs, exports and settings.
// Nothing ever leaves the device.
import { openDB, type IDBPDatabase } from 'idb';
import type { ExportRecord, MediaMeta, Project } from './types';

interface MediaRow { id: string; blob: Blob; meta: MediaMeta }
interface ExportRow { id: string; blob: Blob; meta: ExportRecord }

let dbp: Promise<IDBPDatabase> | null = null;
function db() {
  if (!dbp) {
    dbp = openDB('cut-sempoi', 1, {
      upgrade(d) {
        d.createObjectStore('projects', { keyPath: 'id' });
        d.createObjectStore('media', { keyPath: 'id' });
        d.createObjectStore('exports', { keyPath: 'id' });
        d.createObjectStore('kv');
      },
    });
  }
  return dbp;
}

import { uidPure as uid } from './uid';
export { uid };

// ---- projects
export async function listProjects(): Promise<Project[]> {
  const all = (await (await db()).getAll('projects')) as Project[];
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}
export async function getProject(id: string) { return (await (await db()).get('projects', id)) as Project | undefined; }
export async function saveProject(p: Project) { await (await db()).put('projects', p); }
export async function deleteProject(id: string) {
  const d = await db();
  const p = (await d.get('projects', id)) as Project | undefined;
  await d.delete('projects', id);
  if (p) await gcMedia(p.media.map((m) => m.id));
}

/** Delete media blobs no longer referenced by any project. Never touches files on the user's device. */
async function gcMedia(candidates: string[]) {
  const d = await db();
  const projects = (await d.getAll('projects')) as Project[];
  const used = new Set(projects.flatMap((p) => p.media.map((m) => m.id)));
  for (const id of candidates) if (!used.has(id)) await d.delete('media', id);
}

// ---- media
export async function putMedia(blob: Blob, meta: MediaMeta) {
  try {
    await (await db()).put('media', { id: meta.id, blob, meta } satisfies MediaRow);
  } catch (e) {
    // Safari (iPhone) sometimes refuses to store a File picked from the Photos library directly.
    // Copying it into a plain Blob first works around that.
    if ((e as DOMException)?.name === 'QuotaExceededError') throw new Error('Not enough storage space on this device to import this file.');
    const copy = new Blob([await blob.arrayBuffer()], { type: blob.type || meta.mime });
    await (await db()).put('media', { id: meta.id, blob: copy, meta } satisfies MediaRow);
  }
}
export async function getMediaBlob(id: string): Promise<Blob | undefined> {
  const row = (await (await db()).get('media', id)) as MediaRow | undefined;
  return row?.blob;
}

// ---- exports
export async function putExport(blob: Blob, meta: ExportRecord) { await (await db()).put('exports', { id: meta.id, blob, meta } satisfies ExportRow); }
export async function listExports(): Promise<ExportRecord[]> {
  const rows = (await (await db()).getAll('exports')) as ExportRow[];
  return rows.map((r) => r.meta).sort((a, b) => b.createdAt - a.createdAt);
}
export async function getExportBlob(id: string) { return ((await (await db()).get('exports', id)) as ExportRow | undefined)?.blob; }
export async function deleteExport(id: string) { await (await db()).delete('exports', id); }

// ---- key/value settings
export async function kvGet<T>(k: string): Promise<T | undefined> { return (await (await db()).get('kv', k)) as T | undefined; }
export async function kvSet(k: string, v: unknown) { await (await db()).put('kv', v, k); }

// ---- storage
export async function storageEstimate() {
  if (!navigator.storage?.estimate) return { usage: 0, quota: 0 };
  try {
    const e = await navigator.storage.estimate();
    return { usage: e.usage ?? 0, quota: e.quota ?? 0 };
  } catch { return { usage: 0, quota: 0 }; } // unknown: do not block imports/exports on it
}
export async function requestPersistence() { try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; } }

export async function clearAll() {
  const d = await db();
  for (const s of ['projects', 'media', 'exports', 'kv']) await d.clear(s);
  if ('caches' in window) for (const k of await caches.keys()) if (k.startsWith('cs-temp')) await caches.delete(k);
}

// ---- project backup files (.cutsempoi = JSON with embedded media as base64)
export async function exportProjectFile(p: Project): Promise<Blob> {
  const media: { meta: MediaMeta; data: string }[] = [];
  for (const m of p.media) {
    const b = await getMediaBlob(m.id);
    if (b) media.push({ meta: m, data: await blobToDataURL(b) });
  }
  return new Blob([JSON.stringify({ format: 'cutsempoi', version: 1, project: p, media })], { type: 'application/json' });
}

export async function importProjectFile(file: Blob): Promise<Project> {
  const text = await file.text();
  let data: any;
  try { data = JSON.parse(text); } catch { throw new Error('This file is not a valid Cut Sempoi project.'); }
  if (data?.format !== 'cutsempoi' || !data.project || !Array.isArray(data.media)) throw new Error('This file is not a valid Cut Sempoi project.');
  const p = data.project as Project;
  if (p.kind !== 'video' && p.kind !== 'photo') throw new Error('Unknown project type.');
  for (const m of data.media) {
    if (typeof m.data !== 'string' || !m.data.startsWith('data:')) continue;
    const blob = await (await fetch(m.data)).blob();
    await putMedia(blob, m.meta);
  }
  p.id = uid();
  p.name = p.name + ' (imported)';
  p.updatedAt = Date.now();
  await saveProject(p);
  return p;
}

export function blobToDataURL(b: Blob): Promise<string> {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = rej; r.readAsDataURL(b); });
}
