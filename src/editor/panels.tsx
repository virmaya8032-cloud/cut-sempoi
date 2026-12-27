// Tool panels for the video editor.
import { useState } from 'react';
import { Trash2, Plus, Diamond, Copy, ClipboardPaste, Save, Upload } from 'lucide-react';
import type { Adjust, AudioClip, Clip, ClipMask, Overlay, VideoProject, Keyframe } from '../lib/types';
import { neutralAdjust } from '../lib/types';
import { FILTERS, FILTER_CATEGORIES, EFFECTS, TRANSITIONS, TEXT_ANIMS, SPEED_PRESETS, ASPECTS, sizeFor, CLIP_ANIMS, MASK_SHAPES } from '../lib/presets';
import { layoutMain, clipDuration, applySpeedCurve, removeSpeedCurve } from '../lib/timeline';
import { Btn, Slider, Seg, Field, inputCls } from '../components/ui';
import { uid, kvGet, kvSet } from '../lib/db';
import { parseCube, getFx } from '../lib/glfx';
import { pickFiles } from '../lib/media';
import { toast } from '../store/app';
import { useT } from '../i18n';
import LookGrid from './LookGrid';
import { CROP_RATIOS, cropForRatio, type CropRatio } from './CropOverlay';

type Upd = (fn: (p: VideoProject) => VideoProject, merge?: string) => void;

export const ADJUST_FIELDS: { k: keyof Adjust; label: string; min: number; max: number }[] = [
  { k: 'brightness', label: 'Brightness', min: -100, max: 100 }, { k: 'contrast', label: 'Contrast', min: -100, max: 100 },
  { k: 'saturation', label: 'Saturation', min: -100, max: 100 }, { k: 'exposure', label: 'Exposure', min: -100, max: 100 },
  { k: 'highlights', label: 'Highlights', min: -100, max: 100 }, { k: 'shadows', label: 'Shadows', min: -100, max: 100 },
  { k: 'temperature', label: 'Temperature (white balance)', min: -100, max: 100 }, { k: 'tint', label: 'Tint', min: -100, max: 100 },
  { k: 'vibrance', label: 'Vibrance', min: -100, max: 100 }, { k: 'clarity', label: 'Clarity', min: -100, max: 100 },
  { k: 'sharpen', label: 'Sharpness', min: 0, max: 100 }, { k: 'hue', label: 'Hue', min: -180, max: 180 },
  { k: 'fade', label: 'Fade', min: 0, max: 100 }, { k: 'vignette', label: 'Vignette', min: 0, max: 100 },
  { k: 'grain', label: 'Grain', min: 0, max: 100 }, { k: 'blur', label: 'Blur', min: 0, max: 100 },
  { k: 'denoise', label: 'Noise reduction', min: 0, max: 100 },
];

// clipboard for copy/paste adjustments (shared between video clips and photos)
let adjustClipboard: { adjust: Adjust; filter?: string; filterStrength: number } | null = null;
export const getAdjustClipboard = () => adjustClipboard;
export const setAdjustClipboard = (v: typeof adjustClipboard) => { adjustClipboard = v; };

export function AdjustPanel({ adjust, onChange, onReset, extra }: { adjust: Adjust; onChange: (k: keyof Adjust, v: number) => void; onReset: () => void; extra?: React.ReactNode }) {
  const [presetName, setPresetName] = useState('');
  return (
    <div>
      <div className="flex flex-wrap gap-2 mb-2">
        <Btn kind="soft" onClick={onReset}>Reset</Btn>
        {extra}
      </div>
      <div className="grid sm:grid-cols-2 gap-x-6">
        {ADJUST_FIELDS.map((f) => <Slider key={f.k} label={f.label} min={f.min} max={f.max} value={adjust[f.k] ?? 0} onChange={(v) => onChange(f.k, v)} onReset={() => onChange(f.k, 0)} />)}
      </div>
      <div className="flex gap-2 mt-2">
        <input className={inputCls} placeholder="Preset name" value={presetName} onChange={(e) => setPresetName(e.target.value)} />
        <Btn kind="soft" disabled={!presetName.trim()} onClick={async () => {
          const list = (await kvGet<{ id: string; name: string; adjust: Adjust }[]>('adjust-presets')) ?? [];
          list.push({ id: uid(), name: presetName.trim(), adjust });
          await kvSet('adjust-presets', list);
          setPresetName('');
          toast('Preset saved', 'ok');
        }}><Save size={14} />Save preset</Btn>
      </div>
      <SavedPresets onApply={(a) => ADJUST_FIELDS.forEach((f) => onChange(f.k, a[f.k] ?? 0))} />
    </div>
  );
}

function SavedPresets({ onApply }: { onApply: (a: Adjust) => void }) {
  const [list, setList] = useState<{ id: string; name: string; adjust: Adjust }[] | null>(null);
  if (list === null) { void kvGet<{ id: string; name: string; adjust: Adjust }[]>('adjust-presets').then((l) => setList(l ?? [])); return null; }
  if (!list.length) return null;
  return (
    <div className="flex flex-wrap gap-2 mt-2">
      {list.map((p) => (
        <span key={p.id} className="inline-flex items-center rounded-lg bg-ink-700 text-xs">
          <button className="px-2 py-1" onClick={() => onApply({ ...neutralAdjust(), ...p.adjust })}>{p.name}</button>
          <button className="px-1 text-white/40 hover:text-red-400" aria-label="Delete preset" onClick={async () => { const l = list.filter((x) => x.id !== p.id); await kvSet('adjust-presets', l); setList(l); }}>×</button>
        </span>
      ))}
    </div>
  );
}

