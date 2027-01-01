import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp, LIMITS, type Options } from '../server/app.ts';
import { Gemini, isQuote, type Brain } from '../server/gemini.ts';
import { translate, translateText, type Key } from '../shared/languages.ts';
import { EN } from '../shared/words/en.ts';
import { Limiter, waitAsked } from '../server/guard.ts';
import { FileStore } from '../server/store.ts';
import { stateOf, type Person, type Question, type Village } from '../shared/types.ts';
import { languageOf, page } from '../server/page.ts';
import { FakeBrain } from './fakes.ts';

type App = ReturnType<typeof createApp>;
let root: string, brain: FakeBrain, app: App;
const voice = new Uint8Array(4000).fill(7);
const make = (o: Partial<Options> = {}) => createApp({ store: new FileStore(root), brain, log: () => {}, address: () => String(Math.random()), ...o });

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'istoryaha-'));
  brain = new FakeBrain();
  app = make();
});
const call = async (method: string, path: string, body?: unknown, to = app, headers: Record<string, string> = {}) => {
  const res = await to.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await res.text();
  return { status: res.status, body: t ? JSON.parse(t) : null };
};
const record = (token: string, data: Uint8Array = voice, type = 'audio/mp4;codecs=mp4a.40.2', to = app) =>
  to.request(`/api/tell/${token}/clips?seconds=12&shape=${'0z'.repeat(24)}`, { method: 'POST', body: data as BodyInit, headers: { 'content-type': type } });
const load = async (id: string, to = app): Promise<Village> => (await call('GET', `/api/villages/${id}`, undefined, to)).body;

async function setUp(to = app) {
  const v = (await call('POST', '/api/villages', { about: 'Rosa' }, to)).body as Village & { ownerKey: string };
  const at = `/api/villages/${v.id}`;
  const person = async (name: string): Promise<Person> => (await call('POST', `${at}/people`, { name, relation: 'her child', language: 'Cebuano' }, to)).body;
  const question = async (text: string): Promise<Question> => (await call('POST', `${at}/questions`, { text, askedBy: 'Ana' }, to)).body;
  const ask = async (q: Question, p: Person): Promise<string> => (await call('POST', `${at}/questions/${q.id}/ask`, { personId: p.id }, to)).body.token;
  const answer = async (q: Question, p: Person) => {
    const token = await ask(q, p);
    await call('POST', `/api/tell/${token}/consent`, undefined, to);
    return { token, ...(await (await record(token, voice, undefined, to)).json()) };
  };
  const catchUp = async () => { while ((await call('POST', `${at}/catch-up`, undefined, to)).body.more); };
  const tomas = await person('Tomas'), lena = await person('Lena'), laugh = await question('What made her laugh?');
  return { v, at, person, question, ask, answer, catchUp, tomas, lena, laugh };
}

describe('from a question to a lit window', () => {
  it('goes dark, asked, lit', async () => {
    const s = await setUp();
    await call('POST', `${s.at}/questions/${s.laugh.id}/look`);
    let q = (await load(s.v.id)).questions[0]!;
    expect(stateOf(q)).toBe('dark');
    expect(q.suggestion).toEqual({ personId: s.tomas.id, reason: 'Tomas may have been there.' });
    const token = await s.ask(s.laugh, s.tomas);
    expect(stateOf((await load(s.v.id)).questions[0]!)).toBe('asked');
    expect((await call('GET', `/api/tell/${token}`)).body).toMatchObject({ askedBy: 'Ana', about: 'Rosa', personName: 'Tomas', prompt: 'What made her laugh?', consented: false });
    await call('POST', `/api/tell/${token}/consent`);
    expect(await (await record(token)).json()).toMatchObject({ next: 'What did she sing?', quiet: false });
    q = (await load(s.v.id)).questions[0]!;
    expect(stateOf(q)).toBe('lit');
    const audio = await app.request(`${s.at}/clips/${q.clips[0]!.id}/audio`);
    expect(new Uint8Array(await audio.arrayBuffer())).toEqual(voice);
  });

  it('lets several people answer, and their links never cancel each other', async () => {
    const s = await setUp();
    const first = await s.ask(s.laugh, s.tomas);
    await s.answer(s.laugh, s.lena);
    expect((await call('GET', `/api/tell/${first}`)).status).toBe(200);
    expect(await s.ask(s.laugh, s.tomas)).toBe(first);
    await s.answer(s.laugh, s.tomas);
    expect((await load(s.v.id)).questions[0]!.clips.map((c) => c.personId)).toEqual([s.lena.id, s.tomas.id]);
  });

  it('remembers where a conversation stopped', async () => {
    const s = await setUp();
    const { token } = await s.answer(s.laugh, s.tomas);
    expect((await call('GET', `/api/tell/${token}`)).body.prompt).toBe('What did she sing?');
    await record(token);
    expect((await load(s.v.id)).questions[0]!.clips[1]!.prompt).toBe('What did she sing?');
    expect(brain.heard[1]!.earlier).toEqual([brain.says[0]]);
    await call('POST', `/api/tell/${token}/done`);
    expect((await call('GET', `/api/tell/${token}`)).body.prompt).toBeNull();
  });

  it('stops asking at the limit', async () => {
    const s = await setUp();
    let { token, next } = await s.answer(s.laugh, s.tomas);
    for (let i = 1; i < LIMITS.clipsPerRequest; i++) next = (await (await record(token)).json()).next;
    expect(next).toBeNull();
    expect((await record(token)).status).toBe(400);
  });
});

