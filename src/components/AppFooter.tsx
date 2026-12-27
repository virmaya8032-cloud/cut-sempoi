// Version, build date and copyright. Values are filled in at build time (vite.config.ts).
import { useT } from '../i18n';

export default function AppFooter({ className = '' }: { className?: string }) {
  const t = useT();
  return (
    <footer className={`text-center text-[11px] leading-relaxed text-white/45 ${className}`}>
      <p><span className="text-white/70 font-semibold">Cut Sempoi v{__APP_VERSION__}</span> · {t('Updated {date}', { date: __BUILD_DATE__ })}</p>
      <p>© 2026 Veramuthutimrayan / KerjaSempoi · {t('All rights reserved.')}</p>
    </footer>
  );
}
