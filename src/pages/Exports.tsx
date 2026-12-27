import { useEffect, useState } from 'react';
import { Download, Share2, Trash2, Film, Image as ImageIcon, Music, Plus, Wrench } from 'lucide-react';
import Page from '../components/Page';
import { listExports, getExportBlob, deleteExport } from '../lib/db';
import type { ExportRecord } from '../lib/types';
import { fmtBytes, download, share, fmtTime } from '../lib/media';
import { Btn, Modal } from '../components/ui';
import { useNav } from '../store/app';
import { useT } from '../i18n';

export default function Exports() {
  const t = useT();
  const go = useNav((s) => s.go);
  const [loaded, setLoaded] = useState(false);
  const [list, setList] = useState<ExportRecord[]>([]);
  const [preview, setPreview] = useState<{ rec: ExportRecord; url: string } | null>(null);
  const [del, setDel] = useState<ExportRecord | null>(null);
  const refresh = () => void listExports().then((l) => { setList(l); setLoaded(true); });
  useEffect(refresh, []);
  const get = async (r: ExportRecord) => (await getExportBlob(r.id))!;
  const Icon = (r: ExportRecord) => (r.mime.startsWith('video') || r.mime === 'image/gif' ? Film : r.mime.startsWith('audio') ? Music : ImageIcon);
  return (
    <Page title={t('My Exports')}>
      {loaded && !list.length && (
        <div className="text-center card p-8">
          <p className="text-white/60">{t('No exports yet. Exported videos, photos and audio are kept here on this device.')}</p>
          <div className="flex flex-wrap justify-center gap-2 mt-4">
            <Btn kind="primary" onClick={() => go({ name: 'home' })}><Plus size={16} />{t('Create')}</Btn>
            <Btn kind="soft" onClick={() => go({ name: 'toolbox' })}><Wrench size={16} />{t('Editing Toolbox')}</Btn>
          </div>
        </div>
      )}
      <div className="grid gap-2">
        {list.map((r) => { const I = Icon(r); return (
          <div key={r.id} className="card p-3 flex items-center gap-3">
            <button className="w-16 h-12 rounded-lg bg-ink-950 overflow-hidden shrink-0 flex items-center justify-center" onClick={async () => setPreview({ rec: r, url: URL.createObjectURL(await get(r)) })} aria-label={t('Preview {name}', { name: r.name })}>
              {r.thumb ? <img src={r.thumb} alt="" className="w-full h-full object-cover" /> : <I size={20} className="text-white/40" />}
            </button>
            <div className="flex-1 min-w-0">
              <div className="text-sm truncate">{r.name}</div>
              <div className="text-[11px] text-white/50">{fmtBytes(r.size)}{r.width ? ` · ${r.width}×${r.height}` : ''}{r.duration ? ` · ${fmtTime(r.duration)}` : ''}{r.fps ? ` · ${r.fps} fps` : ''} · {new Date(r.createdAt).toLocaleString()}</div>
            </div>
            <Btn title={t('Share')} onClick={async () => share(await get(r), r.name)}><Share2 size={16} /></Btn>
            <Btn title={t('Save to device')} onClick={async () => download(await get(r), r.name)}><Download size={16} /></Btn>
            <Btn title={t('Delete')} onClick={() => setDel(r)}><Trash2 size={16} /></Btn>
          </div>
        ); })}
      </div>
      <Modal open={!!preview} onClose={() => { if (preview) URL.revokeObjectURL(preview.url); setPreview(null); }} title={preview?.rec.name ?? ''} wide>
        {preview && (preview.rec.mime.startsWith('video') ? <video src={preview.url} controls playsInline className="w-full rounded-xl bg-black max-h-[70vh]" />
          : preview.rec.mime.startsWith('audio') ? <audio src={preview.url} controls className="w-full" />
          : <img src={preview.url} alt="" className="w-full rounded-xl checker max-h-[70vh] object-contain" />)}
      </Modal>
      <Modal open={!!del} onClose={() => setDel(null)} title={t('Delete export?')}>
        <p className="text-sm text-white/70">{t('This removes the copy stored in Cut Sempoi. Files you already saved to your device are not affected.')}</p>
        <div className="flex justify-end gap-2 mt-4"><Btn onClick={() => setDel(null)}>{t('Cancel')}</Btn><Btn kind="danger" onClick={async () => { await deleteExport(del!.id); setDel(null); refresh(); }}>{t('Delete')}</Btn></div>
      </Modal>
    </Page>
  );
}
