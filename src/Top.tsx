import type { ReactNode } from 'react';
import { Logo } from './art.tsx';
import { choices, setLang, t, useLang } from './lang.ts';

export function Top({ className = '', children }: { className?: string; children?: ReactNode }) {
  const now = useLang();
  return (
    <header className={`top ${className}`}>
      <Logo />
      {children}
      <select className="language" aria-label={t('Language')} value={now} onChange={(e) => setLang(choices[e.target.selectedIndex]!.code)}>
        {choices.map((l) => <option key={l.code} value={l.code} lang={l.code}>{l.own}</option>)}
      </select>
    </header>
  );
}
