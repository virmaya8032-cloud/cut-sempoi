import { logError } from '../lib/errorLog';
// Global app state: navigation, current project, undo/redo history and autosave.
import { create } from 'zustand';
import type { PhotoProject, Project, VideoProject } from '../lib/types';
import { saveProject, kvSet } from '../lib/db';

export type Route =
  | { name: 'home' }
  | { name: 'video'; id: string }
  | { name: 'photo'; id: string }
  | { name: 'tool'; tool: string }
  | { name: 'templates'; kind: 'video' | 'photo' }
  | { name: 'exports' }
  | { name: 'settings' }
  | { name: 'toolbox' }
  | { name: 'slideshow' };

function parseHash(): Route {
  const h = location.hash.replace(/^#\/?/, '').split('/');
  switch (h[0]) {
    case 'video': return h[1] ? { name: 'video', id: h[1] } : { name: 'home' };
    case 'photo': return h[1] ? { name: 'photo', id: h[1] } : { name: 'home' };
    case 'tool': return { name: 'tool', tool: h[1] ?? '' };
    case 'templates': return { name: 'templates', kind: h[1] === 'photo' ? 'photo' : 'video' };
    case 'exports': return { name: 'exports' };
    case 'settings': return { name: 'settings' };
    case 'toolbox': return { name: 'toolbox' };
    case 'slideshow': return { name: 'slideshow' };
    default: return { name: 'home' };
  }
}
function toHash(r: Route) {
  switch (r.name) {
    case 'video': case 'photo': return `#/${r.name}/${r.id}`;
    case 'tool': return `#/tool/${r.tool}`;
    case 'templates': return `#/templates/${r.kind}`;
    default: return r.name === 'home' ? '#/' : `#/${r.name}`;
  }
}

// ---------------------------------------------------------------- navigation
// Every in-app navigation pushes a history entry tagged with an index (csIdx). The app "Back"
// button goes back through that history, so it returns to wherever the page was opened from
// (Editing Toolbox, Home shortcut, Templates...). When there is no in-app entry behind the
// current one (direct link, fresh tab, after a reload on the first page) it replaces the current
// entry with a logical parent page instead of leaving the site. Scroll position is saved per entry.
const TOOLBOX_TOOLS = new Set([
  'video-compress', 'video-convert', 'video-to-audio', 'video-to-gif', 'image-to-video', 'video-resize', 'video-merge',
  'video-split', 'audio-cut', 'frame-extract', 'video-speed', 'video-blur', 'video-meta', 'photo-compress', 'photo-convert',
  'photo-resize', 'collage', 'bg-remove', 'image-to-png', 'heic-to-jpg', 'jpg-to-png', 'photo-enhance', 'video-enhance', 'upscale-4k',
]);

/** Where Back goes when the page was not opened from inside the app (e.g. a shared/direct link). */
export function parentOf(r: Route): Route | null {
  if (r.name === 'home') return null;
  if (r.name === 'tool') return TOOLBOX_TOOLS.has(r.tool) ? { name: 'toolbox' } : { name: 'home' };
  return { name: 'home' };
}

type HistState = { csIdx: number };
const SCROLL_KEY = 'cs-scroll';
const readScroll = (): Record<string, number> => { try { return JSON.parse(sessionStorage.getItem(SCROLL_KEY) || '{}'); } catch { return {}; } };
const saveScroll = (idx: number) => {
  try { const m = readScroll(); m[idx] = window.scrollY; sessionStorage.setItem(SCROLL_KEY, JSON.stringify(m)); } catch { /* storage full or blocked: scroll restore is optional */ }
};
const restoreScroll = (idx: number) => {
  const y = readScroll()[idx] ?? 0;
  // Pages are lazy-loaded: retry for a short while until the page is tall enough.
  let tries = 0;
  const step = () => {
    window.scrollTo(0, y);
    if (Math.abs(window.scrollY - y) > 2 && tries++ < 30) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
};

if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
let curIdx = typeof (history.state as HistState | null)?.csIdx === 'number' ? (history.state as HistState).csIdx : 0;
history.replaceState({ ...(history.state || {}), csIdx: curIdx }, '');

interface NavState {
  route: Route;
  /** Open a page (adds a history entry). `replace` swaps the current entry instead. */
  go: (r: Route, opts?: { replace?: boolean }) => void;
  /** App Back button: return to the page this one was opened from, or to its logical parent. */
  back: () => void;
}
export const useNav = create<NavState>((set, get) => ({
  route: parseHash(),
  go: (r, opts) => {
    const hash = toHash(r);
    saveScroll(curIdx);
    if (opts?.replace) history.replaceState({ csIdx: curIdx }, '', hash);
    else if (location.hash !== hash) { curIdx += 1; history.pushState({ csIdx: curIdx }, '', hash); }
    set({ route: r });
    window.scrollTo(0, 0);
  },
  back: () => {
    if (curIdx > 0) { history.back(); return; }
    const parent = parentOf(get().route);
    if (parent) get().go(parent, { replace: true });
  },
}));

function onHistoryMove() {
  saveScroll(curIdx);
  const st = history.state as HistState | null;
  if (typeof st?.csIdx === 'number') curIdx = st.csIdx;
  else { curIdx += 1; history.replaceState({ ...(st || {}), csIdx: curIdx }, ''); } // hash typed by hand
  useNav.setState({ route: parseHash() });
  restoreScroll(curIdx);
}
window.addEventListener('popstate', onHistoryMove);

// ---------------------------------------------------------------- project editing with history
const MAX_HISTORY = 300; // "unlimited where memory permits": capped to protect low-memory phones

interface EditState<P extends Project> {
  project: P | null;
  past: P[];
  future: P[];
  dirty: boolean;
  load: (p: P) => void;
  /** Apply a change. Pass `merge` for continuous edits (slider drags) so they make one undo step. */
  update: (fn: (p: P) => P, merge?: string) => void;
  undo: () => void;
  redo: () => void;
  close: () => void;
}

let lastMergeKey = '';
let lastMergeAt = 0;
let saveTimer: number | undefined;

/** Copy a project so no two items share a part (e.g. two halves of a split clip with one colour setting: changing one changed both). Also repairs projects saved like that. */
function separateCopy<P extends Project>(p: P): P {
  const q = structuredClone(p) as P & Record<string, unknown>;
  for (const k of Object.keys(q)) { const v = q[k]; if (Array.isArray(v)) (q as Record<string, unknown>)[k] = v.map((x) => structuredClone(x)); }
  return q;
}

function makeEditStore<P extends Project>() {
  return create<EditState<P>>((set, get) => {
    const scheduleSave = () => {
      window.clearTimeout(saveTimer);
      saveTimer = window.setTimeout(async () => {
        const p = get().project;
        if (!p) return;
        await saveProject({ ...p, updatedAt: Date.now() });
        await kvSet('recovery', { id: p.id, at: Date.now() });
        set({ dirty: false });
      }, 600);
    };
    return {
      project: null, past: [], future: [], dirty: false,
      load: (p) => { lastMergeKey = ''; set({ project: p, past: [], future: [], dirty: false }); },
      update: (fn, merge) => {
        const cur = get().project;
        if (!cur) return;
        const next = fn(separateCopy(cur));
        const now = Date.now();
        const merging = merge && merge === lastMergeKey && now - lastMergeAt < 1500;
        lastMergeKey = merge ?? '';
        lastMergeAt = now;
        set((s) => ({
          project: next,
          past: merging ? s.past : [...s.past.slice(-MAX_HISTORY + 1), cur],
          future: [],
          dirty: true,
        }));
        scheduleSave();
      },
      undo: () => {
        const { past, project } = get();
        if (!past.length || !project) return;
        lastMergeKey = '';
        set({ project: past[past.length - 1], past: past.slice(0, -1), future: [project, ...get().future], dirty: true });
        scheduleSave();
      },
      redo: () => {
        const { future, project } = get();
        if (!future.length || !project) return;
        lastMergeKey = '';
        set({ project: future[0], future: future.slice(1), past: [...get().past, project], dirty: true });
        scheduleSave();
      },
      close: () => {
        const p = get().project;
        window.clearTimeout(saveTimer);
        if (p && get().dirty) void saveProject({ ...p, updatedAt: Date.now() });
        set({ project: null, past: [], future: [] });
      },
    };
  });
}

export const useVideo = makeEditStore<VideoProject>();
export const usePhoto = makeEditStore<PhotoProject>();

// Save immediately if the tab is hidden or closed (protects against lost work on phones).
function flush() {
  for (const s of [useVideo, usePhoto] as const) {
    const st = s.getState() as EditState<Project>;
    if (st.project && st.dirty) void saveProject({ ...st.project, updatedAt: Date.now() });
  }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
window.addEventListener('pagehide', flush);

// ---------------------------------------------------------------- toasts
interface Toast { id: number; msg: string; kind: 'info' | 'error' | 'ok' }
export const useToast = create<{ toasts: Toast[]; push: (msg: string, kind?: Toast['kind']) => void }>((set) => ({
  toasts: [],
  push: (msg, kind = 'info') => {
    const id = Date.now() + Math.random();
    set((s) => ({ toasts: [...s.toasts, { id, msg, kind }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), kind === 'error' ? 6000 : 3000);
  },
}));
export const toast = (msg: string, kind?: Toast['kind']) => {
  if (kind === 'error') logError('message', msg);
  useToast.getState().push(msg, kind);
};
