// Photo editor: high-resolution editing with a low-resolution live preview and full-resolution export.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, Undo2, Redo2, Download, Crop, SlidersHorizontal, Palette, Wand2, Sparkles, Eraser, Type, Smile, Brush, Layers, LayoutGrid,
  RotateCw, FlipHorizontal, FlipVertical, Eye, EyeOff, ChevronUp, ChevronDown, Trash2, Image as ImageIcon, Share2, Columns2, Copy, ClipboardPaste,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { Overlay, PhotoLayer, PhotoProject, Stroke } from '../lib/types';
import { neutralAdjust } from '../lib/types';
import { getProject, putExport, uid } from '../lib/db';
import { usePhoto, useNav, toast } from '../store/app';
import { loadImage, mediaURL, download, share, fmtBytes, pickFiles } from '../lib/media';
import { LookSource } from '../editor/LookGrid';
import { renderPhoto, orientedSize, outputSize, autoMask, paintMask, type PhotoAssets } from './photoRender';
import { exportPhoto, canEncode, exportDims, maxCanvasArea, type PhotoFormat } from './photoExport';
import { AdjustPanel, FilterPanel, EffectsPanel, TextPanel, StickerPicker, newText, Chip, activateLut, getAdjustClipboard, setAdjustClipboard } from '../editor/panels';
import { Btn, Modal, Slider, Seg, Field, inputCls, Progress } from '../components/ui';
import { importMany } from '../pages/Home';
import { importFont, loadCustomFonts } from '../lib/fonts';
import { useT } from '../i18n';

type Tab = 'crop' | 'adjust' | 'filters' | 'effects' | 'retouch' | 'background' | 'text' | 'stickers' | 'draw' | 'layers' | 'canvas';
type BrushMode = Stroke['mode'] | 'clone-src';

const ASPECT_PRESETS: { label: string; r: number | null }[] = [
  { label: 'Free', r: null }, { label: 'Original', r: -1 }, { label: '1:1', r: 1 }, { label: '4:5', r: 4 / 5 }, { label: '9:16', r: 9 / 16 },
  { label: '16:9', r: 16 / 9 }, { label: '3:4', r: 3 / 4 }, { label: '4:3', r: 4 / 3 }, { label: '2:3', r: 2 / 3 }, { label: '3:2', r: 3 / 2 }, { label: '21:9', r: 21 / 9 },
];

