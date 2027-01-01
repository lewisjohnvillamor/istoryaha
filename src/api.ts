import type { ClipReply, Person, Question, Request, TellView, Village } from '../shared/types.ts';

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const raw = body instanceof Blob;
  let res: Response;
  try {
    res = await fetch('/api' + path, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': raw ? body.type : 'application/json' },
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
  createVillage: (about: string, askerName: string) => call<Village>('POST', '/villages', { about, askerName }),
  village: (id: string) => call<Village>('GET', `/villages/${id}`),
  addPerson: (id: string, p: Omit<Person, 'id'>) => call<Person>('POST', `/villages/${id}/people`, p),
  addQuestion: (id: string, text: string) => call<Question>('POST', `/villages/${id}/questions`, { text }),
  suggest: (id: string, q: string) => call<Pick<Question, 'suggestion'>>('POST', `/villages/${id}/questions/${q}/suggest`),
  ask: (id: string, q: string, personId: string) => call<Request>('POST', `/villages/${id}/questions/${q}/ask`, { personId }),
  clipUrl: (id: string, clip: string) => `/api/villages/${id}/clips/${clip}/audio`,

  tell: (token: string) => call<TellView>('GET', `/tell/${token}`),
  consent: (token: string) => call<void>('POST', `/tell/${token}/consent`),
  sendClip: (token: string, audio: Blob, seconds: number, prompt: string) =>
    call<ClipReply>('POST', `/tell/${token}/clips?${new URLSearchParams({ seconds: String(seconds), prompt })}`, audio),
  deleteClip: (token: string, clip: string) => call<void>('DELETE', `/tell/${token}/clips/${clip}`),
  tellClipUrl: (token: string, clip: string) => `/api/tell/${token}/clips/${clip}/audio`,
};

/** Villages opened on this phone. Only a convenience: the link is what counts. */
export function remembered(): { id: string; about: string }[] {
  try {
    const list = JSON.parse(localStorage.getItem('villages') ?? '[]');
    return Array.isArray(list) ? list.filter((v) => v?.id && v?.about) : [];
  } catch { return []; }
}
export function remember(v: { id: string; about: string }) {
  try {
    const rest = remembered().filter((x) => x.id !== v.id);
    localStorage.setItem('villages', JSON.stringify([{ id: v.id, about: v.about }, ...rest].slice(0, 20)));
  } catch { /* private browsing */ }
}

export function clock(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