export function FilterPanel({ value, strength, onPick, onStrength, onApplyAll }: { value?: string; strength: number; onPick: (id?: string) => void; onStrength: (v: number) => void; onApplyAll?: () => void }) {
  const [cat, setCat] = useState(FILTER_CATEGORIES[0]);
  const [luts, setLuts] = useState<{ id: string; name: string }[] | null>(null);
  if (luts === null) void kvGet<{ id: string; name: string }[]>('luts').then((l) => setLuts(l ?? []));
  const importLut = async () => {
    const [f] = await pickFiles('.cube', false);
    if (!f) return;
    try {
      const { size, data } = parseCube(await f.text());
      const id = 'lut:' + uid();
      await kvSet(id, { size, data: Array.from(data) });
      const l = [...(luts ?? []), { id, name: f.name.replace(/\.cube$/i, '') }];
      await kvSet('luts', l);
      setLuts(l);
      await activateLut(id);
      onPick(id);
    } catch (e) { toast((e as Error).message, 'error'); }
  };
  return (
    <div>
      <div className="flex gap-1 overflow-x-auto no-scrollbar pb-2">
        {[...FILTER_CATEGORIES, 'LUT'].map((c) => <button key={c} onClick={() => setCat(c)} className={`px-3 py-1 rounded-full text-xs whitespace-nowrap ${cat === c ? 'bg-turq text-ink-950' : 'bg-ink-700 text-white/70'}`}>{c}</button>)}
      </div>
      {cat === 'LUT' ? (
        <div className="flex gap-2 overflow-x-auto no-scrollbar py-1">
          <Chip active={!value} onClick={() => onPick(undefined)}>None</Chip>
          <Chip active={false} onClick={importLut}><Upload size={12} className="inline mr-1" />Import .cube</Chip>
          {(luts ?? []).map((l) => <Chip key={l.id} active={value === l.id} onClick={async () => { await activateLut(l.id); onPick(l.id); }}>{l.name}</Chip>)}
        </div>
      ) : (
        <LookGrid row looks={[
          { id: 'none', name: 'None', active: !value, onPick: () => onPick(undefined), patch: {} },
          ...FILTERS.filter((f) => f.cat === cat).map((f) => ({ id: f.id, name: f.name, active: value === f.id, onPick: () => onPick(f.id), patch: { filter: f.id, filterStrength: 100 } })),
        ]} />
      )}
      {value && <Slider label="Strength" min={0} max={100} value={strength} onChange={onStrength} />}
      {onApplyAll && <Btn kind="soft" onClick={onApplyAll}>Apply to all clips</Btn>}
      {value?.startsWith('lut:') && <p className="text-[11px] text-white/50 mt-1">One LUT can be active per project at a time.</p>}
    </div>
  );
}

export async function activateLut(id?: string) {
  const fx = getFx();
  if (!fx) return;
  if (!id?.startsWith('lut:')) return;
  const l = await kvGet<{ size: number; data: number[] }>(id);
  if (l) fx.setLut(l.size, new Float32Array(l.data));
}

export function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button onClick={onClick} aria-pressed={active} className={`shrink-0 rounded-xl px-3 py-2 text-xs border transition ${active ? 'border-turq bg-turq/15 text-turq' : 'border-white/10 bg-ink-700 text-white/80 hover:border-white/30'}`}>{children}</button>;
}

