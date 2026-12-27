import { lazy, Suspense, useState } from 'react';
import Splash from './components/Splash';
import { Toasts } from './components/ui';
import { useNav } from './store/app';
import { useSaving } from './lib/media';
import { useT } from './i18n';
import Home from './pages/Home';

const VideoEditor = lazy(() => import('./editor/VideoEditor'));
const PhotoEditor = lazy(() => import('./photo/PhotoEditor'));
const Exports = lazy(() => import('./pages/Exports'));
const Settings = lazy(() => import('./pages/Settings'));
const Toolbox = lazy(() => import('./tools/Toolbox'));
const Tool = lazy(() => import('./tools/Tool'));
const Templates = lazy(() => import('./pages/Templates'));
const Slideshow = lazy(() => import('./pages/Slideshow'));

export default function App() {
  const [splash, setSplash] = useState(() => !sessionStorage.getItem('cs-splash'));
  const route = useNav((s) => s.route);
  const done = () => { sessionStorage.setItem('cs-splash', '1'); setSplash(false); };
  return (
    <div className="h-full">
      {splash && <Splash onDone={done} />}
      <Suspense fallback={<div className="h-full flex items-center justify-center text-white/50">Loading…</div>}>
        {route.name === 'home' && <Home />}
        {route.name === 'video' && <VideoEditor key={route.id} id={route.id} />}
        {route.name === 'photo' && <PhotoEditor key={route.id} id={route.id} />}
        {route.name === 'exports' && <Exports />}
        {route.name === 'settings' && <Settings />}
        {route.name === 'toolbox' && <Toolbox />}
        {route.name === 'tool' && <Tool key={route.tool} tool={route.tool} />}
        {route.name === 'templates' && <Templates key={route.kind} kind={route.kind} />}
        {route.name === 'slideshow' && <Slideshow />}
      </Suspense>
      <SavingBanner />
      <Toasts />
    </div>
  );
}

/** Shows while imported videos are still being copied to this device, and if a copy failed. */
function SavingBanner() {
  const { pending, failed } = useSaving();
  const t = useT();
  if (!pending && !failed.length) return null;
  return (
    <div role="status" className="fixed top-[calc(env(safe-area-inset-top)+8px)] left-1/2 -translate-x-1/2 z-[55] max-w-[92%] rounded-full bg-ink-800/95 border border-turq/40 px-4 py-2 text-xs shadow-lg flex items-center gap-2">
      {pending > 0 ? (
        <><span className="w-3 h-3 rounded-full border-2 border-turq border-t-transparent animate-spin" aria-hidden />{t('Saving media to this device… keep the app open')}</>
      ) : (
        <><span className="text-red-300">{t('Could not keep a copy on this device:')} {failed.join('; ')}</span>
          <button className="underline" onClick={() => useSaving.setState({ failed: [] })}>{t('Close')}</button></>
      )}
    </div>
  );
}
