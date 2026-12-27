// Storage usage with explicit states, so the UI never shows "0 B" while it is still measuring.
import { useCallback, useEffect, useState } from 'react';

export type StorageInfo =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'failed'; error: string }
  | { status: 'ready'; usage: number; quota: number };

export async function readStorage(): Promise<StorageInfo> {
  if (!navigator.storage?.estimate) return { status: 'unavailable' };
  try {
    const e = await navigator.storage.estimate();
    return { status: 'ready', usage: e.usage ?? 0, quota: e.quota ?? 0 };
  } catch (err) {
    return { status: 'failed', error: (err as Error)?.message || String(err) };
  }
}

export function useStorageInfo() {
  const [info, setInfo] = useState<StorageInfo>({ status: 'loading' });
  const reload = useCallback(async () => { setInfo(await readStorage()); }, []);
  useEffect(() => { void reload(); }, [reload]);
  return { info, reload };
}