export function EffectsPanel({ effects, onChange, clipDur }: { effects: Clip['effects']; onChange: (e: Clip['effects']) => void; clipDur?: number }) {
  return (
    <div>
      <LookGrid looks={EFFECTS.map((e) => {
        const on = effects.find((x) => x.id === e.id);
        return { id: e.id, name: e.name, active: !!on, patch: { effects: [{ id: e.id, intensity: 70 }] }, onPick: () => onChange(on ? effects.filter((x) => x.id !== e.id) : [...effects, { id: e.id, intensity: 60 }]) };
      })} />
      {effects.map((e, i) => (
        <div key={e.id} className="mt-3 card p-3">
          <div className="text-xs font-semibold mb-1">{EFFECTS.find((x) => x.id === e.id)?.name}</div>
          <Slider label="Intensity" min={0} max={100} value={e.intensity} onChange={(v) => onChange(effects.map((x, j) => (j === i ? { ...x, intensity: v } : x)))} />
          {clipDur !== undefined && (
            <div className="grid grid-cols-2 gap-3">
              <Slider label="Starts at (s)" min={0} max={clipDur} step={0.1} value={e.from ?? 0} onChange={(v) => onChange(effects.map((x, j) => (j === i ? { ...x, from: v } : x)))} />
              <Slider label="Ends at (s)" min={0} max={clipDur} step={0.1} value={e.to ?? clipDur} onChange={(v) => onChange(effects.map((x, j) => (j === i ? { ...x, to: v } : x)))} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export function TransitionPanel({ p, clipId, update, preview }: { p: VideoProject; clipId: string; update: Upd; preview: (clipId: string, dur: number) => void }) {
  const c = p.clips.find((x) => x.id === clipId);
  if (!c) return null;
  const tr = c.transitionIn ?? { type: 'none', duration: 0.6, intensity: 70 };
  const set = (patch: Partial<typeof tr>, merge?: string) => update((q) => { const x = q.clips.find((y) => y.id === clipId)!; x.transitionIn = { ...tr, ...patch }; return q; }, merge);
  return (
    <div>
      <LookGrid looks={[
        { id: 'none', name: 'None', active: tr.type === 'none', onPick: () => set({ type: 'none' }), patch: {} },
        ...TRANSITIONS.map((x) => ({ id: x.id, name: x.name, active: tr.type === x.id, onPick: () => { set({ type: x.id }); preview(clipId, tr.duration); }, transition: x.id })),
      ]} />
      {tr.type !== 'none' && (
        <>
          <Slider label="Duration (s)" min={0.1} max={3} step={0.1} value={tr.duration} onChange={(v) => set({ duration: v }, 'trdur')} />
          <Slider label="Intensity" min={0} max={100} value={tr.intensity} onChange={(v) => set({ intensity: v }, 'trint')} />
          <Btn kind="soft" onClick={() => update((q) => { q.clips.filter((x) => x.lane === 'main').forEach((x, i) => { if (i > 0) x.transitionIn = { ...tr }; }); return q; })}>Apply to all</Btn>
          <p className="text-[11px] text-white/50 mt-2">Tip: press play just before the cut to preview it live.</p>
        </>
      )}
    </div>
  );
}

export function SpeedPanel({ c, update }: { c: Clip; update: Upd }) {
  const set = (v: number) => update((q) => { const x = q.clips.find((y) => y.id === c.id)!; x.speed = v; return q; }, 'speed');
  const log = Math.log10(c.speed);
  return (
    <div>
      <Slider label="Speed" display={`${c.speed.toFixed(2)}x`} min={-1} max={2} step={0.01} value={log} onChange={(v) => set(Math.round(10 ** v * 100) / 100)} onReset={() => set(1)} />
      <div className="flex flex-wrap gap-2 my-2">{[0.1, 0.25, 0.5, 1, 1.5, 2, 4, 10, 50, 100].map((s) => <Chip key={s} active={c.speed === s} onClick={() => set(s)}>{s}x</Chip>)}</div>
      <div className="text-xs text-white/60 mb-1">Speed curves (splits the clip into ramped segments)</div>
      <div className="flex flex-wrap gap-2">
        {SPEED_PRESETS.map((s) => <Chip key={s.id} active={false} onClick={() => update((q) => { q.clips = applySpeedCurve(q.clips, c.id, s.curve); return q; })}>{s.name}</Chip>)}
        {c.speedCurve && <Chip active={false} onClick={() => update((q) => { q.clips = removeSpeedCurve(q.clips, c.id); return q; })}>Remove curve</Chip>}
      </div>
      <CustomCurve onApply={(curve) => update((q) => { q.clips = applySpeedCurve(q.clips, c.id, curve); return q; })} />
      <p className="text-[11px] text-white/50 mt-2">Audio pitch changes with speed. Preview above 16x is shown frame by frame; the export is exact.</p>
    </div>
  );
}

function CustomCurve({ onApply }: { onApply: (c: number[]) => void }) {
  const [pts, setPts] = useState([1, 1, 1, 1, 1, 1]);
  return (
    <div className="mt-3 card p-3">
      <div className="text-xs mb-2">Custom speed graph</div>
      <div className="flex items-end gap-2 h-24">
        {pts.map((v, i) => (
          <input key={i} type="range" min={-1} max={1} step={0.05} value={Math.log10(v)} aria-label={`Segment ${i + 1} speed`}
            onChange={(e) => setPts(pts.map((x, j) => (j === i ? Math.round(10 ** parseFloat(e.target.value) * 100) / 100 : x)))}
            className="cs-range flex-1" style={{ writingMode: 'vertical-lr' as any, direction: 'rtl', height: 90 }} />
        ))}
      </div>
      <div className="flex justify-between text-[10px] text-white/50">{pts.map((v, i) => <span key={i}>{v}x</span>)}</div>
      <Btn kind="soft" className="mt-2" onClick={() => onApply(pts)}>Apply graph</Btn>
    </div>
  );
}

export function TransformPanel({ c, update, local }: { c: Clip; update: Upd; local: number }) {
  const hasKf = c.keyframes.length > 0;
  const setProp = (k: 'x' | 'y' | 'scale' | 'rotation' | 'opacity', v: number) => update((q) => {
    const x = q.clips.find((y) => y.id === c.id)!;
    if (x.keyframes.length) upsertKf(x.keyframes, local, k, v); else x.transform[k] = v;
    return q;
  }, 'tf-' + k);
  const tf = c.transform;
  return (
    <div>
      {hasKf && <p className="text-[11px] text-volt mb-1">Keyframes active: changes are saved as a keyframe at the playhead.</p>}
      <div className="grid sm:grid-cols-2 gap-x-6">
        <Slider label="Position X" min={-0.5} max={1.5} step={0.005} value={tf.x} onChange={(v) => setProp('x', v)} />
        <Slider label="Position Y" min={-0.5} max={1.5} step={0.005} value={tf.y} onChange={(v) => setProp('y', v)} />
        <Slider label="Scale" min={0.05} max={4} step={0.01} value={tf.scale} onChange={(v) => setProp('scale', v)} onReset={() => setProp('scale', 1)} />
        <Slider label="Rotation" min={-180} max={180} value={tf.rotation} onChange={(v) => setProp('rotation', v)} onReset={() => setProp('rotation', 0)} />
        <Slider label="Opacity" min={0} max={1} step={0.01} value={tf.opacity} onChange={(v) => setProp('opacity', v)} />
      </div>
      <div className="flex flex-wrap gap-2 mt-2">
        <Btn kind="soft" onClick={() => update((q) => { const x = q.clips.find((y) => y.id === c.id)!; x.transform.rotation = ((x.transform.rotation + 90 + 180) % 360) - 180; return q; })}>Rotate 90°</Btn>
        <Btn kind="soft" onClick={() => update((q) => { const x = q.clips.find((y) => y.id === c.id)!; x.transform.flipH = !x.transform.flipH; return q; })}>Flip horizontal</Btn>
        <Btn kind="soft" onClick={() => update((q) => { const x = q.clips.find((y) => y.id === c.id)!; x.transform.flipV = !x.transform.flipV; return q; })}>Flip vertical</Btn>
        <Seg value={c.fit} options={[{ v: 'fit', label: 'Fit' }, { v: 'fill', label: 'Fill' }]} onChange={(v) => update((q) => { q.clips.find((y) => y.id === c.id)!.fit = v; return q; })} />
      </div>
      <Field label="Blend mode">
        <select className={inputCls} value={c.blend} onChange={(e) => update((q) => { q.clips.find((y) => y.id === c.id)!.blend = e.target.value as Clip['blend']; return q; })}>
          {['source-over', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion'].map((b) => <option key={b} value={b}>{b === 'source-over' ? 'Normal' : b}</option>)}
        </select>
      </Field>
    </div>
  );
}

function upsertKf(list: Keyframe[], t: number, k: keyof Omit<Keyframe, 't'>, v: number) {
  let kf = list.find((x) => Math.abs(x.t - t) < 0.05);
  if (!kf) { kf = { t }; list.push(kf); list.sort((a, b) => a.t - b.t); }
  kf[k] = v;
}

export function KeyframePanel({ item, local, onChange, duration }: { item: { keyframes: Keyframe[]; x: number; y: number; scale: number; rotation: number; opacity: number }; local: number; onChange: (k: Keyframe[]) => void; duration: number }) {
  return (
    <div>
      <p className="text-xs text-white/60 mb-2">Add keyframes at different playhead positions, then change position, scale, rotation or opacity. Values animate smoothly between keyframes.</p>
      <Btn kind="primary" onClick={() => {
        const ks = item.keyframes.filter((k) => Math.abs(k.t - local) >= 0.05);
        onChange([...ks, { t: local, x: item.x, y: item.y, scale: item.scale, rotation: item.rotation, opacity: item.opacity }].sort((a, b) => a.t - b.t));
      }}><Diamond size={14} />Add keyframe at {local.toFixed(2)}s</Btn>
      <div className="relative h-6 my-3 rounded bg-ink-900">
        {item.keyframes.map((k, i) => <div key={i} className="absolute top-1 w-3 h-3 rotate-45 bg-volt -ml-1.5" style={{ left: `${(k.t / Math.max(0.1, duration)) * 100}%` }} title={`${k.t.toFixed(2)}s`} />)}
        <div className="absolute top-0 bottom-0 w-0.5 bg-turq" style={{ left: `${(local / Math.max(0.1, duration)) * 100}%` }} />
      </div>
      {item.keyframes.map((k, i) => (
        <div key={i} className="flex items-center justify-between text-xs py-1 border-b border-white/5">
          <span>{k.t.toFixed(2)}s · x {k.x?.toFixed(2)} y {k.y?.toFixed(2)} · scale {k.scale?.toFixed(2)} · rot {k.rotation?.toFixed(0)}° · op {k.opacity?.toFixed(2)}</span>
          <Btn title="Delete keyframe" onClick={() => onChange(item.keyframes.filter((_, j) => j !== i))}><Trash2 size={14} /></Btn>
        </div>
      ))}
      {item.keyframes.length > 0 && <Btn kind="soft" className="mt-2" onClick={() => onChange([])}>Remove all keyframes</Btn>}
    </div>
  );
}

export function ChromaPanel({ c, update }: { c: Clip; update: Upd }) {
  const ck = c.chroma ?? { enabled: false, color: '#00ff00', similarity: 40, smoothness: 10 };
  const set = (patch: Partial<typeof ck>, m?: string) => update((q) => { const x = q.clips.find((y) => y.id === c.id)!; x.chroma = { ...ck, ...patch }; return q; }, m);
  return (
    <div>
      <label className="flex items-center gap-2 text-sm mb-2"><input type="checkbox" checked={ck.enabled} onChange={(e) => set({ enabled: e.target.checked })} />Remove colour (green screen)</label>
      <div className="flex gap-2 items-center mb-2">
        <input type="color" value={ck.color} onChange={(e) => set({ color: e.target.value })} className="w-10 h-10 rounded bg-transparent" aria-label="Key colour" />
        <Chip active={ck.color === '#00ff00'} onClick={() => set({ color: '#00ff00', enabled: true })}>Green</Chip>
        <Chip active={ck.color === '#0000ff'} onClick={() => set({ color: '#0000ff', enabled: true })}>Blue</Chip>
      </div>
      <Slider label="Similarity" min={1} max={100} value={ck.similarity} onChange={(v) => set({ similarity: v }, 'cks')} />
      <Slider label="Edge smoothness" min={0} max={100} value={ck.smoothness} onChange={(v) => set({ smoothness: v }, 'ckm')} />
      <p className="text-[11px] text-white/50">Put the green-screen clip on an Overlay track above your background.</p>
    </div>
  );
}

export function CropPanel({ c, p, update, ratio, matchFrame, setMatchFrame }: { c: Clip; p: VideoProject; update: Upd; ratio: CropRatio; matchFrame: boolean; setMatchFrame: (v: boolean) => void }) {
  const t = useT();
  const meta = p.media.find((m) => m.id === c.mediaId);
  const [cw, setCw] = useState(ratio.id === 'custom' ? ratio.w : 9), [chh, setChh] = useState(ratio.id === 'custom' ? ratio.h : 16);
  const apply = (id: string, rw: number, rh: number) => {
    if (id === 'free') {
      const cr = c.crop;
      update((q) => {
        const x = q.clips.find((y) => y.id === c.id)!;
        x.cropRatio = { id, w: 0, h: 0 }; q.cropRatio = { id, w: 0, h: 0 };
        if (matchFrame && cr && meta?.width && meta.height) { const s = sizeFor(cr.w * meta.width, cr.h * meta.height, Math.min(q.width, q.height)); q.width = s.w; q.height = s.h; }
        return q;
      });
      return;
    }
    if (!meta?.width || !meta.height) return;
    if (rw < 0) { rw = meta.width; rh = meta.height; } // original shape
    if (!(rw > 0 && rh > 0)) return;
    const r = { id, w: rw, h: rh };
    update((q) => {
      const x = q.clips.find((y) => y.id === c.id)!;
      x.crop = cropForRatio(meta.width, meta.height, rw, rh, x.crop);
      x.cropRatio = r; q.cropRatio = r; // saved with the project
      if (matchFrame) { const s = sizeFor(rw, rh, Math.min(q.width, q.height)); q.width = s.w; q.height = s.h; }
      return q;
    });
  };
  const visualClips = p.clips.filter((x) => p.media.find((m) => m.id === x.mediaId)?.kind !== 'audio');
  const applyAll = () => {
    update((q) => {
      for (const x of q.clips) {
        if (x.id === c.id) continue;
        const m = q.media.find((mm) => mm.id === x.mediaId);
        if (!m?.width || !m.height || m.kind === 'audio') continue;
        if (ratio.w > 0) x.crop = cropForRatio(m.width, m.height, ratio.w, ratio.h);
        else x.crop = c.crop ? { ...c.crop } : undefined; // free: same box
        x.cropRatio = { ...ratio };
      }
      q.cropRatio = { ...ratio };
      return q;
    });
    toast(t('Crop applied to all clips'), 'ok');
  };
  return (
    <div className="space-y-3">
      <p className="text-xs text-white/60">{t('Drag the box on the video to move it. Drag a corner to resize.')}</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t('Crop ratio')}>
        {CROP_RATIOS.map((r) => (
          <Chip key={r.id} active={ratio.id === r.id} onClick={() => apply(r.id, r.w, r.h)}>
            <span>{t(r.label)}</span>{r.hint && <span className="block text-[9px] opacity-60 leading-tight">{r.hint}</span>}
          </Chip>
        ))}
      </div>
      <div className="flex items-end gap-2">
        <Field label={t('Custom ratio')}>
          <div className="flex items-center gap-1">
            <input type="number" min={0.1} step={0.1} value={cw} onChange={(e) => setCw(+e.target.value)} className={inputCls + ' w-20'} aria-label={t('Ratio width')} />
            <span>:</span>
            <input type="number" min={0.1} step={0.1} value={chh} onChange={(e) => setChh(+e.target.value)} className={inputCls + ' w-20'} aria-label={t('Ratio height')} />
          </div>
        </Field>
        <Btn kind={ratio.id === 'custom' ? 'primary' : 'soft'} className="mb-1.5" onClick={() => apply('custom', cw, chh)}>{t('Apply')}</Btn>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={matchFrame} onChange={(e) => setMatchFrame(e.target.checked)} />{t('Also change the video size to this ratio')}</label>
      <p className="text-[11px] text-white/45">{t('Video size')}: {p.width}×{p.height}</p>
      <div className="flex flex-wrap gap-2">
        {visualClips.length > 1 && <Btn kind="primary" onClick={applyAll}>{t('Apply to all clips')}</Btn>}
        <Btn kind="soft" onClick={() => update((q) => { const x = q.clips.find((y) => y.id === c.id)!; x.crop = undefined; x.cropRatio = undefined; q.cropRatio = undefined; return q; })}>{t('Reset crop')}</Btn>
      </div>
      {p.cropRatio && p.cropRatio.w > 0 && <p className="text-[11px] text-white/45">{t('New clips added to this project are cropped to {r} automatically.', { r: CROP_RATIOS.find((x) => x.id === p.cropRatio!.id)?.label ?? `${p.cropRatio.w}:${p.cropRatio.h}` })}</p>}
    </div>
  );
}

export function BlurRegionPanel({ c, update, local }: { c: Clip; update: Upd; local: number }) {
  const mod = (fn: (x: Clip) => void, m?: string) => update((q) => { fn(q.clips.find((y) => y.id === c.id)!); return q; }, m);
  return (
    <div>
      <p className="text-xs text-white/60 mb-2">Manual face / object blur. Add a region, position it, then add position keyframes to follow a moving face or object.</p>
      <div className="flex gap-2">
        <Btn kind="primary" onClick={() => mod((x) => x.blurRegions.push({ id: uid(), x: 0.5, y: 0.4, w: 0.3, h: 0.25, amount: 70, shape: 'ellipse', pixelate: false, keyframes: [] }))}><Plus size={14} />Blur region</Btn>
        <Btn kind="soft" onClick={() => mod((x) => x.blurRegions.push({ id: uid(), x: 0.5, y: 0.4, w: 0.3, h: 0.25, amount: 70, shape: 'rect', pixelate: true, keyframes: [] }))}><Plus size={14} />Pixelate region</Btn>
      </div>
      {c.blurRegions.map((r, i) => (
        <div key={r.id} className="card p-3 mt-3">
          <div className="flex justify-between items-center text-xs font-semibold">Region {i + 1}<Btn title="Delete region" onClick={() => mod((x) => { x.blurRegions.splice(i, 1); })}><Trash2 size={14} /></Btn></div>
          <div className="grid sm:grid-cols-2 gap-x-6">
            {(['x', 'y', 'w', 'h'] as const).map((k) => (
              <Slider key={k} label={{ x: 'Centre X', y: 'Centre Y', w: 'Width', h: 'Height' }[k]} min={k === 'w' || k === 'h' ? 0.02 : 0} max={1} step={0.005} value={r[k]}
                onChange={(v) => mod((x) => {
                  const rr = x.blurRegions[i];
                  if ((k === 'x' || k === 'y') && rr.keyframes.length) {
                    let kf = rr.keyframes.find((f) => Math.abs(f.t - local) < 0.05);
                    if (!kf) { kf = { t: local, x: rr.x, y: rr.y }; rr.keyframes.push(kf); rr.keyframes.sort((a, b) => a.t - b.t); }
                    kf[k] = v;
                  } else rr[k] = v;
                }, `br${i}${k}`)} />
            ))}
            <Slider label="Strength" min={1} max={100} value={r.amount} onChange={(v) => mod((x) => { x.blurRegions[i].amount = v; }, `br${i}a`)} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Seg value={r.shape} options={[{ v: 'ellipse', label: 'Oval' }, { v: 'rect', label: 'Box' }]} onChange={(v) => mod((x) => { x.blurRegions[i].shape = v; })} />
            <Seg value={r.pixelate ? 'p' : 'b'} options={[{ v: 'b', label: 'Blur' }, { v: 'p', label: 'Pixelate' }]} onChange={(v) => mod((x) => { x.blurRegions[i].pixelate = v === 'p'; })} />
            <Btn kind="soft" onClick={() => mod((x) => { const rr = x.blurRegions[i]; rr.keyframes = rr.keyframes.filter((f) => Math.abs(f.t - local) >= 0.05); rr.keyframes.push({ t: local, x: rr.x, y: rr.y }); rr.keyframes.sort((a, b) => a.t - b.t); })}><Diamond size={14} />Keyframe position ({r.keyframes.length})</Btn>
          </div>
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ text & stickers
export function newText(start: number, text = 'Your text'): Overlay {
  return {
    id: uid(), kind: 'text', start, duration: 3, x: 0.5, y: 0.5, scale: 1, rotation: 0, opacity: 1, keyframes: [], animIn: 'fade', animOut: 'fade',
    text, font: 'Inter', size: 90, color: '#ffffff', stroke: 0, strokeColor: '#000000', shadow: 12, glow: 0, align: 'center',
    letterSpacing: 0, lineHeight: 1.2, curve: 0, bold: true, italic: false,
  };
}

export const TEXT_STYLES: { name: string; patch: Partial<Overlay> }[] = [
  { name: 'Classic', patch: { color: '#ffffff', stroke: 0, glow: 0, bg: undefined, color2: undefined, shadow: 12 } },
  { name: 'Outline', patch: { color: '#ffffff', stroke: 10, strokeColor: '#000000', glow: 0, bg: undefined } },
  { name: 'Neon', patch: { color: '#ff2d95', glow: 40, stroke: 0, bg: undefined, color2: undefined } },
  { name: 'Purple Neon', patch: { color: '#c09bff', glow: 40, stroke: 0, bg: undefined } },
  { name: 'Label', patch: { color: '#10081a', bg: '#ffffff', stroke: 0, glow: 0, shadow: 0 } },
  { name: 'Gradient', patch: { color: '#ff2d95', color2: '#9d3bff', stroke: 0, glow: 0, bg: undefined } },
  { name: 'Bold Yellow', patch: { color: '#ffe14d', stroke: 8, strokeColor: '#000000', glow: 0 } },
  { name: 'Box', patch: { color: '#ffffff', bg: 'rgba(0,0,0,0.6)', stroke: 0, glow: 0 } },
];

export const FONTS = ['Inter', 'Georgia', 'Times New Roman', 'Courier New', 'Impact', 'Arial Black', 'Trebuchet MS', 'Verdana', 'Comic Sans MS', 'Brush Script MT'];

export function TextPanel({ o, onChange, customFonts, onImportFont, previewAnim }: { o: Overlay; previewAnim?: (at: 'in' | 'out') => void; onChange: (patch: Partial<Overlay>, merge?: string) => void; customFonts: string[]; onImportFont: () => void }) {
  const [tab, setTab] = useState<'style' | 'anim'>('style');
  return (
    <div>
      {(o.kind === 'text' || o.kind === 'sticker' || o.shape === 'bubble') && !o.widget && (
        <textarea className={inputCls + ' mb-2'} rows={2} value={o.text} onChange={(e) => onChange({ text: e.target.value }, 'text')} aria-label="Text" />
      )}
      {previewAnim && <Seg value={tab} options={[{ v: 'style', label: 'Style' }, { v: 'anim', label: 'Animation' }]} onChange={setTab} />}
      {tab === 'style' || !previewAnim ? (
        <div className="mt-2">
          {o.kind === 'text' && <div className="flex gap-2 overflow-x-auto no-scrollbar py-1">{TEXT_STYLES.map((s) => <Chip key={s.name} active={false} onClick={() => onChange(s.patch)}>{s.name}</Chip>)}</div>}
          {o.kind !== 'image' && o.kind !== 'shape' && (
            <div className="grid grid-cols-2 gap-2">
              <Field label="Font">
                <select className={inputCls} value={o.font} onChange={(e) => onChange({ font: e.target.value })}>
                  {[...FONTS, ...customFonts].map((f) => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}
                </select>
              </Field>
              <Field label="Custom font"><Btn kind="soft" className="w-full" onClick={onImportFont}><Upload size={14} />Import font</Btn></Field>
            </div>
          )}
          <div className="flex flex-wrap gap-3 items-center my-2 text-xs">
            {o.kind !== 'image' && <label className="flex items-center gap-1">Colour<input type="color" value={o.color} onChange={(e) => onChange({ color: e.target.value })} /></label>}
            {o.kind === 'text' && <label className="flex items-center gap-1">Gradient<input type="checkbox" checked={!!o.color2} onChange={(e) => onChange({ color2: e.target.checked ? '#9d3bff' : undefined })} />{o.color2 && <input type="color" value={o.color2} onChange={(e) => onChange({ color2: e.target.value })} />}</label>}
            {o.kind !== 'image' && <label className="flex items-center gap-1">Outline<input type="color" value={o.strokeColor} onChange={(e) => onChange({ strokeColor: e.target.value })} /></label>}
            {o.kind === 'shape' && <label className="flex items-center gap-1">Fill<input type="checkbox" checked={!!o.fill} onChange={(e) => onChange({ fill: e.target.checked ? '#ff2d95' : undefined })} />{o.fill && <input type="color" value={o.fill} onChange={(e) => onChange({ fill: e.target.value })} />}</label>}
            {o.kind === 'text' && <label className="flex items-center gap-1">Background<input type="checkbox" checked={!!o.bg} onChange={(e) => onChange({ bg: e.target.checked ? '#000000' : undefined })} />{o.bg && <input type="color" value={o.bg.startsWith('#') ? o.bg : '#000000'} onChange={(e) => onChange({ bg: e.target.value })} />}</label>}
            {o.kind === 'text' && <><label className="flex items-center gap-1"><input type="checkbox" checked={o.bold} onChange={(e) => onChange({ bold: e.target.checked })} />Bold</label><label className="flex items-center gap-1"><input type="checkbox" checked={o.italic} onChange={(e) => onChange({ italic: e.target.checked })} />Italic</label></>}
          </div>
          {o.kind === 'text' && <Seg value={o.align} options={[{ v: 'left', label: 'Left' }, { v: 'center', label: 'Centre' }, { v: 'right', label: 'Right' }]} onChange={(v) => onChange({ align: v as CanvasTextAlign })} />}
          <div className="grid sm:grid-cols-2 gap-x-6">
            {o.kind !== 'image' && o.kind !== 'shape' && <Slider label="Size" min={10} max={400} value={o.size} onChange={(v) => onChange({ size: v }, 'size')} />}
            {(o.kind === 'shape' || o.kind === 'image') && <Slider label="Width" min={20} max={2000} value={o.w ?? 300} onChange={(v) => onChange({ w: v }, 'w')} />}
            {o.kind === 'shape' && <Slider label="Height" min={20} max={2000} value={o.h ?? 200} onChange={(v) => onChange({ h: v }, 'h')} />}
            <Slider label="Outline width" min={0} max={40} value={o.stroke} onChange={(v) => onChange({ stroke: v }, 'stroke')} />
            {o.kind === 'text' && <>
              <Slider label="Shadow" min={0} max={60} value={o.shadow} onChange={(v) => onChange({ shadow: v }, 'shadow')} />
              <Slider label="Neon glow" min={0} max={80} value={o.glow} onChange={(v) => onChange({ glow: v }, 'glow')} />
              <Slider label="Letter spacing" min={-10} max={60} value={o.letterSpacing} onChange={(v) => onChange({ letterSpacing: v }, 'ls')} />
              <Slider label="Line spacing" min={0.8} max={3} step={0.05} value={o.lineHeight} onChange={(v) => onChange({ lineHeight: v }, 'lh')} />
              <Slider label="Curve" min={-100} max={100} value={o.curve} onChange={(v) => onChange({ curve: v }, 'curve')} />
            </>}
            <Slider label="Opacity" min={0} max={1} step={0.01} value={o.opacity} onChange={(v) => onChange({ opacity: v }, 'op')} />
            <Slider label="Rotation" min={-180} max={180} value={o.rotation} onChange={(v) => onChange({ rotation: v }, 'rot')} />
            <Slider label="Scale" min={0.1} max={5} step={0.01} value={o.scale} onChange={(v) => onChange({ scale: v }, 'sc')} />
            <Slider label="Position X" min={0} max={1} step={0.005} value={o.x} onChange={(v) => onChange({ x: v }, 'x')} />
            <Slider label="Position Y" min={0} max={1} step={0.005} value={o.y} onChange={(v) => onChange({ y: v }, 'y')} />
            <Slider label="Duration (s)" min={0.2} max={60} step={0.1} value={o.duration} onChange={(v) => onChange({ duration: v }, 'dur')} />
          </div>
        </div>
      ) : (
        <div className="mt-2">
          <div className="text-xs text-white/60 mb-1">In</div>
          <div className="flex flex-wrap gap-2">{TEXT_ANIMS.map((a) => <Chip key={a.id} active={o.animIn === a.id} onClick={() => { onChange({ animIn: a.id }); previewAnim?.('in'); }}>{a.name}</Chip>)}</div>
          <div className="text-xs text-white/60 mt-3 mb-1">Out</div>
          <div className="flex flex-wrap gap-2">{TEXT_ANIMS.filter((a) => !['typewriter', 'letter', 'word', 'karaoke'].includes(a.id)).map((a) => <Chip key={a.id} active={o.animOut === a.id} onClick={() => { onChange({ animOut: a.id }); previewAnim?.('out'); }}>{a.name}</Chip>)}</div>
        </div>
      )}
    </div>
  );
}

export const EMOJIS = '😀 😂 🥰 😍 😎 🤩 🥳 😭 😡 👍 👏 🙏 💪 🔥 ✨ 🎉 🎂 🎁 ❤️ 💜 💙 💚 💛 ⭐ 🌟 ⚡ 🌈 ☀️ 🌙 🌸 🌺 🍀 🍕 🍔 ☕ 🎵 🎶 📸 🎬 🚀 ✈️ 🏖️ 💯 ✅ ❌ ⚠️ 👉 👈 👆 👇 💥 💫 🕌 🏆 🎓 💍 🇲🇾'.split(' ');

export function StickerPicker({ onAdd }: { onAdd: (o: Partial<Overlay>) => void }) {
  return (
    <div>
      <div className="text-xs text-white/60 mb-1">Emoji</div>
      <div className="grid grid-cols-8 sm:grid-cols-12 gap-1 text-2xl">
        {EMOJIS.map((e) => <button key={e} className="rounded-lg hover:bg-white/10 p-1" onClick={() => onAdd({ kind: 'sticker', text: e, size: 160, animIn: 'pop', animOut: 'fade', shadow: 0 })}>{e}</button>)}
      </div>
      <div className="text-xs text-white/60 mt-3 mb-1">Shapes and graphics</div>
      <div className="flex flex-wrap gap-2">
        {([['arrow', 'Arrow'], ['circle', 'Circle'], ['rect', 'Highlight box'], ['line', 'Line'], ['bubble', 'Speech bubble'], ['star', 'Star'], ['heart', 'Heart']] as const).map(([s, n]) => (
          <Chip key={s} active={false} onClick={() => onAdd({ kind: 'shape', shape: s, w: s === 'line' || s === 'arrow' ? 400 : 360, h: s === 'line' ? 20 : s === 'arrow' ? 120 : 260, stroke: 10, strokeColor: '#ff2d95', fill: s === 'bubble' ? '#ffffff' : s === 'heart' || s === 'star' ? '#ff3d7f' : undefined, color: '#10081a', text: s === 'bubble' ? 'Hello!' : '', size: 60, animIn: 'pop' })}>{n}</Chip>
        ))}
        <Chip active={false} onClick={() => onAdd({ kind: 'shape', shape: 'rect', w: 1900, h: 1060, stroke: 24, strokeColor: '#ffffff', fill: undefined, animIn: 'fade' })}>Frame border</Chip>
        <Chip active={false} onClick={() => onAdd({ kind: 'text', widget: 'countdown', text: '', size: 220, color: '#ff2d95', glow: 30, duration: 5, animIn: 'none', animOut: 'none' })}>Countdown</Chip>
        <Chip active={false} onClick={() => onAdd({ kind: 'text', widget: 'clock', text: '', size: 100, font: 'Courier New', color: '#ffffff', bg: 'rgba(0,0,0,0.5)', duration: 10, animIn: 'none', animOut: 'none' })}>Digital clock</Chip>
      </div>
      <p className="text-[11px] text-white/50 mt-3">Use "Image" in the toolbar to add your own logo, watermark, PNG or GIF (GIFs show their first frame).</p>
    </div>
  );
}

// ------------------------------------------------------------------ audio clip
export function AudioPanel({ a, update }: { a: AudioClip; update: Upd }) {
  const set = (patch: Partial<AudioClip>, m?: string) => update((q) => { Object.assign(q.audio.find((x) => x.id === a.id)!, patch); return q; }, m);
  return (
    <div className="grid sm:grid-cols-2 gap-x-6">
      <Slider label="Volume" min={0} max={2} step={0.01} value={a.volume} onChange={(v) => set({ volume: v }, 'av')} onReset={() => set({ volume: 1 })} />
      {a.volume > 1 && <p className="text-[11px] text-white/50">The extra volume above 1.00 is added in the exported video; the preview plays at normal volume.</p>}
      <Slider label="Balance (L / R)" min={-1} max={1} step={0.05} value={a.pan} onChange={(v) => set({ pan: v }, 'ap')} onReset={() => set({ pan: 0 })} />
      <Slider label="Fade in (s)" min={0} max={10} step={0.1} value={a.fadeIn} onChange={(v) => set({ fadeIn: v }, 'afi')} />
      <Slider label="Fade out (s)" min={0} max={10} step={0.1} value={a.fadeOut} onChange={(v) => set({ fadeOut: v }, 'afo')} />
      <Slider label="Speed" min={0.5} max={2} step={0.05} value={a.speed} onChange={(v) => set({ speed: v }, 'as')} />
      <Field label="Track"><Seg value={a.track} options={[0, 1, 2, 3].map((n) => ({ v: n, label: String(n + 1) }))} onChange={(v) => set({ track: v })} /></Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={a.ducking} onChange={(e) => set({ ducking: e.target.checked })} />Auto-duck (lower this music while clips or voice-over play)</label>
    </div>
  );
}

// ------------------------------------------------------------------ canvas / aspect ratio
export function CanvasPanel({ p, update }: { p: VideoProject; update: Upd }) {
  const short = Math.min(p.width, p.height);
  const firstVisual = p.media.find((m) => m.kind !== 'audio');
  const set = (w: number, h: number) => update((q) => { q.width = w; q.height = h; return q; });
  const [cw, setCw] = useState(p.width), [ch, setCh] = useState(p.height);
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {firstVisual && <Chip active={p.width === Math.round(firstVisual.width / 2) * 2 && p.height === Math.round(firstVisual.height / 2) * 2} onClick={() => set(Math.round(firstVisual.width / 2) * 2, Math.round(firstVisual.height / 2) * 2)}>Original</Chip>}
        {ASPECTS.map((a) => { const s = sizeFor(a.w, a.h, short); return <Chip key={a.id} active={p.width === s.w && p.height === s.h} onClick={() => set(s.w, s.h)}>{a.name}</Chip>; })}
      </div>
      <div className="flex items-end gap-2 mt-3">
        <Field label="Custom width"><input type="number" className={inputCls} value={cw} min={16} max={8192} step={2} onChange={(e) => setCw(+e.target.value)} /></Field>
        <Field label="Height"><input type="number" className={inputCls} value={ch} min={16} max={8192} step={2} onChange={(e) => setCh(+e.target.value)} /></Field>
        <Btn kind="soft" className="mb-1.5" onClick={() => set(Math.max(16, Math.round(cw / 2) * 2), Math.max(16, Math.round(ch / 2) * 2))}>Apply</Btn>
      </div>
      <Field label="Background">
        <div className="flex gap-2 items-center">
          <Chip active={p.background === 'blur'} onClick={() => update((q) => { q.background = 'blur'; return q; })}>Blurred video</Chip>
          {['#000000', '#ffffff', '#10081a', '#ff2d95', '#9d3bff'].map((c) => <button key={c} aria-label={`Background ${c}`} onClick={() => update((q) => { q.background = c; return q; })} className={`w-8 h-8 rounded-lg border-2 ${p.background === c ? 'border-turq' : 'border-white/20'}`} style={{ background: c }} />)}
          <input type="color" value={p.background.startsWith('#') ? p.background : '#000000'} onChange={(e) => update((q) => { q.background = e.target.value; return q; }, 'bg')} aria-label="Custom background colour" />
        </div>
      </Field>
      <Field label="Frame rate">
        <Seg value={p.fps} options={[24, 25, 30, 50, 60].map((f) => ({ v: f, label: `${f}` }))} onChange={(v) => update((q) => { q.fps = v; return q; })} />
      </Field>
      <p className="text-xs text-white/50 mt-2">Canvas: {p.width}×{p.height} @ {p.fps} fps. Clips use Fit or Fill (in Transform) to sit in the frame.</p>
    </div>
  );
}

// ------------------------------------------------------------------ clipboard helpers for main-lane adjust
export function AdjustCopyPaste({ c, update }: { c: Clip; update: Upd }) {
  return (
    <>
      <Btn kind="soft" onClick={() => { setAdjustClipboard({ adjust: { ...c.adjust }, filter: c.filter, filterStrength: c.filterStrength }); toast('Adjustments copied', 'ok'); }}><Copy size={14} />Copy</Btn>
      <Btn kind="soft" disabled={!adjustClipboard} onClick={() => update((q) => { const x = q.clips.find((y) => y.id === c.id)!; const cb = getAdjustClipboard(); if (cb) { x.adjust = { ...cb.adjust }; x.filter = cb.filter; x.filterStrength = cb.filterStrength; } return q; })}><ClipboardPaste size={14} />Paste</Btn>
      <Btn kind="soft" onClick={() => update((q) => { q.clips.forEach((x) => { x.adjust = { ...c.adjust }; }); return q; })}>Apply to all clips</Btn>
    </>
  );
}

export function clipLocal(p: VideoProject, c: Clip, time: number) {
  const start = c.lane === 'main' ? layoutMain(p.clips).find((m) => m.clip.id === c.id)?.start ?? 0 : c.start;
  return Math.max(0, Math.min(clipDuration(c), time - start));
}

/** In / Out animation for a clip (drawn by the shared renderer, so it is in preview and export). */
export function ClipAnimPanel({ c, update, preview }: { c: Clip; update: Upd; preview: (at: 'in' | 'out', dur: number) => void }) {
  const t = useT();
  const [side, setSide] = useState<'in' | 'out'>('in');
  const len = clipDuration(c);
  const cur = c.anim?.[side];
  const maxDur = Math.max(0.1, Math.min(3, Math.round(len * 10 / 2) / 10));
  const set = (id: string, dur = cur?.dur ?? Math.min(0.5, maxDur), m?: string) => {
    update((q) => {
      const x = q.clips.find((y) => y.id === c.id)!;
      const a = { ...(x.anim ?? {}) };
      if (id === 'none') delete a[side]; else a[side] = { id, dur: Math.min(dur, maxDur) };
      x.anim = a.in || a.out ? a : undefined;
      return q;
    }, m);
    if (id !== 'none' && !m) preview(side, Math.min(dur, maxDur));
  };
  return (
    <div>
      <Seg value={side} onChange={setSide} options={[{ v: 'in' as const, label: t('In') }, { v: 'out' as const, label: t('Out') }]} />
      <div className="my-2">
        <LookGrid row looks={CLIP_ANIMS.map((a) => ({
          id: side + a.id, name: a.name, active: (cur?.id ?? 'none') === a.id, onPick: () => set(a.id),
          patch: a.id === 'none' ? {} : { anim: { [side]: { id: a.id, dur: 0.9 } }, ...(side === 'out' ? { out: 1.6 } : {}) },
        }))} />
      </div>
      {cur && <Slider label={t('Duration')} min={0.1} max={maxDur} step={0.1} value={Math.min(cur.dur, maxDur)} unit="s" onChange={(v) => set(cur.id, v, 'anim-dur')} />}
      <p className="text-[11px] text-white/50">{t('In plays at the start of the clip, Out at the end.')}</p>
    </div>
  );
}

const defaultMask = (shape: ClipMask['shape']): ClipMask => ({ shape, x: 0.5, y: 0.5, size: shape === 'line' ? 1 : 0.6, aspect: shape === 'rect' ? 1.5 : 1, rotation: 0, invert: false });

/** Shape mask: only the part of the clip inside the shape is drawn (or outside it, when inverted). */
export function MaskPanel({ c, update }: { c: Clip; update: Upd }) {
  const t = useT();
  const m = c.mask;
  const set = (next: ClipMask | undefined, merge?: string) => update((q) => { const x = q.clips.find((y) => y.id === c.id)!; x.mask = next; return q; }, merge);
  const patch = (k: keyof ClipMask, v: number | boolean, merge: string) => m && set({ ...m, [k]: v }, merge);
  return (
    <div>
      <div className="flex gap-2 overflow-x-auto no-scrollbar mb-3">
        <Chip active={!m} onClick={() => set(undefined)}>{t('None')}</Chip>
        {MASK_SHAPES.map((s) => <Chip key={s.id} active={m?.shape === s.id} onClick={() => set(m ? { ...m, shape: s.id } : defaultMask(s.id))}>{t(s.name)}</Chip>)}
      </div>
      {m && (
        <>
          <Slider label={t('Horizontal position')} min={0} max={100} value={Math.round(m.x * 100)} unit="%" onChange={(v) => patch('x', v / 100, 'mx')} />
          <Slider label={t('Vertical position')} min={0} max={100} value={Math.round(m.y * 100)} unit="%" onChange={(v) => patch('y', v / 100, 'my')} />
          {m.shape !== 'line' && <Slider label={t('Size')} min={5} max={200} value={Math.round(m.size * 100)} unit="%" onChange={(v) => patch('size', v / 100, 'ms')} />}
          {m.shape !== 'line' && <Slider label={t('Width / height')} min={20} max={400} value={Math.round(m.aspect * 100)} unit="%" onChange={(v) => patch('aspect', v / 100, 'ma')} />}
          <Slider label={t('Rotation')} min={-180} max={180} value={m.rotation} unit="°" onChange={(v) => patch('rotation', v, 'mr')} />
          <label className="flex items-center gap-2 text-sm mt-1"><input type="checkbox" checked={m.invert} onChange={(e) => patch('invert', e.target.checked, 'mi')} />{t('Invert (keep outside the shape)')}</label>
        </>
      )}
    </div>
  );
}
