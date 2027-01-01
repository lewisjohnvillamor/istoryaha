import { mkdtemp, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp, LIMITS } from '../server/app.ts';
import type { Brain } from '../server/gemini.ts';
import { FileStore } from '../server/store.ts';
import { stateOf, type Person, type Question, type Village } from '../shared/types.ts';
import { FakeBrain } from './fakes.ts';

let root: string, brain: FakeBrain, app: ReturnType<typeof createApp>;
const voice = new Uint8Array(4000).fill(7);

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'istoryaha-'));
  brain = new FakeBrain();
  app = createApp({ store: new FileStore(root), brain, log: () => {} });
});
const call = async (method: string, path: string, body?: unknown, to = app) => {
  const res = await to.request(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await res.text();
  return { status: res.status, body: t ? JSON.parse(t) : null };
};
const record = (token: string, data: Uint8Array = voice, type = 'audio/mp4;codecs=mp4a.40.2', to = app) =>
  to.request(`/api/tell/${token}/clips?seconds=12`, { method: 'POST', body: data as BodyInit, headers: { 'content-type': type } });

async function setUp(to = app) {
  const v: Village = (await call('POST', '/api/villages', { about: 'Rosa', askerName: 'Ana' }, to)).body;
  const p: Person = (await call('POST', `/api/villages/${v.id}/people`, { name: 'Tomas', relation: 'her eldest son', language: 'Cebuano' }, to)).body;
  const q: Question = (await call('POST', `/api/villages/${v.id}/questions`, { text: 'What made her laugh?' }, to)).body;
  const { token } = (await call('POST', `/api/villages/${v.id}/questions/${q.id}/ask`, { personId: p.id }, to)).body;
  return { v, p, q, token: token as string };
}
const load = async (id: string, to = app): Promise<Village> => (await call('GET', `/api/villages/${id}`, undefined, to)).body;

describe('from a question to a lit window', () => {
  it('goes dark, asked, lit', async () => {
    const { v, p, q, token } = await setUp();
    expect(stateOf(q)).toBe('dark');
    const s = await call('POST', `/api/villages/${v.id}/questions/${q.id}/suggest`);
    expect(s.body.suggestion.personId).toBe(p.id);
    expect(stateOf((await load(v.id)).questions[0]!)).toBe('asked');

    const view = (await call('GET', `/api/tell/${token}`)).body;
    expect(view).toMatchObject({ askerName: 'Ana', about: 'Rosa', opener: 'Tell me: What made her laugh?', consented: false });
    await call('POST', `/api/tell/${token}/consent`);
    const res = await record(token);
    expect(res.status).toBe(201);
    expect((await res.json()).next).toBe('What did she sing?');

    const lit = (await load(v.id)).questions[0]!;
    expect(stateOf(lit)).toBe('lit');
    expect(lit.clips[0]!.notes!.title).toBe('Singing in the kitchen');
    const audio = await app.request(`/api/villages/${v.id}/clips/${lit.clips[0]!.id}/audio`);
    expect(new Uint8Array(await audio.arrayBuffer())).toEqual(voice);
    expect(audio.headers.get('content-type')).toBe('audio/mp4');
  });

  it('passes earlier answers on and stops at the limit', async () => {
    const { token } = await setUp();
    await call('POST', `/api/tell/${token}/consent`);
    let next: string | null = '';
    for (let i = 0; i < LIMITS.clipsPerQuestion; i++) next = (await (await record(token)).json()).next;
    expect(next).toBeNull();
    expect(brain.heard[1]!.earlier).toEqual(['She sang while she cooked.']);
    expect((await record(token)).status).toBe(400);
  });
});

describe('the teller stays in control', () => {
  it('cannot be recorded before agreeing', async () => {
    const { v, token } = await setUp();
    expect((await record(token)).status).toBe(403);
    expect((await load(v.id)).questions[0]!.clips).toEqual([]);
  });

  it('can delete a recording, sound and all', async () => {
    const { v, token } = await setUp();
    await call('POST', `/api/tell/${token}/consent`);
    const { clip } = await (await record(token)).json();
    expect((await call('DELETE', `/api/tell/${token}/clips/${clip.id}`)).status).toBe(204);
    expect(stateOf((await load(v.id)).questions[0]!)).toBe('asked');
    expect(await readdir(join(root, v.id))).toEqual(['village.json']);
  });

  it('sees only their own question, and never the village link', async () => {
    const { v, token } = await setUp();
    await call('POST', `/api/villages/${v.id}/questions`, { text: 'A private question' });
    const raw = JSON.stringify((await call('GET', `/api/tell/${token}`)).body);
    expect(raw).not.toContain(v.id);
    expect(raw).not.toContain('A private question');
  });
});

describe('when Gemini is not there', () => {
  const broken: Brain = { chooseWho: async () => { throw new Error('quota'); }, open: async () => { throw new Error('quota'); }, listen: async () => { throw new Error('quota'); } };
  it.each([['off', null], ['failing', broken]])('keeps the voice (%s)', async (_n, b) => {
    const to = createApp({ store: new FileStore(root), brain: b, log: () => {} });
    const { v, q, token } = await setUp(to);
    expect((await call('GET', `/api/tell/${token}`, undefined, to)).body.opener).toBe('What made her laugh?');
    expect((await call('POST', `/api/villages/${v.id}/questions/${q.id}/suggest`, undefined, to)).body.suggestion).toBeNull();
    await call('POST', `/api/tell/${token}/consent`, undefined, to);
    const reply = await (await record(token, voice, 'audio/webm', to)).json();
    expect(reply).toMatchObject({ next: null, clip: { notes: null } });
    expect(stateOf((await load(v.id, to)).questions[0]!)).toBe('lit');
  });

  it('ignores a suggestion for somebody who does not exist', async () => {
    const odd: Brain = { ...broken, chooseWho: async () => ({ personId: 'nobody', reason: 'x' }) };
    const to = createApp({ store: new FileStore(root), brain: odd, log: () => {} });
    const { v, q } = await setUp(to);
    expect((await call('POST', `/api/villages/${v.id}/questions/${q.id}/suggest`, undefined, to)).body.suggestion).toBeNull();
  });
});

describe('the edges', () => {
  it('turns away bad input', async () => {
    const { v, token } = await setUp();
    expect((await call('POST', '/api/villages', { about: ' ', askerName: 'Ana' })).status).toBe(400);
    expect((await call('POST', `/api/villages/${v.id}/questions`, { text: 'x'.repeat(301) })).status).toBe(400);
    await call('POST', `/api/tell/${token}/consent`);
    expect((await record(token, voice, 'text/html')).status).toBe(400);
    expect((await record(token, new Uint8Array(10))).status).toBe(400);
    expect((await record(token, new Uint8Array(LIMITS.audioBytes + 1))).status).toBe(413);
    for (const path of ['/api/villages/nope', '/api/villages/..%2F..%2Fetc', '/api/tell/nope-nope-nope', '/api/other']) {
      expect((await call('GET', path)).status, path).toBe(404);
    }
  });

  it('serves parts of a recording, as iPhones ask for', async () => {
    const { v, token } = await setUp();
    await call('POST', `/api/tell/${token}/consent`);
    const { clip } = await (await record(token)).json();
    const url = `/api/villages/${v.id}/clips/${clip.id}/audio`;
    const first = await app.request(url, { headers: { range: 'bytes=0-1' } });
    expect(first.status).toBe(206);
    expect(first.headers.get('content-range')).toBe('bytes 0-1/4000');
    expect((await app.request(url, { headers: { range: 'bytes=9000-' } })).status).toBe(416);
  });

  it('does not lose answers that arrive together', async () => {
    const { v, token } = await setUp();
    await call('POST', `/api/tell/${token}/consent`);
    await Promise.all([record(token), record(token), record(token)]);
    const clips = (await load(v.id)).questions[0]!.clips;
    expect(clips).toHaveLength(3);
    expect(clips.every((c) => c.notes)).toBe(true);
  });

  it('deletes a whole village', async () => {
    const { v, token } = await setUp();
    expect((await call('DELETE', `/api/villages/${v.id}`)).status).toBe(204);
    expect((await call('GET', `/api/tell/${token}`)).status).toBe(404);
    expect(await readdir(root)).toEqual([]);
  });
});