describe('what was already told', () => {
  it('finds an answer in another question', async () => {
    const s = await setUp();
    const { clip } = await s.answer(s.laugh, s.tomas);
    const q = await s.question('Did she sing?');
    await call('POST', `${s.at}/questions/${q.id}/look`);
    const found = (await load(s.v.id)).questions[1]!;
    expect(found.found).toEqual([{ clipId: clip.id, quote: 'she sang while she rowed' }]);
    expect(stateOf(found)).toBe('lit');
  });

  it('links two people who remember the same thing, and keeps only real quotes', async () => {
    const s = await setUp();
    const a = await s.answer(s.laugh, s.tomas), b = await s.answer(s.laugh, s.lena);
    await s.catchUp();
    const v = await load(s.v.id);
    expect(v.links).toHaveLength(1);
    expect([v.links[0]!.a, v.links[0]!.b].sort()).toEqual([a.clip.id, b.clip.id].sort());
    expect(v.wonders.map((w) => w.question)).toEqual(['Where did she row to?']); // once, and not the made-up one
    await s.question('Where did she row to?');
    expect((await load(s.v.id)).wonders).toEqual([]);
  });

  it('checks quotes', () => {
    const said = 'Every Sunday, she took us out in the small blue boat.';
    expect(isQuote('every sunday she took us', said)).toBe(true);
    expect(isQuote('she took us out to sea', said)).toBe(false);
    expect(isQuote('boat', said)).toBe(false);
    expect(isQuote('very Sunday she took', said)).toBe(false);
    expect(isQuote('anything at all', undefined)).toBe(false);
  });
});

