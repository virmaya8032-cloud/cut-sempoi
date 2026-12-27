// Custom font import (stored locally) and loading at startup.
import { kvGet, kvSet } from './db';
import { pickFiles } from './media';

interface StoredFont { name: string; data: ArrayBuffer }

export async function loadCustomFonts(): Promise<string[]> {
  const list = (await kvGet<StoredFont[]>('fonts')) ?? [];
  for (const f of list) {
    try { const ff = new FontFace(f.name, f.data); await ff.load(); document.fonts.add(ff); } catch { /* skip broken font */ }
  }
  return list.map((f) => f.name);
}

export async function importFont(): Promise<string | null> {
  const [file] = await pickFiles('.ttf,.otf,.woff,.woff2', false);
  if (!file) return null;
  const name = file.name.replace(/\.(ttf|otf|woff2?)$/i, '').replace(/[^\w\- ]/g, '');
  const data = await file.arrayBuffer();
  const ff = new FontFace(name, data);
  try { await ff.load(); } catch { throw new Error('This font file could not be read.'); }
  document.fonts.add(ff);
  const list = (await kvGet<StoredFont[]>('fonts')) ?? [];
  await kvSet('fonts', [...list.filter((f) => f.name !== name), { name, data }]);
  return name;
}
