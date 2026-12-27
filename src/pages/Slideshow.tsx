import { useState } from 'react';
import { Images, Music, Wand2, X } from 'lucide-react';
import Page from '../components/Page';
import { Btn, Seg, Slider, Field } from '../components/ui';
import { pickFiles } from '../lib/media';
import { importMany } from './Home';
import { VIDEO_TEMPLATES, buildVideoFromTemplate } from '../lib/templates';
import { saveProject } from '../lib/db';
import { useNav, toast } from '../store/app';
import { beatCuts } from './Templates';
import type { MediaMeta } from '../lib/types';

const STYLES: { id: string; name: string; tpl: string }[] = [
  { id: 'cinematic', name: 'Cinematic', tpl: 'v-cine' }, { id: 'wedding', name: 'Wedding', tpl: 'v-wed' },
  { id: 'birthday', name: 'Birthday', tpl: 'v-bday' }, { id: 'family', name: 'Family', tpl: 'v-family' }, { id: 'travel', name: 'Travel', tpl: 'v-travel' },
];

export default function Slideshow() {
  const go = useNav((s) => s.go);
  const [photos, setPhotos] = useState<MediaMeta[]>([]);
  const [music, setMusic] = useState<MediaMeta | null>(null);
  const [style, setStyle] = useState('cinematic');
  const [per, setPer] = useState(3);
  const [beat, setBeat] = useState(true);
  const [order, setOrder] = useState<'as-is' | 'name' | 'shuffle'>('as-is');
  const [aspect, setAspect] = useState<'16:9' | '9:16' | '1:1'>('16:9');
  const [short, setShort] = useState(1080);
  const [busy, setBusy] = useState('');

  const add = async () => { setBusy('Importing photos…'); const m = (await importMany(await pickFiles('image/*'))).filter((x) => x.kind === 'image'); setPhotos((p) => [...p, ...m]); setBusy(''); };
  const create = async () => {
    if (photos.length < 2) { toast('Add at least 2 photos', 'error'); return; }
    let list = [...photos];
    if (order === 'name') list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    if (order === 'shuffle') list = list.map((x) => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    const base = VIDEO_TEMPLATES.find((t) => t.id === STYLES.find((s) => s.id === style)!.tpl)!;
    const [aw, ah] = aspect.split(':').map(Number) as [number, number];
    const tpl = { ...base, per, aspect: [aw, ah] as [number, number], kenBurns: true, beat };
    setBusy(music && beat ? 'Matching photos to the music beat…' : 'Creating slideshow…');
    const cuts = music && beat ? await beatCuts(music, list.length, Math.max(0.8, per * 0.6)) : undefined;
    const p = buildVideoFromTemplate(tpl, list, music ?? undefined, cuts, short);
    p.name = `${STYLES.find((s) => s.id === style)!.name} slideshow`;
    await saveProject(p);
    setBusy('');
    go({ name: 'video', id: p.id });
  };

  return (
    <Page title="Photo Slideshow">
      <div className="card p-4 space-y-3">
        <div className="flex flex-wrap gap-2">
          <Btn kind="primary" onClick={add}><Images size={16} />Add photos ({photos.length})</Btn>
          <Btn kind="soft" onClick={async () => { const m = (await importMany(await pickFiles('audio/*,.mp3,.wav,.m4a,.aac,.ogg', false))).find((x) => x.kind === 'audio'); if (m) setMusic(m); }}><Music size={16} />{music ? music.name : 'Add music'}</Btn>
          {music && <Btn title="Remove music" onClick={() => setMusic(null)}><X size={16} /></Btn>}
        </div>
        {photos.length > 0 && (
          <div className="flex gap-2 overflow-x-auto no-scrollbar">
            {photos.map((m, i) => (
              <div key={m.id} className="relative shrink-0">
                <img src={m.thumb} alt="" className="h-16 rounded-lg" />
                <button className="absolute -top-1 -right-1 bg-black/70 rounded-full p-0.5" aria-label="Remove photo" onClick={() => setPhotos(photos.filter((_, j) => j !== i))}><X size={12} /></button>
              </div>
            ))}
          </div>
        )}
        <Field label="Style"><Seg value={style} options={STYLES.map((s) => ({ v: s.id, label: s.name }))} onChange={setStyle} /></Field>
        <Field label="Order"><Seg value={order} options={[{ v: 'as-is', label: 'As added' }, { v: 'name', label: 'By name/date' }, { v: 'shuffle', label: 'Shuffle' }]} onChange={setOrder} /></Field>
        <Field label="Aspect ratio"><Seg value={aspect} options={[{ v: '16:9', label: '16:9' }, { v: '9:16', label: '9:16' }, { v: '1:1', label: '1:1' }]} onChange={setAspect} /></Field>
        <Field label="Canvas resolution"><Seg value={short} options={[{ v: 720, label: '720p' }, { v: 1080, label: '1080p' }, { v: 1440, label: '1440p' }, { v: 2160, label: '4K' }]} onChange={setShort} /></Field>
        <Slider label="Seconds per photo" min={0.5} max={10} step={0.1} value={per} onChange={setPer} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={beat} onChange={(e) => setBeat(e.target.checked)} />Match cuts to the music beat (when music is added)</label>
        <p className="text-xs text-white/50">Photos get a Ken Burns zoom-and-pan and automatic transitions. You can edit everything afterwards and export up to 4K.</p>
        {busy ? <p className="text-turq text-sm">{busy}</p> : <Btn kind="primary" onClick={create} disabled={photos.length < 2}><Wand2 size={16} />Create slideshow</Btn>}
      </div>
    </Page>
  );
}