describe('the person answering stays in control', () => {
  it('cannot be recorded before agreeing', async () => {
    const s = await setUp();
    expect((await record(await s.ask(s.laugh, s.tomas))).status).toBe(403);
    expect((await load(s.v.id)).questions[0]!.clips).toEqual([]);
  });

  it('can say they do not know, and change their mind', async () => {
    const s = await setUp();
    const token = await s.ask(s.laugh, s.tomas);
    await call('POST', `/api/tell/${token}/decline`);
    await call('POST', `${s.at}/questions/${s.laugh.id}/look`);
    let q = (await load(s.v.id)).questions[0]!;
    expect(stateOf(q)).toBe('dark');
    expect(q.suggestion!.personId).toBe(s.lena.id);
    await call('POST', `/api/tell/${token}/consent`);
    expect((await record(token)).status).toBe(201);
    q = (await load(s.v.id)).questions[0]!;
    expect(stateOf(q)).toBe('lit');
    expect((await call('POST', `/api/tell/${token}/decline`)).status).toBe(400);
  });

  it('can delete a recording, and everything that quoted it', async () => {
    const s = await setUp();
    const { token, clip } = await s.answer(s.laugh, s.tomas);
    await s.answer(s.laugh, s.lena);
    await s.catchUp();
    const q = await s.question('Did she sing?');
    await call('POST', `${s.at}/questions/${q.id}/look`);
    expect((await call('DELETE', `/api/tell/${token}/clips/${clip.id}`)).status).toBe(204);
    expect(JSON.stringify(await load(s.v.id))).not.toContain(clip.id);
    expect(await readdir(join(root, 'villages', s.v.id))).toHaveLength(2);
    expect((await call('GET', `/api/tell/${token}`)).body.prompt).toBe('What made her laugh?');
  });

  it('sees only their own part', async () => {
    const s = await setUp();
    const { clip } = await s.answer(s.laugh, s.lena);
    const token = await s.ask(s.laugh, s.tomas);
    const raw = JSON.stringify((await call('GET', `/api/tell/${token}`)).body);
    expect(raw).not.toContain(s.v.id);
    expect(raw).not.toContain(clip.id);
    expect((await call('GET', `/api/tell/${token}/clips/${clip.id}/audio`)).status).toBe(404);
    expect((await call('DELETE', `/api/tell/${token}/clips/${clip.id}`)).status).toBe(404);
  });

  it('is the only one who holds the link that can delete', async () => {
    const s = await setUp();
    const { token } = await s.answer(s.laugh, s.tomas);
    expect(JSON.stringify(await load(s.v.id))).not.toContain(token);
    const again = await call('POST', `${s.at}/questions/${s.laugh.id}/ask`, { personId: s.tomas.id });
    expect(again.status).toBe(400);
    expect(JSON.stringify(again.body)).not.toContain(token);
  });

  it('is told when no words were heard, and nothing is thrown away', async () => {
    brain.says = [''];
    const s = await setUp();
    const r = await s.answer(s.laugh, s.tomas);
    expect(r).toMatchObject({ quiet: true, next: null });
    expect((await load(s.v.id)).questions[0]!.clips).toHaveLength(1);
    expect((await call('GET', `/api/tell/${r.token}`)).body.prompt).toBe('What made her laugh?');
  });
});

describe('the family', () => {
  it('only the one who started it can delete everything', async () => {
    const s = await setUp();
    const { token } = await s.answer(s.laugh, s.tomas);
    expect(JSON.stringify(await load(s.v.id))).not.toContain(s.v.ownerKey);
    expect((await call('DELETE', s.at)).status).toBe(403);
    expect((await call('DELETE', s.at, undefined, app, { 'x-owner-key': 'x'.repeat(22) })).status).toBe(403);
    expect((await call('DELETE', s.at, undefined, app, { 'x-owner-key': s.v.ownerKey })).status).toBe(204);
    expect((await call('GET', `/api/tell/${token}`)).status).toBe(404);
    expect(await readdir(join(root, 'villages'))).toEqual([]);
    expect(await readdir(join(root, 'tokens'))).toEqual([]);
  });

  it('can take a copy away', async () => {
    const s = await setUp();
    await s.answer(s.laugh, s.tomas);
    const files = unzipSync(new Uint8Array(await (await app.request(`${s.at}/copy`)).arrayBuffer()));
    expect(files['01 Tomas - The blue boat.m4a']).toEqual(voice);
    expect(strFromU8(files['stories.txt']!)).toContain(brain.says[0]);
  });

  it('can fix the words of a question until the person begins', async () => {
    const s = await setUp();
    const token = await s.ask(s.laugh, s.tomas);
    const at = `${s.at}/questions/${s.laugh.id}/ask/${s.tomas.id}`;
    expect((await call('PUT', at, { text: 'What did Rosa find funny?' })).status).toBe(204);
    expect((await call('GET', `/api/tell/${token}`)).body.prompt).toBe('What did Rosa find funny?');
    await call('POST', `/api/tell/${token}/consent`);
    expect((await call('PUT', at, { text: 'Something else' })).status).toBe(400);
    expect((await call('PUT', `${s.at}/questions/${s.laugh.id}/ask/${s.lena.id}`, { text: 'x' })).status).toBe(404);
  });

  it('can take back a question nobody has yet', async () => {
    const s = await setUp();
    await s.ask(s.laugh, s.tomas);
    const q = await s.question('Oops');
    expect((await call('DELETE', `${s.at}/questions/${q.id}`)).status).toBe(204);
    expect((await call('DELETE', `${s.at}/questions/${s.laugh.id}`)).status).toBe(400);
  });
});

