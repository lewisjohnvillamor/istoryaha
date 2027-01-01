import { isLang, translate, type Lang } from '../shared/languages.ts';
import type { Store } from './store.ts';

/** The language of whoever this link was made for. */
export async function languageOf(store: Store, path: string): Promise<Lang> {
  const [, kind, key = ''] = path.split('/');
  if (kind === 'v') return (await store.read(key))?.language ?? 'en';
  const village = kind === 'tell' ? await store.villageOf(key) : null;
  const v = village && (await store.read(village));
  if (!v) return 'en';
  const personId = v.questions.flatMap((q) => q.requests).find((r) => r.token === key)?.personId;
  const language = v.people.find((p) => p.id === personId)?.language;
  return isLang(language) ? language : v.language;
}

/**
 * Adds what chat apps show under a link. Names and questions are left out on
 * purpose: the chat app's servers read this too.
 */
export function page(html: string, path: string, origin: string, lang: Lang = 'en'): string {
  const tell = path.startsWith('/tell/');
  const title = tell ? translate(lang, 'Someone has a question for you') : 'Istoryaha';
  const about = translate(lang, tell ? 'Tap to see it, and answer in your own voice.' : 'Ask about someone you never got to know, and hear the answer from the people who loved them.');
  const safe = /^https?:\/\/[\w.-]+(:\d+)?$/.test(origin);
  const tags = [
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${about}" />`,
    ...(safe ? [`<meta property="og:image" content="${origin}/preview.jpg" />`, '<meta property="og:image:width" content="1200" />', '<meta property="og:image:height" content="630" />'] : []),
    '<meta name="twitter:card" content="summary_large_image" />',
  ];
  return html.replace('</head>', `${tags.join('\n')}\n</head>`);
}
