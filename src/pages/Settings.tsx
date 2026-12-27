import AppFooter from '../components/AppFooter';
import { useEffect, useState } from 'react';
import { ShieldCheck, Cpu, HardDrive, Languages, Info, Trash2, Bug, Copy } from 'lucide-react';
import { readErrors, clearErrors, deviceInfo } from '../lib/errorLog';
import Page from '../components/Page';
import { Btn, Modal, Seg } from '../components/ui';
import { useLang, useT, trCount } from '../i18n';
import { requestPersistence, clearAll, listProjects, listExports } from '../lib/db';
import { useStorageInfo } from '../lib/useStorage';
import { fmtBytes } from '../lib/media';
import { getFx } from '../lib/glfx';
import { findVideoConfig, hasWebCodecs } from '../lib/exportVideo';
import { toast } from '../store/app';

export default function Settings() {
  const t = useT();
  const { lang, setLang } = useLang();
  const { info: st, reload: reloadStorage } = useStorageInfo();
  const [counts, setCounts] = useState<{ projects: number; exports: number } | null>(null);
  const [persist, setPersist] = useState<boolean | null>(null);
  const [caps, setCaps] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    void Promise.all([listProjects(), listExports()]).then(([p, e]) => setCounts({ projects: p.length, exports: e.length }));
    void navigator.storage?.persisted?.().then(setPersist);
    void (async () => {
      const fx = getFx();
      const c: Record<string, string> = {
        'WebGL effects': fx ? `Yes (max texture {n}px)|${fx.maxSize}` : 'No — effects disabled',
        'WebCodecs (fast export)': hasWebCodecs() ? 'Yes' : 'No — real-time export fallback',
        WebGPU: 'gpu' in navigator ? 'Available' : 'Not available',
        'Device memory': (navigator as any).deviceMemory ? `{n} GB (approx.)|${(navigator as any).deviceMemory}` : 'Unknown',
        'CPU threads': String(navigator.hardwareConcurrency ?? '?'),
      };
      for (const [label, w, h] of [['1080p H.264 export', 1920, 1080], ['4K H.264 export', 3840, 2160], ['4K HEVC export', 3840, 2160], ['4K VP9 export', 3840, 2160], ['4K AV1 export', 3840, 2160]] as const) {
        const codec = label.includes('HEVC') ? 'hevc' : label.includes('VP9') ? 'vp9' : label.includes('AV1') ? 'av1' : 'avc';
        c[label] = (await findVideoConfig(codec, w, h, 30, 20_000_000)) ? 'Supported' : 'Not supported on this device';
      }
      setCaps(c);
    })();
  }, []);

  return (
    <Page title={t('Settings')}>
      <section className="card p-4 mb-3">
        <h2 className="flex items-center gap-2 font-semibold mb-3"><Languages size={18} className="text-turq" />{t('Language')}</h2>
        <Seg value={lang} options={[{ v: 'en', label: 'English' }, { v: 'ms', label: 'Bahasa Melayu' }]} onChange={setLang} />
      </section>

      <section className="card p-4 mb-3">
        <h2 className="flex items-center gap-2 font-semibold mb-3"><HardDrive size={18} className="text-turq" />{t('Storage')}</h2>
        <p className="text-sm" role="status" data-testid="storage-status" data-status={st.status}>{t('Storage used')}:{' '}
          {st.status === 'loading' ? t('Calculating storage…')
            : st.status === 'ready' ? <><b>{fmtBytes(st.usage)}</b>{st.usage === 0 ? ` · ${t('Nothing stored yet')}` : ''}{st.quota ? ` ${t('of {quota} available to this app', { quota: fmtBytes(st.quota) })}` : ''}</>
            : `${t('Storage size is not available in this browser.')}${st.status === 'failed' ? ` (${st.error})` : ''}`}</p>
        <p className="text-xs text-white/50 mt-1">{counts ? `${trCount(counts.projects, '{n} project', '{n} projects')} · ${trCount(counts.exports, '{n} export', '{n} exports')}` : t('Checking…')}</p>
        <div className="flex flex-wrap gap-2 mt-3">
          <Btn kind="soft" disabled={!!persist} onClick={async () => { const ok = await requestPersistence(); setPersist(ok); toast(t(ok ? 'Storage is now persistent' : 'The browser did not allow persistent storage'), ok ? 'ok' : 'error'); }}>
            {t(persist ? 'Persistent storage: on' : 'Keep my data (persistent storage)')}
          </Btn>
          <Btn kind="soft" onClick={async () => {
            if ('caches' in window) for (const k of await caches.keys()) if (!k.includes('workbox') && !k.includes('precache')) await caches.delete(k);
            toast(t('Temporary cache cleared'), 'ok');
          }}>{t('Clear temporary cache')}</Btn>
          <Btn kind="danger" onClick={() => setConfirm(true)}><Trash2 size={14} />{t('Clear all data')}</Btn>
        </div>
      </section>

      <section className="card p-4 mb-3">
        <h2 className="flex items-center gap-2 font-semibold mb-3"><Cpu size={18} className="text-turq" />{t('This device')}</h2>
        <dl className="grid grid-cols-2 gap-y-1 text-xs">
          {Object.entries(caps).map(([k, v]) => { const [key, n] = v.split('|'); return <div key={k} className="contents"><dt className="text-white/60">{t(k)}</dt><dd className={v.startsWith('No') || v.startsWith('Not') ? 'text-amber-300' : 'text-white'}>{t(key, { n: n ?? '' })}</dd></div>; })}
          {!Object.keys(caps).length && <dd className="text-white/50">{t('Checking…')}</dd>}
        </dl>
      </section>

      <section className="card p-4 mb-3">
        <h2 className="flex items-center gap-2 font-semibold mb-2"><ShieldCheck size={18} className="text-turq" />{t('Privacy')}</h2>
        <ul className="text-sm text-white/70 list-disc pl-5 space-y-1">
          <li>{t('All editing happens on this device. Your media is never uploaded.')}</li>
          <li>{t('No account, no ads, no tracking, no analytics.')}</li>
          <li>{t('Free with no watermark, subscriptions or limits.')}</li>
        </ul>
      </section>

      <ErrorLogCard />

      <section className="card p-4">
        <h2 className="flex items-center gap-2 font-semibold mb-2"><Info size={18} className="text-turq" />{t('About')}</h2>
        <p className="text-sm">Cut Sempoi v{__APP_VERSION__} — {t('Easy Edits, Stunning Results!')}</p>
        <p className="text-xs text-white/50 mt-1">{t('Open-source libraries: React, Zustand, idb, Lucide, mp4-muxer, webm-muxer (MIT/ISC licences). See LICENSES.md.')}</p>
        <AppFooter className="mt-3 pt-3 border-t border-white/10" />
      </section>

      <Modal open={confirm} onClose={() => setConfirm(false)} title={t('Delete all Cut Sempoi data?')}>
        <p className="text-sm text-white/70">{t('All projects, imported media copies, exports, presets and settings stored in Cut Sempoi will be permanently removed from this device. Your original photos and videos in your gallery are not touched.')}</p>
        <div className="flex justify-end gap-2 mt-4">
          <Btn onClick={() => setConfirm(false)}>{t('Cancel')}</Btn>
          <Btn kind="danger" onClick={async () => { await clearAll(); setConfirm(false); toast(t('All data deleted'), 'ok'); void reloadStorage(); setCounts({ projects: 0, exports: 0 }); }}>{t('Delete everything')}</Btn>
        </div>
      </Modal>
    </Page>
  );
}

