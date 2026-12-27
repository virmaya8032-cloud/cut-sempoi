import { useCallback, useEffect, useMemo, useState } from 'react';
import type React from 'react';
import {
  Film, Image as ImageIcon, LayoutTemplate, Images, Sparkles, RefreshCw, Minimize2, Eraser, Music2, Clapperboard, LayoutGrid,
  FolderDown, Settings as Cog, Search, MoreVertical, Copy, Trash2, Pencil, Download, Upload, Clock, HardDrive, History, Plus, Home as HomeIcon, Flame, Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { VIDEO_TEMPLATES } from '../lib/templates';
import { TemplateThumb } from './TemplateThumb';
import AppFooter from '../components/AppFooter';
import { useNav, toast } from '../store/app';
import { useT } from '../i18n';
import { listProjects, deleteProject, saveProject, exportProjectFile, importProjectFile, kvGet, kvSet } from '../lib/db';
import { useStorageInfo } from '../lib/useStorage';
import { importFile, whenMediaSaved, pickFiles, fmtTime, fmtBytes, resLabel, download } from '../lib/media';
import { createPhotoProject, createVideoProject, duplicateProject } from '../lib/projects';
import { projectDuration } from '../lib/timeline';
import type { Project } from '../lib/types';
import { Btn, Modal, inputCls } from '../components/ui';

export async function importMany(files: File[]) {
  const ok = [];
  for (const f of files) {
    try { ok.push(await importFile(f)); } catch (e) { toast((e as Error).message, 'error'); }
  }
  return ok;
}

export default function Home() {
  const t = useT();
  const go = useNav((s) => s.go);
  const [projects, setProjects] = useState<Project[]>([]);
  const [q, setQ] = useState('');
  const [menu, setMenu] = useState<Project | null>(null);
  const [renaming, setRenaming] = useState<Project | null>(null);
  const [confirmDel, setConfirmDel] = useState<Project | null>(null);
  const [busy, setBusy] = useState(false);
  const { info: storage, reload: reloadStorage } = useStorageInfo();
  const [recovery, setRecovery] = useState<Project | null>(null);

  const refresh = useCallback(async () => {
    setProjects(await listProjects());
    void reloadStorage();
  }, [reloadStorage]);
  useEffect(() => {
    void refresh();
    void (async () => {
      const r = await kvGet<{ id: string; at: number }>('recovery');
      if (!r) return;
      const p = (await listProjects()).find((x) => x.id === r.id);
      if (p) setRecovery(p);
    })();
  }, [refresh]);

  const open = (p: Project) => go({ name: p.kind, id: p.id });

  const newVideo = async () => {
    const files = await pickFiles('video/*,image/*');
    if (!files.length) return;
    setBusy(true);
    const media = await importMany(files);
    setBusy(false);
    if (!media.length) return;
    const p = await createVideoProject(media);
    open(p);
  };
  const newPhoto = async () => {
    const files = await pickFiles('image/*,.heic,.heif,.avif,.tif,.tiff', false);
    if (!files.length) return;
    setBusy(true);
    const [m] = await importMany(files);
    setBusy(false);
    if (!m) return;
    open(await createPhotoProject(m));
  };

  const quick: { label: string; icon: LucideIcon; tool?: string; route?: () => void }[] = [
    { label: '4K Enhancer', icon: Sparkles, tool: 'enhance' },
    { label: 'Slideshow', icon: Images, route: () => go({ name: 'slideshow' }) },
    { label: 'Compress', icon: Minimize2, tool: 'video-compress' },
    { label: 'Convert', icon: RefreshCw, tool: 'video-convert' },
    { label: 'Remove BG', icon: Eraser, tool: 'bg-remove' },
    { label: 'Video → Audio', icon: Music2, tool: 'video-to-audio' },
    { label: 'Video → GIF', icon: Clapperboard, tool: 'video-to-gif' },
    { label: 'Collage', icon: LayoutGrid, tool: 'collage' },
  ];
  const trending = VIDEO_TEMPLATES.slice(0, 8);
  const openTemplate = (id: string) => { sessionStorage.setItem('cs-template', id); go({ name: 'templates', kind: 'video' }); };
  const [createOpen, setCreateOpen] = useState(false);

  const filtered = useMemo(() => projects.filter((p) => p.name.toLowerCase().includes(q.toLowerCase())), [projects, q]);
  const drafts = filtered.filter((p) => p.kind === 'video' && p.draft);
  const pct = storage.status === 'ready' && storage.quota ? storage.usage / storage.quota : 0;

  const backup = async (p: Project) => {
    setMenu(null);
    await whenMediaSaved();
    download(await exportProjectFile(p), `${p.name}.cutsempoi`);
  };
  const restore = async () => {
    const [f] = await pickFiles('.cutsempoi,application/json', false);
    if (!f) return;
    try { await importProjectFile(f); toast(t('Project restored'), 'ok'); void refresh(); } catch (e) { toast((e as Error).message, 'error'); }
  };

  return (
    <div className="min-h-full safe-top relative pb-[calc(8rem+env(safe-area-inset-bottom))]">
      <div className="glow-bg" />
      <div className="relative max-w-5xl mx-auto">
      <header className="flex flex-wrap items-center gap-3 px-5 pt-6 pb-2">
        <img src="/icons/logo.png" alt="" className="w-14 h-14 shrink-0 rounded-2xl shadow-[0_0_24px_rgba(255,45,149,.55)]" />
        <div className="flex-1 min-w-0">
          <h1 className="text-[26px] title-xl leading-none [overflow-wrap:anywhere]"><span className="text-white">Cut</span> <span className="text-turq">Sempoi</span></h1>
          <p className="text-xs text-white/60 mt-1 [overflow-wrap:anywhere]">{t('Easy Edits, Stunning Results!')}</p>
        </div>
        <span className="text-[11px] font-extrabold px-2.5 py-1.5 rounded-full bg-gradient-to-r from-volt to-turq shadow-glow whitespace-nowrap">{t('4K • FREE')}</span>
      </header>

      {recovery && (
        <div className="mx-5 mt-3 card p-3 flex items-center gap-3 border-turq/30">
          <History size={18} className="text-turq shrink-0" />
          <div className="flex-1 text-sm">{t('Continue where you left off:')} <b>{recovery.name}</b></div>
          <Btn kind="primary" onClick={() => open(recovery)}>{t('Open')}</Btn>
          <Btn onClick={() => { setRecovery(null); void kvSet('recovery', null); }}>{t('Dismiss')}</Btn>
        </div>
      )}

      <section className="px-5 mt-5 grid grid-cols-1 min-[260px]:grid-cols-2 gap-3">
        <HeroCard title={t('New Video Project')} sub={t('Up to 4K · 60 fps')} icon={Film} onClick={newVideo} disabled={busy}
          className="bg-gradient-to-br from-turq via-[#d03ad0] to-volt shadow-[0_10px_30px_rgba(255,45,149,.35)]" />
        <HeroCard title={t('Edit Photo')} sub={t('Full resolution')} icon={ImageIcon} onClick={newPhoto} disabled={busy}
          className="bg-gradient-to-br from-volt to-[#2d0b5a] shadow-[0_10px_30px_rgba(157,59,255,.35)]" />
      </section>
      {busy && <p className="px-5 pt-3 text-sm text-turq" role="status">{t('Importing media…')}</p>}

      <SectionTitle icon={Flame} title={t('Trending Templates')}>
        <button className="text-turq" onClick={() => go({ name: 'templates', kind: 'video' })}>{t('Video ›')}</button>
        <button className="text-turq" onClick={() => go({ name: 'templates', kind: 'photo' })}>{t('Photo ›')}</button>
      </SectionTitle>
      <div className="flex gap-3 overflow-x-auto no-scrollbar px-5 pb-1 snap-x scroll-pl-5">
        {trending.map((tp) => (
          <button key={tp.id} onClick={() => openTemplate(tp.id)} aria-label={t('Template {name}', { name: tp.name })}
            className="snap-start shrink-0 w-[108px] h-[172px] rounded-2xl relative overflow-hidden p-2.5 flex flex-col justify-end text-left border border-white/15 active:scale-95 transition"
            style={{ background: `linear-gradient(160deg, ${tp.colors[0]}, ${tp.colors[1]} 85%)` }}>
            <TemplateThumb kind="video" id={tp.id} />
            <span className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/5 to-transparent" />
            {tp.beat && <span className="absolute top-2 left-2 text-[9px] font-extrabold bg-turq text-white px-1.5 py-0.5 rounded-full">BEAT</span>}
            <span className="absolute top-2 right-2 text-[9px] font-bold bg-black/50 px-1.5 py-0.5 rounded-full">{tp.aspect.join(':')}</span>
            <span className="relative text-[13px] font-extrabold leading-tight">{tp.name}</span>
            <span className="relative text-[10px] text-white/75">{tp.cat}</span>
          </button>
        ))}
      </div>

      <SectionTitle icon={Zap} title={t('Quick Tools')}>
        <button className="text-turq" onClick={() => go({ name: 'toolbox' })}>{t('All 24 ›')}</button>
      </SectionTitle>
      <section className="px-5 grid grid-cols-4 sm:grid-cols-8 gap-x-2 gap-y-4">
        {quick.map((q) => (
          <button key={q.label} onClick={() => (q.route ? q.route() : go({ name: 'tool', tool: q.tool! }))} className="flex flex-col items-center gap-1.5 active:scale-95 transition">
            <span className="icon-tile w-14 h-14"><q.icon size={24} className="text-turq" /></span>
            <span className="text-[10.5px] leading-tight text-white/85 text-center">{t(q.label)}</span>
          </button>
        ))}
      </section>

      <SectionTitle icon={Clock} title={t('Continue Editing')} />
      <section className="px-5">
        <div className="flex items-center gap-2 mb-3">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search projects')} className={inputCls + ' pl-9'} />
          </div>
          <Btn kind="soft" title={t('Restore project file')} onClick={restore}><Upload size={16} /><span className="hidden sm:inline">{t('Restore project file')}</span></Btn>
        </div>

        {drafts.length > 0 && <ProjectRow title={t('Draft Projects')} items={drafts} onOpen={open} onMenu={setMenu} t={t} />}
        <ProjectRow title={t('Recent Projects')} items={filtered} onOpen={open} onMenu={setMenu} empty={t('No projects yet')} hint={t('Tip: tap one of the + cards above to import media from your device.')} t={t} />
      </section>

      <section className="px-5 py-4">
        <div className="card p-4">
          <h2 className="flex items-center gap-2 text-sm mb-2 font-normal"><HardDrive size={16} className="text-turq shrink-0" aria-hidden /><span>{t('Storage used')}:{' '}
            <span data-testid="storage-status" data-status={storage.status} role="status">
              {storage.status === 'loading' ? t('Calculating storage…')
                : storage.status === 'unavailable' ? t('Storage size is not available in this browser.')
                : storage.status === 'failed' ? `${t('Storage size is not available in this browser.')} (${storage.error})`
                : storage.usage === 0 ? `${fmtBytes(0)} · ${t('Nothing stored yet')}`
                : `${fmtBytes(storage.usage)}${storage.quota ? ` ${t('of {quota}', { quota: fmtBytes(storage.quota) })}` : ''}`}
            </span></span></h2>
          <div className="h-2 rounded-full bg-ink-900 overflow-hidden" aria-hidden><div className="h-full bg-gradient-to-r from-turq to-volt" style={{ width: `${Math.min(100, pct * 100)}%` }} /></div>
          <p className="text-xs text-white/50 mt-2">{t('Everything is stored only on this device. Manage storage in Settings.')}</p>
        </div>
      </section>
      <AppFooter className="px-5 pt-2 pb-4" />

      </div>

      <nav style={{ bottom: "calc(env(safe-area-inset-bottom) + 12px)" }} className="fixed left-3 right-3 z-30 max-w-lg mx-auto h-[66px] px-1 rounded-3xl bg-ink-800/85 backdrop-blur-xl border border-white/10 flex items-center justify-around gap-0.5 text-[10px] text-white/55" aria-label={t('Main navigation')}>
        <NavBtn icon={HomeIcon} label={t('Home')} active onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} />
        <NavBtn icon={LayoutTemplate} label={t('Templates')} onClick={() => go({ name: 'templates', kind: 'video' })} />
        <button aria-label={t('Create')} aria-haspopup="dialog" onClick={() => setCreateOpen(true)}
          className="-mt-9 shrink-0 w-[min(62px,24vw)] h-[min(62px,24vw)] rounded-full bg-gradient-to-br from-turq to-volt grid place-items-center text-white shadow-[0_0_0_6px_#0a0510,0_0_30px_rgba(255,45,149,.75)] active:scale-95 transition">
          <Plus size={32} strokeWidth={2.6} />
        </button>
        <NavBtn icon={FolderDown} label={t('Exports')} onClick={() => go({ name: 'exports' })} />
        <NavBtn icon={Cog} label={t('Settings')} onClick={() => go({ name: 'settings' })} />
      </nav>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title={t('Create')}>
        <div className="grid grid-cols-2 gap-3">
          {[
            { l: 'New Video', i: Film, f: newVideo }, { l: 'Edit Photo', i: ImageIcon, f: newPhoto },
            { l: 'Slideshow', i: Images, f: () => go({ name: 'slideshow' }) }, { l: 'From Template', i: LayoutTemplate, f: () => go({ name: 'templates', kind: 'video' }) },
          ].map((c) => (
            <button key={c.l} onClick={() => { setCreateOpen(false); void c.f(); }} className="card p-4 flex flex-col items-center gap-2 active:scale-95 transition">
              <span className="icon-tile w-12 h-12"><c.i size={22} className="text-turq" /></span><span className="text-sm font-semibold">{t(c.l)}</span>
            </button>
          ))}
        </div>
      </Modal>

      <Modal open={!!menu} onClose={() => setMenu(null)} title={menu?.name ?? ''}>
        {menu && (
          <div className="grid gap-2">
            <Btn kind="soft" onClick={() => { setRenaming(menu); setMenu(null); }}><Pencil size={16} />{t('Rename')}</Btn>
            <Btn kind="soft" onClick={async () => { await duplicateProject(menu.id); setMenu(null); void refresh(); toast(t('Project duplicated'), 'ok'); }}><Copy size={16} />{t('Duplicate')}</Btn>
            <Btn kind="soft" onClick={() => backup(menu)}><Download size={16} />{t('Back up project')}</Btn>
            <Btn kind="danger" onClick={() => { setConfirmDel(menu); setMenu(null); }}><Trash2 size={16} />{t('Delete')}</Btn>
          </div>
        )}
      </Modal>

      <Modal open={!!renaming} onClose={() => setRenaming(null)} title={t('Rename')}>
        {renaming && (
          <form onSubmit={async (e) => {
            e.preventDefault();
            const name = String(new FormData(e.currentTarget).get('name') || '').trim();
            if (name) { await saveProject({ ...renaming, name, updatedAt: Date.now() }); void refresh(); }
            setRenaming(null);
          }}>
            <input name="name" defaultValue={renaming.name} autoFocus className={inputCls} maxLength={80} />
            <div className="flex justify-end gap-2 mt-4"><Btn onClick={() => setRenaming(null)}>{t('Cancel')}</Btn><Btn kind="primary" type="submit">{t('Save')}</Btn></div>
          </form>
        )}
      </Modal>

      <Modal open={!!confirmDel} onClose={() => setConfirmDel(null)} title={t('Delete project?')}>
        {confirmDel && (
          <>
            <p className="text-sm text-white/70">{t('"{name}" will be removed from Cut Sempoi. The original files on your device are not affected. This cannot be undone.', { name: confirmDel.name })}</p>
            <div className="flex justify-end gap-2 mt-4">
              <Btn onClick={() => setConfirmDel(null)}>{t('Cancel')}</Btn>
              <Btn kind="danger" onClick={async () => { await deleteProject(confirmDel.id); setConfirmDel(null); void refresh(); }}>{t('Delete')}</Btn>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}

function ProjectRow({ title, items, onOpen, onMenu, empty, hint, t }: { title: string; items: Project[]; onOpen: (p: Project) => void; onMenu: (p: Project) => void; empty?: string; hint?: string; t: (k: string, v?: Record<string, string | number>) => string }) {
  return (
    <div className="mb-5">
      <h2 className="text-sm font-semibold text-white/80 mb-2">{title}</h2>
      {!items.length && empty && <div className="card p-6 text-center"><p className="text-sm text-white/60">{empty}</p>{hint && <p className="text-xs text-white/40 mt-1">{hint}</p>}</div>}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {items.map((p) => {
          const w = p.kind === 'video' ? p.width : p.width;
          const h = p.kind === 'video' ? p.height : p.height;
          return (
            <div key={p.id} className="card overflow-hidden group">
              <button className="block w-full aspect-video bg-ink-950 relative" onClick={() => onOpen(p)} aria-label={t('Open {name}', { name: p.name })}>
                {p.thumb ? <img src={p.thumb} alt="" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-white/20">{p.kind === 'video' ? <Film /> : <ImageIcon />}</div>}
                <span className="absolute top-1.5 left-1.5 text-[10px] rounded-md bg-black/60 px-1.5 py-0.5">{t(p.kind === 'video' ? 'Video' : 'Photo')} · {resLabel(w, h)}</span>
                {p.kind === 'video' && <span className="absolute bottom-1.5 right-1.5 text-[10px] rounded-md bg-black/60 px-1.5 py-0.5 tabular-nums">{fmtTime(projectDuration(p), false)}</span>}
              </button>
              <div className="flex items-center p-2 gap-1">
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-medium truncate">{p.name}</div>
                  <div className="text-[10px] text-white/45 flex items-center gap-1"><Clock size={10} />{new Date(p.updatedAt).toLocaleString()}</div>
                  <div className="text-[10px] text-white/35">{w}×{h}</div>
                </div>
                <Btn title={t('Project options')} className="!p-1.5" onClick={() => onMenu(p)}><MoreVertical size={16} /></Btn>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function HeroCard({ title, sub, icon: Icon, onClick, disabled, className }: { title: string; sub: string; icon: LucideIcon; onClick: () => void; disabled?: boolean; className: string }) {
  // Icon (top-left) and + badge (top-right) share the top row; title and subtitle sit below with
  // the full card width, so nothing overlaps at 320px, in Malay or at 200% zoom.
  return (
    <button onClick={onClick} disabled={disabled} data-hero
      className={`relative min-h-[172px] rounded-3xl p-3.5 overflow-hidden text-left flex flex-col active:scale-[.97] transition ${className}`}>
      <Icon size={130} strokeWidth={1.2} className="absolute -right-6 -bottom-8 text-white/15 -rotate-12" aria-hidden />
      <span className="relative flex items-start justify-between gap-2 mb-3">
        <span className="w-11 h-11 rounded-2xl bg-white/20 backdrop-blur grid place-items-center shrink-0"><Icon size={22} aria-hidden /></span>
        <span data-hero-plus className="w-9 h-9 rounded-full bg-white text-volt grid place-items-center shadow-lg shrink-0"><Plus size={20} strokeWidth={3} aria-hidden /></span>
      </span>
      <span className="relative mt-auto text-[19px] title-xl leading-[1.05] [overflow-wrap:anywhere]">{title}</span>
      <span data-hero-sub className="relative text-[11px] text-white/85 mt-1 [overflow-wrap:anywhere]">{sub}</span>
    </button>
  );
}

function SectionTitle({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-5 mt-7 mb-3">
      <Icon size={18} className="text-turq shrink-0" aria-hidden />
      <h2 className="flex-1 min-w-0 text-base font-extrabold">{title}</h2>
      <div className="flex flex-wrap gap-3 text-xs font-bold">{children}</div>
    </div>
  );
}

function NavBtn({ icon: Icon, label, active, onClick }: { icon: LucideIcon; label: string; active?: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} className={`flex flex-col items-center gap-1 flex-1 min-w-0 max-w-[64px] overflow-hidden ${active ? 'text-turq' : 'hover:text-white'}`}>
      <Icon size={20} className="shrink-0" aria-hidden /><span className="max-w-full truncate">{label}</span>
    </button>
  );
}
