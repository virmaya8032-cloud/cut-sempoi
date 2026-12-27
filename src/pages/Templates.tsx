import { useState } from 'react';
import { Film, Image as ImageIcon, Music, Play } from 'lucide-react';
import Page from '../components/Page';
import { Btn, Modal } from '../components/ui';
import { VIDEO_TEMPLATES, PHOTO_TEMPLATES, TEMPLATE_CATEGORIES, buildVideoFromTemplate, applyPhotoTemplate, type VideoTemplate, type PhotoTemplate } from '../lib/templates';
import { pickFiles } from '../lib/media';
import { importMany } from './Home';
import { saveProject } from '../lib/db';
import { createPhotoProject } from '../lib/projects';
import { useNav, toast } from '../store/app';
import { decodeMedia } from '../lib/audioMix';
import { detectBeats, cutsFromBeats } from '../lib/beats';
import type { MediaMeta } from '../lib/types';
import { TemplateLivePreview } from './TemplatePreview';
import { TemplateThumb, useTemplateThumb } from './TemplateThumb';
import { FILTERS, TRANSITIONS } from '../lib/presets';
import { useT } from '../i18n';

function PhotoTemplatePreview({ id }: { id: string }) {
  const src = useTemplateThumb('photo', id);
  return src ? <img src={src} alt="" data-template-photo-preview className="mx-auto max-h-[42vh] rounded-xl" /> : <div className="h-64 rounded-xl bg-white/5 animate-pulse" />;
}

export async function beatCuts(music: MediaMeta, count: number, minLen: number) {
  const buf = await decodeMedia(music.id);
  if (!buf) return undefined;
  return cutsFromBeats(detectBeats(buf, minLen * 0.8), count, minLen, minLen * 1.5);
}

