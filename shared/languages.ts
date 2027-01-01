import { ceb } from './words/ceb.ts';
import type { Key, Words } from './words/en.ts';
import { es } from './words/es.ts';
import { fr } from './words/fr.ts';
import { hi } from './words/hi.ts';
import { tl } from './words/tl.ts';
import { zh } from './words/zh.ts';

export type { Key } from './words/en.ts';

/** To add a language: a file in words/, a line here, and a line in WORDS. */
export const LANGUAGES = {
  en: { own: 'English', full: 'English' },
  tl: { own: 'Tagalog', full: 'Tagalog (Filipino)' },
  ceb: { own: 'Bisaya', full: 'Cebuano (Bisaya)' },
  zh: { own: '中文', full: 'Mandarin Chinese, in simplified characters' },
  hi: { own: 'हिन्दी', full: 'Hindi, in Devanagari script' },
  es: { own: 'Español', full: 'Spanish' },
  fr: { own: 'Français', full: 'French' },
} as const;
export type Lang = keyof typeof LANGUAGES;

const WORDS: Record<Exclude<Lang, 'en'>, Words> = { tl, ceb, zh, hi, es, fr };

export const isLang = (x: unknown): x is Lang => typeof x === 'string' && Object.hasOwn(LANGUAGES, x);
/** A person's language is one of ours, or whatever the family typed. */
export const fullName = (language: string) => (isLang(language) ? LANGUAGES[language].full : language);

export function translate(lang: Lang, key: Key, params: Record<string, string | number> = {}): string {
  const s: string = lang === 'en' ? key : WORDS[lang][key];
  return s.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? ''));
}
/** For messages that arrive as text, such as errors from the server. */
export const translateText = (lang: Lang, text: string): string =>
  (lang !== 'en' && (WORDS[lang] as Record<string, string | undefined>)[text]) || text;
