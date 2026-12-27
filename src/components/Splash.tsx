import { useEffect } from 'react';

export default function Splash({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t = setTimeout(onDone, reduced ? 400 : 1600); // never longer than 2 seconds
    return () => clearTimeout(t);
  }, [onDone]);
  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-ink-950 animate-fadein" onClick={onDone}>
      <img src="/icons/logo.png" alt="Cut Sempoi logo" className="w-28 h-28 animate-splash" />
      <h1 className="mt-6 text-3xl font-extrabold italic tracking-tight"><span className="text-white">Cut</span> <span className="text-turq">Sempoi</span></h1>
      <p className="mt-2 text-white/60 text-sm animate-fadein" style={{ animationDelay: '.4s' }}>Easy Edits, Stunning Results!</p>
    </div>
  );
}
