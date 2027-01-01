import type { Lang } from '../shared/languages.ts';
import type { ClipReply, Person, Question, Request, TellView, Village } from '../shared/types.ts';
import { t } from './lang.ts';

async function call<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  const raw = body instanceof Blob;
  let res: Response;
  try {
    res = await fetch('/api' + path, {
      method,
      headers: body === undefined ? headers : { ...headers, 'Content-Type': raw ? body.type : 'application/json' },
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
    });
  } catch {
    throw new Error('No connection. Check your internet and try again.');
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error ?? 'Something went wrong. Please try again.');
  return data as T;
}

export const api = {
  createVillage: (about: string, language: Lang) => call<Village & { ownerKey: string }>('POST', '/villages', { about, language }),
  village: (id: string) => call<Village>('GET', `/villages/${id}`),
  deleteVillage: (id: string, ownerKey: string) => call<void>('DELETE', `/villages/${id}`, undefined, { 'X-Owner-Key': ownerKey }),
  copyUrl: (id: string) => `/api/villages/${id}/copy`,
  catchUp: (id: string) => call<{ more: boolean }>('POST', `/villages/${id}/catch-up`),
  addPerson: (id: string, p: Omit<Person, 'id'>) => call<Person>('POST', `/villages/${id}/people`, p),
  addQuestion: (id: string, text: string, askedBy: string) => call<Question>('POST', `/villages/${id}/questions`, { text, askedBy }),
  removeQuestion: (id: string, q: string) => call<void>('DELETE', `/villages/${id}/questions/${q}`),
  look: (id: string, q: string) => call<void>('POST', `/villages/${id}/questions/${q}/look`),
  ask: (id: string, q: string, personId: string) => call<Request>('POST', `/villages/${id}/questions/${q}/ask`, { personId }),
  reword: (id: string, q: string, personId: string, text: string) => call<void>('PUT', `/villages/${id}/questions/${q}/ask/${personId}`, { text }),
  clipUrl: (id: string, clip: string) => `/api/villages/${id}/clips/${clip}/audio`,

  tell: (token: string) => call<TellView>('GET', `/tell/${token}`),
  consent: (token: string) => call<void>('POST', `/tell/${token}/consent`),
  decline: (token: string) => call<void>('POST', `/tell/${token}/decline`),
  done: (token: string) => call<void>('POST', `/tell/${token}/done`),
  sendClip: (token: string, audio: Blob, seconds: number, shape: string) => call<ClipReply>('POST', `/tell/${token}/clips?seconds=${seconds}&shape=${shape}`, audio),
  deleteClip: (token: string, clip: string) => call<void>('DELETE', `/tell/${token}/clips/${clip}`),
  tellClipUrl: (token: string, clip: string) => `/api/tell/${token}/clips/${clip}/audio`,
};

/** What this phone remembers. The links are what count; losing this loses nothing but the right to delete. */
interface Mine { id: string; about: string; ownerKey?: string }
function read<T>(key: string, fallback: T): T {
  try { return (JSON.parse(localStorage.getItem(key) ?? 'null') as T) ?? fallback; } catch { return fallback; }
}
function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private browsing */ }
}
export function villages(): Mine[] {
  const list = read<Mine[]>('villages', []);
  return Array.isArray(list) ? list.filter((v) => v?.id && v?.about) : [];
}
export function remember(v: Mine) {
  const old = villages().find((x) => x.id === v.id);
  write('villages', [{ id: v.id, about: v.about, ownerKey: v.ownerKey ?? old?.ownerKey }, ...villages().filter((x) => x.id !== v.id)].slice(0, 20));
}
export const forget = (id: string) => write('villages', villages().filter((x) => x.id !== id));
export const myName = () => String(read('name', ''));
export const setMyName = (name: string) => write('name', name.trim());

export function clock(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Opens the phone's share menu, or copies. Returns true when it copied. */
export async function share(text: string): Promise<boolean> {
  if (navigator.share) {
    try { await navigator.share({ text }); return false; } catch (e) { if ((e as Error).name === 'AbortError') return false; }
  }
  try { await navigator.clipboard.writeText(text); return true; } catch { window.prompt(t('Copy this link:'), text); return false; }
}