describe('when Gemini is not there', () => {
  const no = async () => { throw new Error('quota'); };
  const broken: Brain = { route: no, open: no, listen: no, weave: no };
  it.each([['off', null], ['failing', broken]])('keeps the voice (%s)', async (_n, b) => {
    const to = make({ brain: b });
    const s = await setUp(to);
    await call('POST', `${s.at}/questions/${s.laugh.id}/look`, undefined, to);
    expect((await load(s.v.id, to)).questions[0]).toMatchObject({ looked: true, suggestion: null, found: [] });
    expect(await s.answer(s.laugh, s.tomas)).toMatchObject({ next: null, quiet: false });
    expect(stateOf((await load(s.v.id, to)).questions[0]!)).toBe('lit');
  });

  it('writes it down later, and gives up in the end', async () => {
    const down = make({ brain: broken });
    const s = await setUp(down);
    await s.answer(s.laugh, s.tomas);
    await call('POST', `${s.at}/catch-up`, undefined, down);
    expect((await load(s.v.id)).questions[0]!.clips[0]).toMatchObject({ notes: null, failures: 1 });
    await call('POST', `${s.at}/catch-up`); // Gemini is back
    expect((await load(s.v.id)).questions[0]!.clips[0]).toMatchObject({ woven: true, notes: { title: 'The blue boat' } });
    await s.answer(s.laugh, s.lena);
    for (let i = 0; i < 5; i++) await call('POST', `${s.at}/catch-up`, undefined, down);
    expect((await load(s.v.id)).questions[0]!.clips[1]!.failures).toBe(LIMITS.failures);
  });

  it('drops people and quotes it made up', async () => {
    const odd = new FakeBrain();
    odd.route = async () => ({ found: [{ clipId: 'nothing', quote: 'she sang while she rowed' }], personId: 'nobody', reason: 'x' });
    const to = make({ brain: odd });
    const s = await setUp(to);
    await call('POST', `${s.at}/questions/${s.laugh.id}/look`, undefined, to);
    expect((await load(s.v.id, to)).questions[0]).toMatchObject({ found: [], suggestion: null });
  });

  it('stops asking when there is no quota, and does not blame the recording', async () => {
    let asked = 0;
    const out = async () => { asked++; throw Object.assign(new Error('429 Rate limit exceeded. Please retry in 51s'), { status: 429 }); };
    const to = make({ brain: { route: out, open: out, listen: out, weave: out } });
    const s = await setUp(to);
    await s.answer(s.laugh, s.tomas);
    for (let i = 0; i < 5; i++) await call('POST', `${s.at}/catch-up`, undefined, to);
    expect(asked).toBe(1);
    expect((await load(s.v.id)).questions[0]!.clips[0]!.failures).toBe(0);
    await call('POST', `${s.at}/catch-up`); // quota is back
    expect((await load(s.v.id)).questions[0]!.clips[0]!.woven).toBe(true);
    expect(waitAsked({ status: 429, message: 'retry in 19h24m57s' })).toBe(600_000);
    expect(waitAsked({ status: 429, message: 'retry in 51s' })).toBe(51_000);
    expect(waitAsked(new Error('503 busy'))).toBeNull();
  });

  it('asks Gemini once, without quiet retries', async () => {
    let hits = 0;
    const server = createServer((_q, r) => { hits++; r.writeHead(429, { 'content-type': 'application/json' }); r.end('{"error":{"code":429,"message":"Rate limit exceeded. Please retry in 51s"}}'); }).listen(0);
    const { port } = server.address() as AddressInfo;
    const e = await new Gemini('k', ['m'], `http://127.0.0.1:${port}`).open({ about: 'Rosa' } as Village, 'q', { name: 'a', relation: 'b', language: 'c' } as Person).catch((e: unknown) => e);
    server.close();
    expect(waitAsked(e)).toBe(51_000);
    expect(hits).toBe(1);
  });

  it('moves on to the next model when one is out of quota', async () => {
    const used: string[] = [];
    const code: Record<string, number> = { small: 429, busy: 503, spare: 400 };
    const server = createServer((q, r) => {
      let body = '';
      q.on('data', (d) => { body += d; }).on('end', () => {
        const { model } = JSON.parse(body) as { model: string };
        used.push(model);
        r.writeHead(code[model]!, { 'content-type': 'application/json' });
        r.end('{"error":{"message":"Please retry in 51s"}}');
      });
    }).listen(0);
    const g = new Gemini('k', ['small', 'busy', 'spare'], `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    const open = () => g.open({ about: 'Rosa' } as Village, 'q', { name: 'a', relation: 'b', language: 'c' } as Person).catch(() => {});
    await open();
    await open();
    server.close();
    expect(used).toEqual(['small', 'busy', 'spare', 'spare']);
  });

  it('does not send a question that lost the name of the person it is about', async () => {
    const replies = ['What do you do on Sundays?', 'What did Rosa do on Sundays?', 'And you?', 'And you?'];
    const server = createServer((_q, r) => {
      r.writeHead(200, { 'content-type': 'application/json' });
      r.end(JSON.stringify({ id: 'x', status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify({ question: replies.shift() }) }] }] }));
    }).listen(0);
    const g = new Gemini('k', ['m'], `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    const open = () => g.open({ about: 'Rosa' } as Village, 'What did she do?', { name: 'Ben', relation: 'son', language: 'en' } as Person);
    expect(await open()).toBe('What did Rosa do on Sundays?');
    await expect(open()).rejects.toThrow('lost the name'); // the app then uses the family's own words
    server.close();
  });

  it('has a daily ceiling', async () => {
    const to = make({ dailyCalls: 1 });
    const s = await setUp(to);
    await s.answer(s.laugh, s.tomas); // wording uses the one call
    expect(brain.heard).toHaveLength(0);
  });
});

describe('seven languages', () => {
  const marks = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
  it.each(['tl', 'ceb', 'zh', 'hi', 'es', 'fr'] as const)('%s has every sentence, with the names in it', (lang) => {
    for (const key of EN) {
      const all = Object.fromEntries(marks(key).map((m) => [m.slice(1, -1), m]));
      const said = translate(lang, key, all);
      expect(said.trim(), key).not.toBe('');
      expect(marks(said), key).toEqual(marks(key));
    }
  });

  it('knows every message the server and the connection can send', async () => {
    const code = (await readFile('server/app.ts', 'utf8')) + (await readFile('src/api.ts', 'utf8'));
    const sent = [...code.matchAll(/(?:new Bad\(|new Error\(|error: |: )'([A-Z][^']+\.)'/g)].map((m) => m[1]!).filter((m) => m !== 'Not found.');
    expect(sent.length).toBeGreaterThan(15);
    for (const m of sent) { expect(EN).toContain(m as Key); expect(translateText('tl', m)).not.toBe(m); }
  });

  it('leaves no English behind on the screens', async () => {
    for (const f of ['screens/Start', 'screens/Village', 'screens/Detail', 'screens/Tell', 'Sheet', 'Player', 'ShareButton', 'Top']) {
      const code = await readFile(`src/${f}.tsx`, 'utf8');
      expect([...code.matchAll(/[>}]\s*([A-Z][a-z’]+(?: [a-z’]+)*[.?!…]?)\s*[<{]/g)].map((m) => m[1]).filter((w) => w !== 'Promise'), f).toEqual([]);
      for (const key of EN) if (!key.includes('{')) expect(code.replaceAll(`t('${key}')`, '').includes(`'${key}'`), `${f}: ${key}`).toBe(false);
    }
  });

  it('keeps the family language and each person’s own', async () => {
    const v = (await call('POST', '/api/villages', { about: 'Rosa', language: 'tl' })).body;
    expect(v.language).toBe('tl');
    expect((await call('POST', '/api/villages', { about: 'Rosa', language: 'xx' })).body.language).toBe('en');
    const q = (await call('POST', `/api/villages/${v.id}/questions`, { text: 'Ano?', askedBy: 'Ana' })).body;
    const see = async (language: string) => {
      const p = (await call('POST', `/api/villages/${v.id}/people`, { name: 'Ben', relation: 'anak', language })).body;
      const { token } = (await call('POST', `/api/villages/${v.id}/questions/${q.id}/ask`, { personId: p.id })).body;
      return [(await call('GET', `/api/tell/${token}`)).body.language, await languageOf(new FileStore(root), `/tell/${token}`)];
    };
    expect(await see('ceb')).toEqual(['ceb', 'ceb']);
    expect(await see('Waray')).toEqual([null, 'tl']);
    expect(page('<head></head>', '/tell/x', 'https://a.example', 'ceb')).toContain('Naay nangutana nimo');
  });

  it('checks quotes in scripts without spaces or with marks', () => {
    expect(isQuote('坐着小蓝船出海', '她每个星期天都坐着小蓝船出海，一路唱歌。')).toBe(true);
    expect(isQuote('坐着大红船出海', '她每个星期天都坐着小蓝船出海，一路唱歌。')).toBe(false);
    expect(isQuote('वह नाव में गाती थीं', 'हर रविवार वह नाव में गाती थीं।')).toBe(true);
  });
});

describe('the edges', () => {
  it('shows a picture under links in chats, without giving anything away', () => {
    const html = '<head></head>';
    expect(page(html, '/tell/secret-token', 'https://a.example')).toContain('content="https://a.example/preview.jpg"');
    expect(page(html, '/tell/secret-token', 'https://a.example')).not.toContain('secret-token');
    expect(page(html, '/', 'https://x"><script>')).not.toContain('<script>');
  });

  it('keeps the shape of a voice, and nothing else in its place', async () => {
    const s = await setUp();
    const { token, clip } = await s.answer(s.laugh, s.tomas);
    expect(clip.shape).toBe('0z'.repeat(24));
    const odd = await app.request(`/api/tell/${token}/clips?shape=<b>`, { method: 'POST', body: voice, headers: { 'content-type': 'audio/mp4' } });
    expect((await odd.json()).clip.shape).toBe('');
  });

  it('turns away bad input', async () => {
    const s = await setUp();
    const token = await s.ask(s.laugh, s.tomas);
    await call('POST', `/api/tell/${token}/consent`);
    expect((await call('POST', '/api/villages', { about: ' ' })).status).toBe(400);
    expect((await call('POST', `${s.at}/questions`, { text: 'x'.repeat(301), askedBy: 'Ana' })).status).toBe(400);
    expect((await record(token, voice, 'text/html')).status).toBe(400);
    expect((await record(token, new Uint8Array(10))).status).toBe(400);
    expect((await record(token, new Uint8Array(LIMITS.audioBytes + 1))).status).toBe(413);
    for (const path of ['/api/villages/nope', '/api/villages/..%2F..%2Fetc', '/api/tell/nope-nope-nope', '/api/tell/..%2Fvillages', '/api/other']) {
      expect((await call('GET', path)).status, path).toBe(404);
    }
  });

  it('serves parts of a recording, as iPhones ask for', async () => {
    const s = await setUp();
    const { clip } = await s.answer(s.laugh, s.tomas);
    const url = `${s.at}/clips/${clip.id}/audio`;
    const first = await app.request(url, { headers: { range: 'bytes=0-1' } });
    expect([first.status, first.headers.get('content-range')]).toEqual([206, 'bytes 0-1/4000']);
    expect((await app.request(url, { headers: { range: 'bytes=9000-' } })).status).toBe(416);
  });

  it('does not lose answers that arrive together', async () => {
    const s = await setUp();
    const [a, b] = await Promise.all([s.answer(s.laugh, s.tomas), s.answer(s.laugh, s.lena)]);
    await Promise.all([record(a.token), record(b.token)]);
    const clips = (await load(s.v.id)).questions[0]!.clips;
    expect(clips).toHaveLength(4);
    expect(clips.every((c) => c.notes)).toBe(true);
  });

  it('slows down somebody who sends too much', async () => {
    const to = make({ address: () => 'one' });
    const codes = [];
    for (let i = 0; i <= LIMITS.villagesPerHour; i++) codes.push((await call('POST', '/api/villages', { about: 'x' }, to)).status);
    expect(codes.at(-1)).toBe(429);
    let t = 0;
    const l = new Limiter(2, 100, () => t);
    expect([l.allow('a'), l.allow('a'), l.allow('a'), l.allow('b')]).toEqual([true, true, false, true]);
    t = 101;
    expect(l.allow('a')).toBe(true);
  });
});
