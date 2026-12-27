// Template preview pictures for cards. The pictures are made ahead of time by scripts/template-thumbs.cjs
// (with the app's own renderer), so the Home screen has no drawing work to do. If a picture is missing,
// it is drawn on the spot; that code is loaded only when needed.
import { useEffect, useState } from 'react';

const drawn = new Map<string, string>(); // pictures that had to be drawn in this session

export function useTemplateThumb(kind: 'video' | 'photo', id: string) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    let live = true;
    const done = (s: string) => { if (live) setSrc(s); };
    const url = drawn.get(id) ?? `${import.meta.env.BASE_URL}templates/${id}.jpg`;
    const img = new Image();
    img.onload = () => done(url);
    img.onerror = () => {
      import('./TemplatePreview').then((m) => m.templateThumb(kind, id)).then((s) => { drawn.set(id, s); done(s); })
        .catch((e) => console.warn('template preview failed', e));
    };
    img.src = url;
    return () => { live = false; };
  }, [kind, id]);
  return src;
}

/** Preview picture filling its box: the whole frame is shown, the rest is a blurred copy (no black bars). */
export function TemplateThumb({ kind, id, className = '' }: { kind: 'video' | 'photo'; id: string; className?: string }) {
  const src = useTemplateThumb(kind, id);
  return (
    <div className={`absolute inset-0 overflow-hidden ${className}`} data-template-thumb={src ? 'ready' : 'loading'}>
      {src ? (
        <>
          <img src={src} alt="" aria-hidden className="absolute inset-0 w-full h-full object-cover blur-lg scale-110 opacity-60" />
          <img src={src} alt="" className="absolute inset-0 w-full h-full object-contain" />
        </>
      ) : <div className="absolute inset-0 animate-pulse bg-white/5" />}
    </div>
  );
}

