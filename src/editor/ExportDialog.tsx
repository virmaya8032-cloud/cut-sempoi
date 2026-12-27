// Professional export dialog: resolution, fps, codec, container, bitrate, estimates, progress, cancel, validation.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Share2, CheckCircle2, AlertTriangle } from 'lucide-react';
import type { VideoProject } from '../lib/types';
import { Modal, Btn, Seg, Slider, Field, Progress, inputCls } from '../components/ui';
import { exportVideo, supportedCodecs, defaultBitrate, estimateSize, hasWebCodecs, type VCodec, type Container, primeExportAudio } from '../lib/exportVideo';
import { projectDuration } from '../lib/timeline';
import { fmtBytes, download, share, loadVideo } from '../lib/media';
import { putExport, saveProject, uid } from '../lib/db';
import { useVideo, toast } from '../store/app';
import { lastMixUnreadable, clearDecodedAudio } from '../lib/audioMix';
import { logError } from '../lib/errorLog';

const RES = [
  { id: 'orig', label: 'Original' }, { id: '480', label: '480p' }, { id: '720', label: '720p HD' }, { id: '1080', label: '1080p Full HD' },
  { id: '1440', label: '1440p QHD' }, { id: '2160', label: '2160p 4K' }, { id: 'dci', label: '4096×2160 DCI 4K' }, { id: 'custom', label: 'Custom' },
];

/** File name with the type the browser really made (some phones record MP4 when WebM was chosen, and the other way round). */
function fileName(project: string, h: number, blob: Blob) {
  const ext = blob.type.includes('webm') ? 'webm' : 'mp4';
  return `${project.replace(/[\\/:*?"<>|\p{Cc}]+/gu, '').trim().slice(0, 80) || 'video'}_${h}p.${ext}`;
}

export function exportSize(p: VideoProject, res: string, custom: { w: number; h: number }) {
  const even = (n: number) => Math.max(16, Math.min(8192, Math.round((n || 0) / 2) * 2));
  if (res === 'orig') return { w: p.width, h: p.height };
  if (res === 'custom') return { w: even(custom.w), h: even(custom.h) };
  if (res === 'dci') return { w: 4096, h: 2160 };
  const short = +res;
  const k = short / Math.min(p.width, p.height);
  return { w: even(p.width * k), h: even(p.height * k) };
}

