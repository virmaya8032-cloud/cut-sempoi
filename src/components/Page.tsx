import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useNav } from '../store/app';
import { Btn } from './ui';
import { useT } from '../i18n';

export default function Page({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  const back = useNav((s) => s.back);
  const t = useT();
  return (
    <div className="min-h-full safe-top safe-bottom relative">
      <div className="glow-bg" />
      <header className="sticky top-0 z-10 flex items-center gap-2 px-3 py-3 bg-ink-950/75 backdrop-blur-lg border-b border-white/[0.06]">
        <Btn title={t('Back')} onClick={back}><ArrowLeft size={20} /></Btn>
        <h1 tabIndex={-1} className="flex-1 text-lg title-xl outline-none">{title}</h1>
        {right}
      </header>
      <main className="relative p-4 max-w-5xl mx-auto">{children}</main>
    </div>
  );
}