function ErrorLogCard() {
  const t = useT();
  const [list, setList] = useState(readErrors);
  const text = `${deviceInfo()}\n\n${list.map((e) => `[${e.at}] (${e.where}) ${e.msg}`).join('\n\n') || 'No errors recorded.'}`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); toast(t('Error report copied. Paste it to your developer.'), 'ok'); }
    catch { toast(t('Could not copy automatically. Select the text and copy it.')); }
  };
  return (
    <section className="card p-4">
      <h2 className="flex items-center gap-2 font-semibold mb-2"><Bug size={18} className="text-turq" />{t('Error report')}</h2>
      <p className="text-xs text-white/60 mb-2">{list.length ? trCount(list.length, '{n} error recorded on this device.', '{n} errors recorded on this device.') : t('No errors recorded.')} {t('Kept only on this device; nothing is sent anywhere.')}</p>
      <textarea readOnly value={text} className="w-full h-32 rounded-xl bg-ink-950 border border-white/10 p-2 text-[10px] font-mono" />
      <div className="flex gap-2 mt-2">
        <Btn kind="primary" onClick={copy}><Copy size={16} />{t('Copy error report')}</Btn>
        <Btn onClick={() => { clearErrors(); setList([]); }}>{t('Clear')}</Btn>
      </div>
    </section>
  );
}