export default function PhotoEditor({ id }: { id: string }) {
  const t = useT();
  const { project: p, load, update, undo, redo, past, future, close } = usePhoto();
  const go = useNav((s) => s.go);
  const navBack = useNav((s) => s.back);
  const [assets, setAssets] = useState<PhotoAssets | null>(null);
  const [tab, setTab] = useState<Tab>(() => { const t = sessionStorage.getItem('cs-photo-tab') as Tab | null; sessionStorage.removeItem('cs-photo-tab'); return t ?? 'adjust'; });
  const [compare, setCompare] = useState<number | null>(null);
  const [brush, setBrush] = useState<{ mode: BrushMode; size: number; color: string }>({ mode: 'heal', size: 40, color: '#ff2d95' });
  const [cloneSrc, setCloneSrc] = useState<[number, number] | null>(null);
  const [selLayer, setSelLayer] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [fonts, setFonts] = useState<string[]>([]);
  const [aspect, setAspect] = useState<number | null>(null);
  const view = useRef<HTMLCanvasElement>(null);
  const before = useRef<HTMLCanvasElement>(null);
  const live = useRef<Stroke | null>(null);
  const maskCanvas = useRef<HTMLCanvasElement | null>(null);
  const layerDrag = useRef<{ x0: number; y0: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const proj = await getProject(id);
      if (!alive) return;
      if (!proj || proj.kind !== 'photo') { toast('Project not found', 'error'); go({ name: 'home' }, { replace: true }); return; }
      load(proj);
      try {
        const base = await loadImage(await mediaURL(proj.mediaId));
        const layerImages = new Map<string, HTMLImageElement>();
        for (const l of proj.layers) if (l.overlay?.mediaId) layerImages.set(l.overlay.mediaId, await loadImage(await mediaURL(l.overlay.mediaId)));
        const mask = proj.background?.mask ? await loadImage(proj.background.mask) : undefined;
        if (alive) setAssets({ base, layerImages, mask });
      } catch (e) { toast((e as Error).message, 'error'); }
    })();
    void loadCustomFonts().then(setFonts);
    return () => { alive = false; close(); };
  }, [id, load, close, go]);

  // keep assets in sync with layers / mask / background image
  useEffect(() => {
    if (!p || !assets) return;
    void (async () => {
      let changed = false;
      for (const l of p.layers) if (l.overlay?.mediaId && !assets.layerImages.has(l.overlay.mediaId)) { assets.layerImages.set(l.overlay.mediaId, await loadImage(await mediaURL(l.overlay.mediaId))); changed = true; }
      const maskUrl = p.background?.mask;
      if (maskUrl && assets.mask?.src !== maskUrl) { assets.mask = await loadImage(maskUrl); changed = true; }
      if (!maskUrl && assets.mask) { assets.mask = undefined; changed = true; }
      const bgId = p.background?.imageId;
      if (bgId && !assets.bgImage) { assets.bgImage = await loadImage(await mediaURL(bgId)); changed = true; }
      if (!bgId && assets.bgImage) { assets.bgImage = undefined; changed = true; }
      if (changed) setAssets({ ...assets });
    })();
    if (p.filter?.startsWith('lut:')) void activateLut(p.filter);
  }, [p, assets]);

  const brushTab = tab === 'retouch' || tab === 'background';
  const stage = tab === 'crop' || brushTab ? 'uncropped' : 'full';
  const previewScale = useMemo(() => {
    if (!p) return 1;
    const o = stage === 'uncropped' ? orientedSize(p) : outputSize(p);
    return Math.min(1, 1400 / Math.max(o.w, o.h));
  }, [p, stage]);

  // ---- render preview (debounced to one frame)
  const raf = useRef(0);
  const lookSource = useCallback(() => assets?.base ?? null, [assets]);
  const draw = useCallback(() => {
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      if (!p || !assets || !view.current) return;
      const c = renderPhoto(p, assets, { scale: previewScale, stage });
      const v = view.current;
      v.width = c.width; v.height = c.height;
      const ctx = v.getContext('2d')!;
      ctx.clearRect(0, 0, v.width, v.height);
      ctx.drawImage(c, 0, 0);
      if (live.current) drawLiveStroke(ctx, live.current, v.width, v.height);
      if (compare !== null && before.current) {
        const b = renderPhoto(p, assets, { scale: previewScale, stage: 'before' });
        before.current.width = b.width; before.current.height = b.height;
        before.current.getContext('2d')!.drawImage(b, 0, 0);
      }
    });
  }, [p, assets, previewScale, stage, compare]);
  useEffect(draw, [draw]);

  if (!p) return <div className="h-full flex items-center justify-center text-white/60">Loading photo…</div>;

  const upd = (fn: (q: PhotoProject) => void, m?: string) => update((q) => { fn(q); return q; }, m);
  const layer = p.layers.find((l) => l.id === selLayer);

  // ---- pointer: brushes, clone source, drawing, layer drag
  const toNorm = (e: React.PointerEvent) => {
    const r = view.current!.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))] as [number, number];
  };
  const onDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    const pt = toNorm(e);
    if (brushTab || tab === 'draw') {
      if (brush.mode === 'clone-src') { setCloneSrc(pt); setBrush({ ...brush, mode: 'clone' }); toast('Clone source set. Now paint where you want to copy it.'); return; }
      if (brush.mode === 'clone' && !cloneSrc) { toast('First tap "Set source", then tap the area to copy from.', 'error'); return; }
      const mode = tab === 'draw' ? (brush.mode === 'erase' ? 'erase' : 'draw') : (brush.mode as Stroke['mode']);
      live.current = { mode, size: brush.size, color: brush.color, points: [pt], offset: mode === 'clone' && cloneSrc ? [pt[0] - cloneSrc[0], pt[1] - cloneSrc[1]] : undefined };
      draw();
      return;
    }
    if (layer?.overlay) layerDrag.current = { x0: pt[0], y0: pt[1], ox: layer.overlay.x, oy: layer.overlay.y };
  };
  const onMove = (e: React.PointerEvent) => {
    const pt = toNorm(e);
    if (live.current) { live.current.points.push(pt); draw(); return; }
    const d = layerDrag.current;
    if (d && layer) upd((q) => { const l = q.layers.find((x) => x.id === layer.id)!; l.overlay!.x = d.ox + pt[0] - d.x0; l.overlay!.y = d.oy + pt[1] - d.y0; }, 'ldrag');
  };
  const onUp = async () => {
    layerDrag.current = null;
    const st = live.current;
    live.current = null;
    if (!st) return;
    if (tab === 'draw') {
      upd((q) => {
        let l = q.layers.find((x) => x.kind === 'drawing' && x.id === selLayer) ?? q.layers.filter((x) => x.kind === 'drawing').pop();
        if (!l) { l = { id: uid(), kind: 'drawing', strokes: [], visible: true }; q.layers.push(l); }
        l.strokes!.push(st);
      });
    } else if (tab === 'background') {
      const m = await ensureMask();
      paintMask(m, st);
      await saveMask(m);
    } else {
      upd((q) => { q.retouch.push(st); });
    }
  };

  async function ensureMask() {
    if (maskCanvas.current) return maskCanvas.current;
    const o = orientedSize(p!);
    const k = Math.min(1, 2048 / Math.max(o.w, o.h));
    const c = document.createElement('canvas'); c.width = Math.round(o.w * k); c.height = Math.round(o.h * k);
    const ctx = c.getContext('2d')!;
    if (assets?.mask) ctx.drawImage(assets.mask, 0, 0, c.width, c.height); else { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
    maskCanvas.current = c;
    return c;
  }
  async function saveMask(c: HTMLCanvasElement) {
    const url = c.toDataURL('image/png');
    upd((q) => { const prev = q.background; q.background = { mode: prev && prev.mode !== 'none' ? prev.mode : 'transparent', color: prev?.color ?? '#ffffff', imageId: prev?.imageId, mask: url }; });
  }
  async function autoRemove(tolerance: number) {
    if (!assets) return;
    const o = orientedSize(p!);
    const k = Math.min(1, 2048 / Math.max(o.w, o.h));
    const oriented = renderPhoto({ ...p!, retouch: [], adjust: neutralAdjust(), filter: undefined, effects: [], background: undefined, layers: [], crop: undefined, canvas: undefined }, assets, { scale: k, stage: 'uncropped' });
    const m = autoMask(oriented, oriented.width, oriented.height, tolerance);
    maskCanvas.current = m;
    await saveMask(m);
    toast('Background removed. Refine edges with the Erase / Keep brushes.', 'ok');
  }

  const addLayer = (o: Partial<Overlay>, kind: PhotoLayer['kind'] = 'text') => {
    const l: PhotoLayer = { id: uid(), kind, visible: true, overlay: { ...newText(0), duration: 1e9, animIn: 'none', animOut: 'none', ...o } as Overlay };
    upd((q) => { q.layers.push(l); });
    setSelLayer(l.id);
    setTab('layers');
  };

  const tabs: [Tab, string, LucideIcon][] = [
    ['crop', 'Crop', Crop], ['adjust', 'Adjust', SlidersHorizontal], ['filters', 'Filters', Palette], ['effects', 'Effects', Wand2],
    ['retouch', 'Retouch', Sparkles], ['background', 'Background', Eraser], ['text', 'Text', Type], ['stickers', 'Stickers', Smile],
    ['draw', 'Draw', Brush], ['layers', 'Layers', Layers], ['canvas', 'Canvas', LayoutGrid],
  ];

  const o = orientedSize(p);
  const crop = p.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const setCrop = (c: typeof crop) => upd((q) => { q.crop = { x: Math.max(0, c.x), y: Math.max(0, c.y), w: Math.min(c.w, 1 - Math.max(0, c.x)), h: Math.min(c.h, 1 - Math.max(0, c.y)) }; }, 'crop');
  const applyAspect = (r: number | null) => {
    setAspect(r);
    if (r === null) return;
    const ratio = r === -1 ? p.width / p.height : r; // target w/h in pixels
    let w = 1, h = (o.w / o.h) / ratio;
    if (h > 1) { w = 1 / h; h = 1; }
    setCrop({ x: (1 - w) / 2, y: (1 - h) / 2, w, h });
  };

  return (
    <div className="h-full flex flex-col bg-ink-900 safe-top safe-bottom">
      <header className="flex items-center gap-1 px-2 py-2 border-b border-white/5">
        <Btn title={t('Back')} onClick={navBack}><ArrowLeft size={20} /></Btn>
        <input value={p.name} onChange={(e) => upd((q) => { q.name = e.target.value; }, 'name')} className="flex-1 min-w-0 bg-transparent text-sm font-semibold outline-none focus:bg-ink-800 rounded px-2 py-1" aria-label="Project name" />
        <Btn title="Before / after" onClick={() => setCompare(compare === null ? 50 : null)} className={compare !== null ? 'text-turq' : ''}><Columns2 size={18} /></Btn>
        <Btn title={t('Undo')} disabled={!past.length} onClick={undo}><Undo2 size={18} /></Btn>
        <Btn title={t('Redo')} disabled={!future.length} onClick={redo}><Redo2 size={18} /></Btn>
        <Btn kind="primary" onClick={() => setExportOpen(true)}><Download size={16} />{t('Export')}</Btn>
      </header>

      <div className="flex-1 min-h-0 flex items-center justify-center p-3 bg-ink-950 relative overflow-hidden">
        <div className="relative max-w-full max-h-full checker" style={{ aspectRatio: view.current ? `${view.current.width}/${view.current.height}` : undefined }}>
          <canvas ref={view} className="block max-w-full max-h-[60vh] touch-none" style={{ cursor: brushTab || tab === 'draw' ? 'crosshair' : layer ? 'move' : 'default' }}
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />
          {compare !== null && (
            <>
              <canvas ref={before} className="absolute inset-0 w-full h-full pointer-events-none" style={{ clipPath: `inset(0 ${100 - compare}% 0 0)` }} />
              <div className="absolute top-0 bottom-0 w-0.5 bg-white pointer-events-none" style={{ left: `${compare}%` }} />
              <span className="absolute top-2 left-2 text-[10px] bg-black/60 rounded px-1.5">Before</span>
              <span className="absolute top-2 right-2 text-[10px] bg-black/60 rounded px-1.5">After</span>
              <input type="range" min={0} max={100} value={compare} onChange={(e) => setCompare(+e.target.value)} className="cs-range absolute bottom-2 left-4 right-4" aria-label="Before and after position" />
            </>
          )}
          {tab === 'crop' && <CropOverlay crop={crop} aspect={aspect === -1 ? (p.width / p.height) / (o.w / o.h) : aspect !== null ? aspect / (o.w / o.h) : null} onChange={setCrop} />}
        </div>
      </div>

      <div className="max-h-[36vh] overflow-y-auto bg-ink-800 border-t border-white/5 p-3">
        {tab === 'crop' && (
          <div>
            <div className="flex flex-wrap gap-2">
              <Btn kind="soft" onClick={() => upd((q) => { q.rotate = ((q.rotate + 90) % 360) as PhotoProject['rotate']; q.crop = undefined; })}><RotateCw size={14} />Rotate</Btn>
              <Btn kind="soft" onClick={() => upd((q) => { q.flipH = !q.flipH; })}><FlipHorizontal size={14} />Flip H</Btn>
              <Btn kind="soft" onClick={() => upd((q) => { q.flipV = !q.flipV; })}><FlipVertical size={14} />Flip V</Btn>
              <Btn kind="soft" onClick={() => { upd((q) => { q.crop = undefined; q.straighten = 0; q.perspective = { h: 0, v: 0 }; }); setAspect(null); }}>Reset</Btn>
            </div>
            <div className="flex gap-2 overflow-x-auto no-scrollbar py-2">{ASPECT_PRESETS.map((a) => <Chip key={a.label} active={aspect === a.r} onClick={() => applyAspect(a.r)}>{a.label}</Chip>)}</div>
            <div className="grid sm:grid-cols-3 gap-x-6">
              <Slider label="Straighten" min={-45} max={45} step={0.1} value={p.straighten} onChange={(v) => upd((q) => { q.straighten = v; }, 'str')} onReset={() => upd((q) => { q.straighten = 0; })} />
              <Slider label="Perspective vertical" min={-100} max={100} value={p.perspective.v} onChange={(v) => upd((q) => { q.perspective.v = v; }, 'pv')} />
              <Slider label="Perspective horizontal" min={-100} max={100} value={p.perspective.h} onChange={(v) => upd((q) => { q.perspective.h = v; }, 'ph')} />
            </div>
            <p className="text-[11px] text-white/50">Drag the frame or its corners to crop freely. Result: {outputSize(p).w}×{outputSize(p).h}px.</p>
          </div>
        )}
        {tab === 'adjust' && (
          <AdjustPanel adjust={p.adjust} onChange={(k, v) => upd((q) => { q.adjust[k] = v; }, 'adj-' + k)} onReset={() => upd((q) => { q.adjust = neutralAdjust(); })}
            extra={<>
              <Btn kind="soft" onClick={() => { setAdjustClipboard({ adjust: { ...p.adjust }, filter: p.filter, filterStrength: p.filterStrength }); toast('Adjustments copied', 'ok'); }}><Copy size={14} />Copy</Btn>
              <Btn kind="soft" disabled={!getAdjustClipboard()} onClick={() => upd((q) => { const cb = getAdjustClipboard()!; q.adjust = { ...cb.adjust }; q.filter = cb.filter; q.filterStrength = cb.filterStrength; })}><ClipboardPaste size={14} />Paste</Btn>
              <Btn kind="soft" onClick={() => upd((q) => { q.adjust = { ...q.adjust, exposure: 8, contrast: 12, vibrance: 18, shadows: 15, highlights: -12, clarity: 15, sharpen: 15, denoise: 10 }; })}>✨ Auto enhance</Btn>
            </>} />
        )}
        <LookSource.Provider value={lookSource}>
        {tab === 'filters' && <FilterPanel value={p.filter} strength={p.filterStrength} onPick={(f) => upd((q) => { q.filter = f; })} onStrength={(v) => upd((q) => { q.filterStrength = v; }, 'fs')} />}
        {tab === 'effects' && <EffectsPanel effects={p.effects} onChange={(e) => upd((q) => { q.effects = e; }, 'fx')} />}
        </LookSource.Provider>
        {(tab === 'retouch' || tab === 'background' || tab === 'draw') && (
          <div>
            {tab === 'retouch' && (
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-2">
                {([['heal', 'Heal / remove object'], ['clone', 'Clone stamp'], ['smooth', 'Smooth skin'], ['whiten', 'Whiten teeth'], ['sharpen', 'Eye enhance'], ['redeye', 'Red-eye'], ['brighten', 'Lighten'], ['darken', 'Darken'], ['blur', 'Blur']] as [BrushMode, string][]).map(([m, l]) => (
                  <Chip key={m} active={brush.mode === m} onClick={() => setBrush({ ...brush, mode: m })}>{l}</Chip>
                ))}
                {brush.mode === 'clone' && <Chip active={false} onClick={() => setBrush({ ...brush, mode: 'clone-src' })}>Set source</Chip>}
              </div>
            )}
            {tab === 'background' && (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  <Btn kind="primary" onClick={() => autoRemove(40)}>Auto remove background</Btn>
                  <Btn kind="soft" onClick={() => autoRemove(70)}>Stronger</Btn>
                  <Chip active={brush.mode === 'erase'} onClick={() => setBrush({ ...brush, mode: 'erase' })}>Erase brush</Chip>
                  <Chip active={brush.mode === 'restore'} onClick={() => setBrush({ ...brush, mode: 'restore' })}>Keep brush</Chip>
                  {p.background?.mask && <Btn kind="soft" onClick={() => { maskCanvas.current = null; upd((q) => { q.background = undefined; }); }}>Remove mask</Btn>}
                </div>
                <p className="text-[11px] text-white/50">Auto works best with plain backgrounds (runs fully on your device). Paint with Erase / Keep to refine any photo.</p>
                {p.background?.mask && (
                  <div className="flex flex-wrap gap-2 items-center">
                    <span className="text-xs text-white/60">Background:</span>
                    <Seg value={p.background.mode} options={[{ v: 'transparent', label: 'Transparent' }, { v: 'color', label: 'Colour / image' }, { v: 'blur', label: 'Portrait blur' }, { v: 'none', label: 'Original' }]} onChange={(v) => upd((q) => { q.background!.mode = v; })} />
                    {p.background.mode === 'color' && <>
                      <input type="color" value={p.background.color} onChange={(e) => upd((q) => { q.background!.color = e.target.value; q.background!.imageId = undefined; }, 'bgc')} aria-label="Background colour" />
                      <Btn kind="soft" onClick={async () => { const m = (await importMany(await pickFiles('image/*', false)))[0]; if (m) upd((q) => { q.media.push(m); q.background!.imageId = m.id; }); }}><ImageIcon size={14} />Replace with image</Btn>
                    </>}
                  </div>
                )}
              </div>
            )}
            {tab === 'draw' && (
              <div className="flex gap-2 items-center pb-2">
                <Chip active={brush.mode !== 'erase'} onClick={() => setBrush({ ...brush, mode: 'draw' })}>Pen</Chip>
                <Chip active={brush.mode === 'erase'} onClick={() => setBrush({ ...brush, mode: 'erase' })}>Eraser</Chip>
                <input type="color" value={brush.color} onChange={(e) => setBrush({ ...brush, color: e.target.value })} aria-label="Pen colour" />
              </div>
            )}
            <Slider label="Brush size" min={4} max={250} value={brush.size} onChange={(v) => setBrush({ ...brush, size: v })} />
            {tab === 'retouch' && p.retouch.length > 0 && <Btn kind="soft" onClick={() => upd((q) => { q.retouch.pop(); })}>Undo last stroke ({p.retouch.length})</Btn>}
            <p className="text-[11px] text-white/50 mt-1">Retouching never reshapes faces; it only works where you paint.</p>
          </div>
        )}
        {tab === 'text' && <div className="flex flex-wrap gap-2"><Btn kind="primary" onClick={() => addLayer({ text: 'Your text', size: 120 })}><Type size={14} />Add text</Btn><Btn kind="soft" onClick={async () => { const m = (await importMany(await pickFiles('image/*', false)))[0]; if (m) { upd((q) => { q.media.push(m); }); addLayer({ kind: 'image', mediaId: m.id, w: 500, shadow: 0 }, 'image'); } }}><ImageIcon size={14} />Add image / logo</Btn></div>}
        {tab === 'stickers' && <StickerPicker onAdd={(o) => addLayer({ ...o, animIn: 'none' }, o.kind === 'shape' ? 'shape' : 'sticker')} />}
        {tab === 'layers' && (
          <div>
            {!p.layers.length && <p className="text-xs text-white/50">No layers yet. Add text, stickers, images or drawings.</p>}
            {[...p.layers].reverse().map((l) => (
              <div key={l.id} className={`flex items-center gap-1 rounded-lg px-2 py-1 mb-1 ${selLayer === l.id ? 'bg-turq/15' : 'bg-ink-700'}`}>
                <button className="flex-1 text-left text-xs truncate" onClick={() => setSelLayer(l.id)}>{l.kind === 'drawing' ? 'Drawing' : l.overlay?.kind === 'image' ? 'Image' : l.overlay?.kind === 'shape' ? l.overlay.shape : l.overlay?.text}</button>
                <Btn title={l.visible ? 'Hide' : 'Show'} onClick={() => upd((q) => { const x = q.layers.find((y) => y.id === l.id)!; x.visible = !x.visible; })}>{l.visible ? <Eye size={14} /> : <EyeOff size={14} />}</Btn>
                <Btn title="Move up" onClick={() => upd((q) => { const i = q.layers.findIndex((y) => y.id === l.id); if (i < q.layers.length - 1) [q.layers[i], q.layers[i + 1]] = [q.layers[i + 1], q.layers[i]]; })}><ChevronUp size={14} /></Btn>
                <Btn title="Move down" onClick={() => upd((q) => { const i = q.layers.findIndex((y) => y.id === l.id); if (i > 0) [q.layers[i], q.layers[i - 1]] = [q.layers[i - 1], q.layers[i]]; })}><ChevronDown size={14} /></Btn>
                <Btn title="Delete layer" onClick={() => { upd((q) => { q.layers = q.layers.filter((y) => y.id !== l.id); }); setSelLayer(null); }}><Trash2 size={14} /></Btn>
              </div>
            ))}
            {layer?.overlay && (
              <div className="mt-3 card p-3">
                <TextPanel o={layer.overlay} customFonts={fonts}
                  onImportFont={async () => { try { const n = await importFont(); if (n) setFonts((f) => [...new Set([...f, n])]); } catch (e) { toast((e as Error).message, 'error'); } }}
                  onChange={(patch, m) => upd((q) => { Object.assign(q.layers.find((y) => y.id === layer.id)!.overlay!, patch); }, m)} />
              </div>
            )}
          </div>
        )}
        {tab === 'canvas' && <CanvasTab p={p} upd={upd} />}
      </div>

      <nav className="flex gap-1 overflow-x-auto no-scrollbar px-2 py-2 border-t border-white/5 safe-bottom">
        {tabs.map(([k, label, Icon]) => (
          <button key={k} onClick={() => setTab(k)} className={`shrink-0 flex flex-col items-center gap-1 w-16 py-1 rounded-xl text-[10px] ${tab === k ? 'text-turq bg-turq/10' : 'text-white/80 hover:bg-white/5'}`}><Icon size={20} />{label}</button>
        ))}
      </nav>

      {assets && <PhotoExportDialog open={exportOpen} onClose={() => setExportOpen(false)} p={p} assets={assets} />}
    </div>
  );
}