export default function ExportDialog({ open, onClose, p }: { open: boolean; onClose: () => void; p: VideoProject }) {
  const [res, setRes] = useState('orig');
  const [custom, setCustom] = useState({ w: p.width, h: p.height });
  const [fps, setFps] = useState(p.fps);
  const [codec, setCodec] = useState<VCodec>('avc');
  const [container, setContainer] = useState<Container>('mp4');
  const [codecs, setCodecs] = useState<VCodec[] | null>(null);
  const [audio, setAudio] = useState(true);
  const [normalize, setNormalize] = useState(false);
  const [mbps, setMbps] = useState(0);
  const [state, setState] = useState<{ stage: 'setup' | 'run' | 'done' | 'error'; f: number; eta: number; label: string; blob?: Blob; err?: string; check?: string }>({ stage: 'setup', f: 0, eta: 0, label: '' });
  const abort = useRef<AbortController | null>(null);
  const running = useRef(false); // blocks a second export from a double tap / double click
  const previewUrl = useMemo(() => (state.blob ? URL.createObjectURL(state.blob) : ''), [state.blob]);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);
  const { w, h } = exportSize(p, res, custom);
  const dur = projectDuration(p);
  const auto = defaultBitrate(w, h, fps);
  const bitrate = mbps > 0 ? mbps * 1e6 : auto;
  const maxSrc = useMemo(() => p.media.filter((m) => m.kind !== 'audio').reduce((a, m) => Math.max(a, Math.min(m.width, m.height)), 0), [p.media]);
  const upscaled = maxSrc > 0 && Math.min(w, h) > maxSrc;

  useEffect(() => {
    if (!open) return;
    setCodecs(null);
    void supportedCodecs(w, h, fps).then((c) => {
      setCodecs(c);
      if (c.length && !c.includes(codec)) setCodec(c[0]);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, w, h, fps]);
  const pickContainer = (c: Container) => {
    setContainer(c);
    if (c === 'webm' && (codec === 'avc' || codec === 'hevc')) setCodec(codecs?.includes('vp9') ? 'vp9' : 'av1');
    if (c === 'mp4' && codecs?.includes('avc')) setCodec('avc');
  };

  const run = async () => {
    if (running.current) return;
    running.current = true;
    primeExportAudio(); // must happen inside the tap (iPhone)
    abort.current = new AbortController();
    // keep the screen on: a phone that locks itself stops the export
    let lock: WakeLockSentinel | undefined;
    try { lock = await navigator.wakeLock?.request('screen'); } catch { /* not allowed (e.g. battery saver) */ }
    setState({ stage: 'run', f: 0, eta: 0, label: 'Starting' });
    try {
      const blob = await exportVideo(p, {
        width: w, height: h, fps, bitrate, codec, container, includeAudio: audio, normalizeAudio: normalize, signal: abort.current.signal,
        onProgress: (f, eta, label) => setState((s) => ({ ...s, f, eta, label })),
      });
      // validate the real output by reading it back
      let check = '';
      try {
        const url = URL.createObjectURL(blob);
        const v = await loadVideo(url);
        check = `Verified: ${v.videoWidth}×${v.videoHeight}, ${v.duration.toFixed(2)} s (expected ${w}×${h}, ${dur.toFixed(2)} s)`;
        if (v.videoWidth !== w || v.videoHeight !== h) check = 'Warning: ' + check;
        URL.revokeObjectURL(url);
      } catch { check = 'Saved. (This browser cannot play the chosen codec back for verification.)'; }
      const name = fileName(p.name, h, blob);
      try {
        await putExport(blob, { id: uid(), name, mime: blob.type, size: blob.size, createdAt: Date.now(), width: w, height: h, duration: dur, fps, thumb: p.thumb });
      } catch (e) {
        // e.g. storage full: the video itself is fine, so keep it and let the user save it.
        logError('export-store', e);
        check += ` · Not kept in My Exports: ${(e as Error).message} Use "Save to device" now.`;
      }
      const cur = useVideo.getState().project;
      if (cur?.draft) { cur.draft = false; await saveProject({ ...cur, draft: false }); }
      if (audio && lastMixUnreadable.length) check += ` · No sound could be read from: ${lastMixUnreadable.join(', ')} (if it has sound, this browser cannot decode it).`;
      setState({ stage: 'done', f: 1, eta: 0, label: 'Done', blob, check });
    } catch (e) {
      const err = e as Error;
      if (err.name === 'AbortError') { setState({ stage: 'setup', f: 0, eta: 0, label: '' }); toast('Export cancelled'); return; }
      logError('export', err);
      setState({ stage: 'error', f: 0, eta: 0, label: '', err: err.message });
    } finally {
      running.current = false;
      void lock?.release().catch(() => {});
      clearDecodedAudio();
    }
  };

  const close = () => { abort.current?.abort(); setState({ stage: 'setup', f: 0, eta: 0, label: '' }); onClose(); };
  const name = state.blob ? fileName(p.name, h, state.blob) : '';

  return (
    <Modal open={open} onClose={state.stage === 'run' ? () => {} : close} title="Export video" wide>
      {state.stage === 'setup' && (
        <div className="space-y-2">
          <Field label="Resolution"><div className="flex flex-wrap gap-1">{RES.map((r) => <button key={r.id} onClick={() => setRes(r.id)} className={`px-3 py-1.5 rounded-lg text-xs ${res === r.id ? 'bg-turq text-ink-950' : 'bg-ink-700'}`}>{r.label}</button>)}</div></Field>
          {res === 'custom' && (
            <div className="flex gap-2">
              <input type="number" className={inputCls} value={custom.w} step={2} min={16} max={8192} onChange={(e) => setCustom({ ...custom, w: +e.target.value })} aria-label="Width" />
              <input type="number" className={inputCls} value={custom.h} step={2} min={16} max={8192} onChange={(e) => setCustom({ ...custom, h: +e.target.value })} aria-label="Height" />
            </div>
          )}
          <div className="text-xs text-white/60">Output: <b className="text-white">{w}×{h}</b> · {dur.toFixed(1)} s</div>
          {upscaled && <div className="text-xs text-amber-300 flex gap-1 items-start"><AlertTriangle size={14} className="shrink-0" />Your sources are at most {maxSrc}p. This output is <b>upscaled</b>, not native — it will be larger but cannot add real detail.</div>}
          <Field label="Frame rate"><Seg value={fps} options={[24, 25, 30, 50, 60].map((f) => ({ v: f, label: `${f} fps` }))} onChange={setFps} /></Field>
          <Field label="Format"><Seg value={container} options={[{ v: 'mp4', label: 'MP4' }, { v: 'webm', label: 'WebM' }]} onChange={pickContainer} /></Field>
          <Field label="Codec">
            {codecs === null ? <span className="text-xs text-white/50">Checking what this device can encode at {w}×{h}…</span>
              : codecs.length === 0 ? <span className="text-xs text-red-300">{hasWebCodecs() ? `This device cannot encode ${w}×${h}. Choose a lower resolution.` : 'This browser lacks WebCodecs. Export will record in real time (WebM/MP4 depending on browser).'}</span>
              : <Seg value={codec} options={(['avc', 'hevc', 'vp9', 'av1'] as VCodec[]).filter((c) => codecs.includes(c) && (container === 'mp4' || c === 'vp9' || c === 'av1')).map((c) => ({ v: c, label: { avc: 'H.264', hevc: 'H.265 / HEVC', vp9: 'VP9', av1: 'AV1' }[c] }))} onChange={setCodec} />}
          </Field>
          <Slider label="Bitrate" display={`${(bitrate / 1e6).toFixed(1)} Mbps${mbps === 0 ? ' (auto)' : ''}`} min={0} max={150} step={0.5} value={mbps} onChange={setMbps} onReset={() => setMbps(0)} />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={audio} onChange={(e) => setAudio(e.target.checked)} />Include audio</label>
          {audio && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={normalize} onChange={(e) => setNormalize(e.target.checked)} />Normalize audio loudness</label>}
          <div className="text-xs text-white/60">Estimated file size: <b className="text-white">{fmtBytes(estimateSize(dur, bitrate, audio))}</b> · No watermark</div>
          <div className="flex justify-end gap-2 pt-2">
            <Btn onClick={close}>Cancel</Btn>
            <Btn kind="primary" disabled={dur <= 0 || (codecs !== null && codecs.length === 0 && hasWebCodecs())} onClick={run}><Download size={16} />Export</Btn>
          </div>
        </div>
      )}
      {state.stage === 'run' && (
        <Progress value={state.f} label={state.label} eta={state.eta > 0 ? `About ${Math.ceil(state.eta)} s remaining` : ''} onCancel={() => abort.current?.abort()} />
      )}
      {state.stage === 'done' && state.blob && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-turq"><CheckCircle2 />Export complete · {fmtBytes(state.blob.size)}</div>
          <p className="text-xs text-white/60">{state.check}</p>
          <video src={previewUrl} controls playsInline className="w-full max-h-72 rounded-xl bg-black" />
          <div className="flex flex-wrap gap-2 justify-end">
            <Btn kind="soft" onClick={() => share(state.blob!, name)}><Share2 size={16} />Share</Btn>
            <Btn kind="primary" onClick={() => download(state.blob!, name)}><Download size={16} />Save to device</Btn>
            <Btn onClick={close}>Close</Btn>
          </div>
          <p className="text-[11px] text-white/40">A copy is also kept in My Exports.</p>
        </div>
      )}
      {state.stage === 'error' && (
        <div className="space-y-3">
          <div className="flex gap-2 text-red-300 text-sm"><AlertTriangle className="shrink-0" />{state.err}</div>
          <div className="flex justify-end gap-2"><Btn onClick={() => setState({ stage: 'setup', f: 0, eta: 0, label: '' })}>Back</Btn><Btn kind="primary" onClick={run}>Try again</Btn></div>
        </div>
      )}
    </Modal>
  );
}