export default function Templates({ kind }: { kind: 'video' | 'photo' }) {
  const go = useNav((s) => s.go);
  const tt = useT();
  const [cat, setCat] = useState<string>('All');
  const [pick, setPick] = useState<VideoTemplate | PhotoTemplate | null>(() => {
    // the home screen's "Trending" row opens a template directly
    const id = sessionStorage.getItem('cs-template'); sessionStorage.removeItem('cs-template');
    return (kind === 'video' ? VIDEO_TEMPLATES : PHOTO_TEMPLATES).find((t) => t.id === id) ?? null;
  });
  const [busy, setBusy] = useState('');
  const list = (kind === 'video' ? VIDEO_TEMPLATES : PHOTO_TEMPLATES).filter((t) => cat === 'All' || t.cat === cat);

  // iPhone/iPad allow one file picker per tap, so music is chosen with its own button after the media.
  const [musicStep, setMusicStep] = useState<{ tpl: VideoTemplate; media: MediaMeta[] } | null>(null);

  const finishVideoTpl = async (tpl: VideoTemplate, media: MediaMeta[], music?: MediaMeta) => {
    if (music && tpl.beat) setBusy('Analysing music beats…');
    const cuts = music && tpl.beat ? await beatCuts(music, media.length, Math.max(0.4, tpl.per * 0.7)) : undefined;
    setBusy('Building your video…');
    const p = buildVideoFromTemplate(tpl, media, music, cuts);
    await saveProject(p);
    setBusy('');
    toast(cuts ? 'Cuts synced to the music beat. Everything is editable.' : 'Template applied. Tap any text to change it.', 'ok');
    go({ name: 'video', id: p.id });
  };
  const applyVideoTpl = async (tpl: VideoTemplate, withMusic: boolean) => {
    const files = await pickFiles('image/*,video/*');
    if (!files.length) return;
    setBusy('Importing your media…');
    const media = (await importMany(files)).filter((m) => m.kind !== 'audio');
    setBusy('');
    if (!media.length) return;
    if (withMusic) { setMusicStep({ tpl, media }); return; }
    await finishVideoTpl(tpl, media);
  };
  const chooseMusic = async () => {
    if (!musicStep) return;
    const { tpl, media } = musicStep;
    const mf = await pickFiles('audio/*,.mp3,.wav,.m4a,.aac,.ogg', false);
    setMusicStep(null);
    if (mf.length) setBusy('Importing music…');
    const music = (await importMany(mf)).find((m) => m.kind === 'audio');
    await finishVideoTpl(tpl, media, music);
  };
  const applyPhotoTpl = async (tpl: PhotoTemplate) => {
    const [f] = await pickFiles('image/*', false);
    if (!f) return;
    setBusy('Importing…');
    const [m] = await importMany([f]);
    if (!m) { setBusy(''); return; }
    const p = applyPhotoTemplate(await createPhotoProject(m), tpl);
    await saveProject(p);
    setBusy('');
    go({ name: 'photo', id: p.id });
  };

  return (
    <Page title={kind === 'video' ? 'Video Templates' : 'Photo Templates'}>
      <div className="flex gap-1 overflow-x-auto no-scrollbar pb-3">
        {['All', ...TEMPLATE_CATEGORIES].map((c) => <button key={c} onClick={() => setCat(c)} className={`px-3 py-1 rounded-full text-xs whitespace-nowrap ${cat === c ? 'bg-turq text-ink-950' : 'bg-ink-700 text-white/70'}`}>{c}</button>)}
      </div>
      {busy && <p className="text-turq text-sm mb-3">{busy}</p>}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {list.map((t) => {
          const vt = kind === 'video' ? (t as VideoTemplate) : null;
          const colors = vt?.colors ?? ['#ff2d95', '#9d3bff'];
          return (
            <button key={t.id} data-template={t.id} onClick={() => setPick(t)} className="card overflow-hidden text-left hover:border-turq/50 transition">
              <div className="aspect-[4/5] relative" style={{ background: `linear-gradient(135deg, ${colors[0]}33, ${colors[1]}55), #12121f` }}>
                <TemplateThumb kind={kind} id={t.id} />
                <span className="absolute bottom-2 right-2 grid place-items-center w-7 h-7 rounded-full bg-black/60">{kind === 'video' ? <Play size={14} /> : <ImageIcon size={14} />}</span>
                {vt && <span className="absolute bottom-2 left-2 text-[10px] bg-black/60 rounded px-1.5">{vt.aspect.join(':')} · {vt.beat ? tt('beat sync') : tt('{n}s/photo', { n: vt.per })}</span>}
              </div>
              <div className="p-2"><div className="text-xs font-medium">{t.name}</div><div className="text-[10px] text-white/50">{t.cat}</div></div>
            </button>
          );
        })}
      </div>
      <p className="text-[11px] text-white/40 mt-4">All templates are original designs. After applying, every clip, text, effect and timing stays fully editable.</p>
      <Modal open={!!pick} onClose={() => setPick(null)} title={pick?.name ?? ''}>
        {pick && kind === 'video' && (
          <div className="space-y-3 text-sm">
            <TemplateLivePreview tpl={pick as VideoTemplate} />
            <TemplateFacts tpl={pick as VideoTemplate} />
            <p className="text-white/70">{tt('1. Choose your photos/videos. 2. Optionally choose music. 3. Edit text and export.')}{(pick as VideoTemplate).beat ? ' ' + tt('Cuts follow the music beat.') : ''}</p>
            <div className="sticky bottom-0 bg-ink-800 py-2 flex flex-wrap gap-2 justify-end">
              <Btn kind="soft" onClick={() => { const t = pick as VideoTemplate; setPick(null); void applyVideoTpl(t, false); }}><Film size={16} />{tt('Use with my media')}</Btn>
              <Btn kind="primary" onClick={() => { const t = pick as VideoTemplate; setPick(null); void applyVideoTpl(t, true); }}><Music size={16} />{tt('Media + music')}</Btn>
            </div>
          </div>
        )}
        {pick && kind === 'photo' && (
          <div className="space-y-3 text-sm">
            <PhotoTemplatePreview id={pick.id} />
            <p className="text-[11px] text-white/50">{tt('Sample pictures. Your own photos and videos replace them.')}</p>
            <p className="text-white/70">{tt("Choose a photo. The template's filter, frame and text layers are added — all editable in the photo editor.")}</p>
            <div className="sticky bottom-0 bg-ink-800 py-2 flex justify-end"><Btn kind="primary" onClick={() => { const t = pick as PhotoTemplate; setPick(null); void applyPhotoTpl(t); }}><ImageIcon size={16} />{tt('Use with my photo')}</Btn></div>
          </div>
        )}
      </Modal>
      <Modal open={!!musicStep} onClose={() => { const m = musicStep; setMusicStep(null); if (m) void finishVideoTpl(m.tpl, m.media); }} title="Step 2: choose music">
        <p className="text-sm text-white/70">{musicStep?.media.length} photo(s)/video(s) added. Now choose a song{musicStep?.tpl.beat ? ' — cuts will follow its beat' : ''}.</p>
        <div className="flex flex-wrap gap-2 justify-end mt-4">
          <Btn kind="soft" onClick={() => { const m = musicStep!; setMusicStep(null); void finishVideoTpl(m.tpl, m.media); }}>Skip music</Btn>
          <Btn kind="primary" onClick={chooseMusic}><Music size={16} />Choose music</Btn>
        </div>
      </Modal>
    </Page>
  );
}

function TemplateFacts({ tpl }: { tpl: VideoTemplate }) {
  const t = useT();
  const filter = FILTERS.find((f) => f.id === tpl.filter)?.name;
  const trs = tpl.transitions.map((id) => TRANSITIONS.find((x) => x.id === id)?.name ?? id).join(', ');
  const chip = 'rounded-full bg-white/10 px-2 py-0.5';
  return (
    <div className="flex flex-wrap gap-1.5 text-[11px] text-white/75">
      <span className={chip}>{tpl.aspect.join(':')}</span>
      <span className={chip}>{tpl.beat ? t('Beat sync') : t('{n}s per photo', { n: tpl.per })}</span>
      {filter && <span className={chip}>{t('Filter')}: {filter}</span>}
      {trs && <span className={chip}>{t('Transitions')}: {trs}</span>}
      {tpl.texts.length > 0 && <span className={chip}>{t('{n} editable text(s)', { n: tpl.texts.length })}</span>}
    </div>
  );
}
