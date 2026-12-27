import { useState } from 'react';
import { Plus, Upload, Download, Trash2 } from 'lucide-react';
import type { VideoProject, SubtitleStyle } from '../lib/types';
import { Btn, Seg, Slider, Field, inputCls } from '../components/ui';
import { parseSubtitles, toSRT, toVTT } from '../lib/subtitles';
import { pickFiles, download, fmtTime } from '../lib/media';
import { uid } from '../lib/db';
import { toast } from '../store/app';
import { FONTS } from './panels';

type Upd = (fn: (p: VideoProject) => VideoProject, merge?: string) => void;

/** Seconds box that lets you type freely (the shown text is only tidied up when you leave it). */
function Seconds({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  return <input type="number" step={0.1} min={0} inputMode="decimal" className={inputCls + ' !w-24 !py-1'} aria-label={label} value={text ?? value.toFixed(1)} onBlur={() => setText(null)}
    onChange={(e) => { setText(e.target.value); const v = parseFloat(e.target.value); if (isFinite(v)) onChange(v); }} />;
}

export function CaptionsPanel({ p, update, time, selId, onSelect }: { p: VideoProject; update: Upd; time: number; selId?: string; onSelect: (id: string) => void }) {
  const st = p.subtitleStyle;
  const setSt = (patch: Partial<SubtitleStyle>, m?: string) => update((q) => { q.subtitleStyle = { ...q.subtitleStyle, ...patch }; return q; }, m);
  const add = () => {
    const id = uid();
    update((q) => { q.subtitles.push({ id, start: time, end: time + 2, text: 'New caption' }); q.subtitles.sort((a, b) => a.start - b.start); return q; });
    onSelect(id);
  };
  const imp = async () => {
    const [f] = await pickFiles('.srt,.vtt,text/vtt', false);
    if (!f) return;
    try {
      const subs = parseSubtitles(await f.text());
      update((q) => { q.subtitles = [...q.subtitles, ...subs].sort((a, b) => a.start - b.start); return q; });
      toast(`${subs.length} captions imported`, 'ok');
    } catch (e) { toast((e as Error).message, 'error'); }
  };
  const list = selId ? p.subtitles.filter((s) => s.id === selId) : p.subtitles;
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <Btn kind="primary" onClick={add}><Plus size={14} />Add at {fmtTime(time)}</Btn>
        <Btn kind="soft" onClick={imp}><Upload size={14} />Import SRT / VTT</Btn>
        <Btn kind="soft" disabled={!p.subtitles.length} onClick={() => download(new Blob([toSRT(p.subtitles)], { type: 'text/plain' }), `${p.name}.srt`)}><Download size={14} />SRT</Btn>
        <Btn kind="soft" disabled={!p.subtitles.length} onClick={() => download(new Blob([toVTT(p.subtitles)], { type: 'text/vtt' }), `${p.name}.vtt`)}><Download size={14} />VTT</Btn>
      </div>
      <div className="mt-3 space-y-2 max-h-48 overflow-y-auto">
        {list.map((s) => (
          <div key={s.id} className={`card p-2 ${s.id === selId ? 'border-turq/50' : ''}`}>
            <div className="flex gap-2 items-center text-xs">
              <Seconds label="Start time" value={s.start} onChange={(v) => update((q) => { const x = q.subtitles.find((y) => y.id === s.id)!; x.start = Math.max(0, Math.min(v, x.end - 0.1)); return q; }, 'cs' + s.id)} />
              <span>→</span>
              <Seconds label="End time" value={s.end} onChange={(v) => update((q) => { const x = q.subtitles.find((y) => y.id === s.id)!; x.end = Math.max(x.start + 0.1, v); return q; }, 'ce' + s.id)} />
              <div className="flex-1" />
              <Btn title="Delete caption" onClick={() => update((q) => { q.subtitles = q.subtitles.filter((x) => x.id !== s.id); return q; })}><Trash2 size={14} /></Btn>
            </div>
            <textarea rows={2} className={inputCls + ' mt-1'} value={s.text} aria-label="Caption text" onFocus={() => onSelect(s.id)} onChange={(e) => update((q) => { q.subtitles.find((y) => y.id === s.id)!.text = e.target.value; return q; }, 'ct' + s.id)} />
          </div>
        ))}
        {!p.subtitles.length && <p className="text-xs text-white/50">No captions yet. Add them manually or import an SRT/VTT file. English and Bahasa Melayu text are both supported.</p>}
      </div>
      {p.subtitles.length > 0 && <div className="mt-3">
        <Field label="Caption style">
          <Seg value={st.style} options={[{ v: 'plain', label: 'Plain' }, { v: 'box', label: 'Box' }, { v: 'karaoke', label: 'Karaoke' }, { v: 'word', label: 'Word highlight' }]} onChange={(v) => setSt({ style: v })} />
        </Field>
        <div className="grid sm:grid-cols-2 gap-x-6">
          <Slider label="Size" min={20} max={160} value={st.size} onChange={(v) => setSt({ size: v }, 'ss')} />
          <Slider label="Vertical position" min={0.05} max={0.95} step={0.01} value={st.y} onChange={(v) => setSt({ y: v }, 'sy')} />
          <Slider label="Outline" min={0} max={20} value={st.stroke} onChange={(v) => setSt({ stroke: v }, 'sst')} />
        </div>
        <div className="flex flex-wrap gap-3 text-xs items-center">
          <label className="flex items-center gap-1">Text<input type="color" value={st.color} onChange={(e) => setSt({ color: e.target.value })} /></label>
          <label className="flex items-center gap-1">Highlight<input type="color" value={st.highlight} onChange={(e) => setSt({ highlight: e.target.value })} /></label>
          <label className="flex items-center gap-1">Outline<input type="color" value={st.strokeColor} onChange={(e) => setSt({ strokeColor: e.target.value })} /></label>
          <select className={inputCls + ' !w-40 !py-1'} value={st.font} onChange={(e) => setSt({ font: e.target.value })} aria-label="Caption font">{FONTS.map((f) => <option key={f}>{f}</option>)}</select>
        </div>
        <p className="text-[11px] text-white/50 mt-2">Captions are burned into the exported video exactly as shown.</p>
      </div>}
    </div>
  );
}