function drawLiveStroke(ctx: CanvasRenderingContext2D, st: Stroke, W: number, H: number) {
  ctx.save();
  ctx.strokeStyle = st.mode === 'draw' ? st.color : st.mode === 'erase' ? 'rgba(255,60,90,.5)' : st.mode === 'restore' ? 'rgba(60,220,140,.5)' : 'rgba(157,59,255,.45)';
  ctx.lineWidth = (st.size * Math.min(W, H)) / 1000;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  st.points.forEach(([x, y], i) => (i ? ctx.lineTo(x * W, y * H) : ctx.moveTo(x * W, y * H)));
  ctx.stroke();
  ctx.restore();
}

function CropOverlay({ crop, aspect, onChange }: { crop: { x: number; y: number; w: number; h: number }; aspect: number | null; onChange: (c: { x: number; y: number; w: number; h: number }) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ mode: string; x0: number; y0: number; c0: typeof crop } | null>(null);
  const down = (mode: string) => (e: React.PointerEvent) => { e.stopPropagation(); (e.target as HTMLElement).setPointerCapture?.(e.pointerId); drag.current = { mode, x0: e.clientX, y0: e.clientY, c0: { ...crop } }; };
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const dx = (e.clientX - d.x0) / r.width, dy = (e.clientY - d.y0) / r.height;
    const c = { ...d.c0 };
    if (d.mode === 'move') { c.x = Math.min(1 - c.w, Math.max(0, c.x + dx)); c.y = Math.min(1 - c.h, Math.max(0, c.y + dy)); }
    else {
      if (d.mode.includes('l')) { c.x = Math.max(0, Math.min(d.c0.x + d.c0.w - 0.05, d.c0.x + dx)); c.w = d.c0.w + (d.c0.x - c.x); }
      if (d.mode.includes('r')) c.w = Math.max(0.05, Math.min(1 - c.x, d.c0.w + dx));
      if (d.mode.includes('t')) { c.y = Math.max(0, Math.min(d.c0.y + d.c0.h - 0.05, d.c0.y + dy)); c.h = d.c0.h + (d.c0.y - c.y); }
      if (d.mode.includes('b')) c.h = Math.max(0.05, Math.min(1 - c.y, d.c0.h + dy));
      if (aspect) { c.h = Math.min(1 - c.y, c.w / aspect); c.w = c.h * aspect; }
    }
    onChange(c);
  };
  return (
    <div ref={ref} className="absolute inset-0" onPointerMove={move} onPointerUp={() => (drag.current = null)}>
      <div className="absolute border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.55)] touch-none cursor-move"
        style={{ left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%` }} onPointerDown={down('move')}>
        <div className="absolute inset-0 grid grid-cols-3 grid-rows-3 pointer-events-none">{Array.from({ length: 9 }).map((_, i) => <div key={i} className="border border-white/20" />)}</div>
        {['tl', 'tr', 'bl', 'br'].map((h) => (
          <div key={h} onPointerDown={down(h)} className="absolute w-5 h-5 bg-white rounded-sm touch-none"
            style={{ [h.includes('t') ? 'top' : 'bottom']: -10, [h.includes('l') ? 'left' : 'right']: -10, cursor: h === 'tl' || h === 'br' ? 'nwse-resize' : 'nesw-resize' }} aria-label={`Crop handle ${h}`} />
        ))}
      </div>
    </div>
  );
}

function CanvasTab({ p, upd }: { p: PhotoProject; upd: (fn: (q: PhotoProject) => void, m?: string) => void }) {
  const base = (() => { const o = orientedSize(p); const c = p.crop ?? { x: 0, y: 0, w: 1, h: 1 }; return { w: Math.round(o.w * c.w), h: Math.round(o.h * c.h) }; })();
  const [w, setW] = useState(p.canvas?.w ?? base.w), [h, setH] = useState(p.canvas?.h ?? base.h);
  const [color, setColor] = useState(p.canvas?.color ?? '#ffffff');
  const pad = (rw: number, rh: number) => { const s = Math.max(base.w / rw, base.h / rh); setW(Math.round(rw * s)); setH(Math.round(rh * s)); };
  return (
    <div>
      <p className="text-xs text-white/60 mb-2">Extend the canvas around your photo (e.g. square post without cropping).</p>
      <div className="flex flex-wrap gap-2 mb-2">{[['1:1', 1, 1], ['4:5', 4, 5], ['9:16', 9, 16], ['16:9', 16, 9]].map(([l, a, b]) => <Chip key={l as string} active={false} onClick={() => pad(a as number, b as number)}>{l}</Chip>)}</div>
      <div className="flex gap-2 items-end">
        <Field label="Width (px)"><input type="number" className={inputCls} value={w} min={1} onChange={(e) => setW(+e.target.value)} /></Field>
        <Field label="Height (px)"><input type="number" className={inputCls} value={h} min={1} onChange={(e) => setH(+e.target.value)} /></Field>
      </div>
      <div className="flex gap-2 items-center my-2 text-xs">
        <Chip active={color === 'transparent'} onClick={() => setColor('transparent')}>Transparent</Chip>
        <input type="color" value={color === 'transparent' ? '#ffffff' : color} onChange={(e) => setColor(e.target.value)} aria-label="Canvas colour" />
      </div>
      <div className="flex gap-2">
        <Btn kind="primary" onClick={() => upd((q) => { q.canvas = { w: Math.max(1, w), h: Math.max(1, h), color }; })}>Apply canvas</Btn>
        {p.canvas && <Btn kind="soft" onClick={() => upd((q) => { q.canvas = undefined; })}>Remove</Btn>}
      </div>
    </div>
  );
}

function PhotoExportDialog({ open, onClose, p, assets }: { open: boolean; onClose: () => void; p: PhotoProject; assets: PhotoAssets }) {
  const [format, setFormat] = useState<PhotoFormat>('image/jpeg');
  const [quality, setQuality] = useState(92);
  const [size, setSize] = useState<'orig' | '4k' | '1080' | 'custom'>('orig');
  const [cw, setCw] = useState(outputSize(p).w);
  const [ch, setCh] = useState(outputSize(p).h);
  const [meta, setMeta] = useState(false);
  const [noGps, setNoGps] = useState(true);
  const [fmts, setFmts] = useState<PhotoFormat[]>(['image/jpeg', 'image/png']);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ blob: Blob; url: string; name: string } | null>(null);
  useEffect(() => { void Promise.all((['image/jpeg', 'image/png', 'image/webp', 'image/avif'] as PhotoFormat[]).map(async (f) => ((await canEncode(f)) ? f : null))).then((l) => setFmts(l.filter(Boolean) as PhotoFormat[])); }, []);
  const opts = size === 'orig' ? {} : size === '4k' ? { longSide: 3840 } : size === '1080' ? { longSide: 1920 } : { width: cw, height: ch };
  const d = exportDims(p, opts);
  const src = Math.max(p.width, p.height);
  const upscaled = Math.max(d.w, d.h) > src * 1.01 && !p.canvas;
  const transparentOk = format !== 'image/jpeg';
  const hasAlpha = p.background?.mode === 'transparent' || p.canvas?.color === 'transparent';
  const ext = format.split('/')[1].replace('jpeg', 'jpg');
  const run = async () => {
    setBusy(true);
    try {
      const blob = await exportPhoto(p, assets, { format, quality: quality / 100, ...opts, keepMetadata: meta, removeLocation: noGps });
      const name = `${p.name.replace(/[^\w\- ]+/g, '')}_${d.w}x${d.h}.${ext}`;
      await putExport(blob, { id: uid(), name, mime: format, size: blob.size, createdAt: Date.now(), width: d.w, height: d.h, thumb: p.thumb });
      setResult({ blob, url: URL.createObjectURL(blob), name });
      // refresh project thumbnail
      const thumbC = renderPhoto(p, assets, { scale: 240 / Math.max(outputSize(p).w, outputSize(p).h) });
      usePhoto.getState().update((q) => { q.thumb = thumbC.toDataURL('image/jpeg', 0.7); return q; });
    } catch (e) { toast((e as Error).message, 'error'); }
    setBusy(false);
  };
  const close = () => { if (result) URL.revokeObjectURL(result.url); setResult(null); onClose(); };
  return (
    <Modal open={open} onClose={close} title="Export photo">
      {!result ? (
        <div className="space-y-2">
          <Field label="Format"><Seg value={format} options={fmts.map((f) => ({ v: f, label: f.split('/')[1].toUpperCase().replace('JPEG', 'JPG') }))} onChange={setFormat} /></Field>
          {(format === 'image/jpeg' || format === 'image/webp' || format === 'image/avif') && <Slider label="Quality" display={`${quality}${format === 'image/webp' && quality === 100 ? ' (lossless)' : ''}`} min={40} max={100} value={quality} onChange={setQuality} />}
          {format === 'image/png' && <p className="text-xs text-white/50">PNG is lossless{hasAlpha ? ' and keeps transparency' : ''}.</p>}
          {hasAlpha && !transparentOk && <p className="text-xs text-amber-300">JPG has no transparency; the background becomes white. Choose PNG or WebP to keep it.</p>}
          <Field label="Size">
            <Seg value={size} options={[{ v: 'orig', label: 'Original' }, { v: '4k', label: '4K UHD' }, { v: '1080', label: '1080p' }, { v: 'custom', label: 'Custom' }]} onChange={setSize} />
          </Field>
          {size === 'custom' && <div className="flex gap-2"><input type="number" className={inputCls} value={cw} onChange={(e) => setCw(+e.target.value)} aria-label="Width" /><input type="number" className={inputCls} value={ch} onChange={(e) => setCh(+e.target.value)} aria-label="Height" /></div>}
          <div className="text-xs text-white/60">Output {d.w}×{d.h}px ({((d.w * d.h) / 1e6).toFixed(1)} MP)</div>
          {upscaled && <p className="text-xs text-amber-300">Upscaled from {p.width}×{p.height}. This is larger, but cannot add real detail that was not in the original. For better upscaling use the Quality Enhancer.</p>}
          {d.w * d.h > maxCanvasArea() && <p className="text-xs text-red-300">Too large for this browser. Choose a smaller size.</p>}
          {format === 'image/jpeg' && (
            <>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={meta} onChange={(e) => setMeta(e.target.checked)} />Keep camera metadata (EXIF)</label>
              {meta && <label className="flex items-center gap-2 text-sm pl-6"><input type="checkbox" checked={noGps} onChange={(e) => setNoGps(e.target.checked)} />Remove location (GPS)</label>}
            </>
          )}
          {format !== 'image/jpeg' && <p className="text-[11px] text-white/40">Metadata (including location) is removed from PNG/WebP/AVIF exports.</p>}
          {busy ? <Progress value={0.5} label="Rendering at full resolution…" /> : (
            <div className="flex justify-end gap-2 pt-2"><Btn onClick={close}>Cancel</Btn><Btn kind="primary" disabled={d.w * d.h > maxCanvasArea()} onClick={run}><Download size={16} />Export</Btn></div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <img src={result.url} alt="Exported" className="w-full max-h-72 object-contain rounded-xl checker" />
          <p className="text-xs text-white/60">{result.name} · {fmtBytes(result.blob.size)}</p>
          <div className="flex justify-end gap-2">
            <Btn kind="soft" onClick={() => share(result.blob, result.name)}><Share2 size={16} />Share</Btn>
            <Btn kind="primary" onClick={() => download(result.blob, result.name)}><Download size={16} />Save to device</Btn>
            <Btn onClick={close}>Close</Btn>
          </div>
        </div>
      )}
    </Modal>
  );
}

