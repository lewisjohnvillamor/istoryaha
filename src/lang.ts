import { useSyncExternalStore } from 'react';
import { isLang, LANGUAGES, translate, translateText, type Key, type Lang } from '../shared/languages.ts';

const listeners = new Set<() => void>();
const ofPhone = () => {
  for (const l of navigator.languages) {
    const code = l.toLowerCase().split('-')[0]!;
    if (code === 'fil') return 'tl';
    if (isLang(code)) return code;
  }
  return 'en';
};
const chosen = () => { try { return localStorage.getItem('language'); } catch { return null; } };
const first = chosen();
let now: Lang = isLang(first) ? first : ofPhone();
document.documentElement.lang = now;

export const lang = () => now;
/** `keep` remembers it on this phone. Somebody else's link must not change that. */
export function setLang(next: Lang, keep = true) {
  now = next;
  document.documentElement.lang = next;
  if (keep) try { localStorage.setItem('language', next); } catch { /* private browsing */ }
  listeners.forEach((f) => f());
}
export const useLang = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, lang);

export const t = (key: Key, params?: Record<string, string | number>) => translate(now, key, params);
export const said = (message: string) => translateText(now, message);
export const choices = Object.entries(LANGUAGES).map(([code, l]) => ({ code: code as Lang, own: l.own }));
