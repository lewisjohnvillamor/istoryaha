import { randomBytes, timingSafeEqual } from 'node:crypto';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { routePath } from 'hono/route';
import { secureHeaders } from 'hono/secure-headers';
import { isLang } from '../shared/languages.ts';
import { allClips, type Clip, type ClipReply, type Person, type Question, type Request, type TellClip, type TellView, type Village } from '../shared/types.ts';
import { exportVillage } from './export.ts';
import { isQuote, type Brain } from './gemini.ts';
import { Limiter, waitAsked, within } from './guard.ts';
import { NotFound, type Store, type Stored } from './store.ts';

export const LIMITS = {
  people: 30, questions: 60, requestsPerQuestion: 8, clipsPerRequest: 5, audioBytes: 12_000_000,
  writesPerMinute: 60, villagesPerHour: 10, failures: 3, wonders: 6, links: 60,
};
const AUDIO = ['audio/mp4', 'audio/m4a', 'audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/wav', 'audio/aac'];

class Bad extends Error {}
const secret = () => randomBytes(16).toString('base64url');
const now = () => new Date().toISOString();
const body = async (c: Context): Promise<Record<string, unknown>> => {
  const b: unknown = await c.req.json();
  return b && typeof b === 'object' ? (b as Record<string, unknown>) : {};
};
function words(value: unknown, max: number): string {
  const s = typeof value === 'string' ? value.trim() : '';
  if (!s) throw new Bad('Please fill everything in.');
  if (s.length > max) throw new Bad('That is too long. Use fewer words.');
  return s;
}
const brief = (c: Clip): TellClip => ({ id: c.id, seconds: c.seconds, shape: c.shape, prompt: c.prompt });
/**
 * What the family link shows. Once somebody has answered, their own link is
 * hidden, because it is also what lets them delete what they said.
 */
const visible = ({ ownerKey: _, ...v }: Stored): Village => ({
  ...v,
  questions: v.questions.map((q) => {
    const answered = new Set(q.clips.map((x) => x.token));
    return {
      ...q,
      requests: q.requests.map((r) => (answered.has(r.token) ? { ...r, token: '' } : r)),
      clips: q.clips.map((x) => ({ ...x, token: '' })),
    };
  }),
});

export interface Options {
  store: Store;
  brain: Brain | null;
  /** Gemini calls allowed per day for the whole site, so that a bill has a ceiling. */
  dailyCalls?: number;
  /** Who is calling. Behind a proxy this has to come from a header. */
  address?: (c: Context) => string;
  log?: (...a: unknown[]) => void;
}

/**
 * Links are the keys here. A village link opens that village. An answer link
 * opens one question for one person. Deleting a village also needs the owner
 * key, which only the phone that made it has.
 */
export function createApp({ store, brain, dailyCalls = 1000, address = () => 'all', log = console.error }: Options) {
  const app = new Hono();
  const writes = new Limiter(LIMITS.writesPerMinute, 60_000);
  const starts = new Limiter(LIMITS.villagesPerHour, 3_600_000);
  const calls = new Limiter(dailyCalls, 86_400_000);
  const weaving = new Set<string>();

  app.use(secureHeaders({
    referrerPolicy: 'no-referrer', // the address itself is a secret
    contentSecurityPolicy: {
      defaultSrc: ["'self'"], fontSrc: ["'self'", 'data:'], imgSrc: ["'self'", 'data:'], mediaSrc: ["'self'", 'blob:'],
      styleSrc: ["'self'", "'unsafe-inline'"], frameAncestors: ["'none'"],
    },
    permissionsPolicy: { microphone: ['self'], camera: [], geolocation: [] },
  }));
  app.use('/api/*', async (c, next) => {
    if (c.req.method !== 'GET' && !writes.allow(address(c))) return c.json({ error: 'That was a lot at once. Wait a minute and try again.' }, 429);
    await next();
    c.header('Cache-Control', 'private, no-store');
  });

  app.onError((e, c) => {
    if (e instanceof NotFound) return c.json({ error: 'This link does not work. Ask for a new one.' }, 404);
    if (e instanceof Bad || e instanceof SyntaxError) return c.json({ error: e instanceof Bad ? e.message : 'Something went wrong. Please try again.' }, 400);
    log('request failed', c.req.method, routePath(c), e.message);
    return c.json({ error: 'Something went wrong. Please try again.' }, 500);
  });

  /** Out of quota: do not ask again for a while, and do not make anybody wait for it. */
  let restUntil = 0;
  const resting = () => Date.now() < restUntil;

  /** Gemini may be down, slow or out of quota. The family's part must still work. */
  async function attempt<T>(what: string, run: (b: Brain) => Promise<T>, ms = 30_000): Promise<T | null> {
    if (!brain || resting()) return null;
    try {
      if (!calls.allow('all')) throw new Error('daily limit reached');
      return await within(ms, run(brain));
    } catch (e) {
      restUntil = Math.max(restUntil, Date.now() + (waitAsked(e) ?? 0));
      log(`gemini: ${what} failed`, (e as Error).message);
      return null;
    }
  }

  const village = async (c: Context): Promise<Stored> => {
    const v = await store.read(c.req.param('id') ?? '');
    if (!v) throw new NotFound();
    return v;
  };
  const findQuestion = (v: Village, id: string | undefined): Question => {
    const q = v.questions.find((q) => q.id === id);
    if (!q) throw new NotFound();
    return q;
  };
  const isOwner = (c: Context, v: Stored) => {
    const given = Buffer.from(c.req.header('x-owner-key') ?? ''), real = Buffer.from(v.ownerKey);
    return given.length === real.length && timingSafeEqual(given, real);
  };
  const shared = (v: Village, clipId: string) => allClips(v).find((x) => x.id === clipId)?.notes?.shared;

  app.get('/api/health', (c) => c.json({ ok: true, gemini: brain !== null, resting: resting() }));

  // ---- The family ----

  app.post('/api/villages', async (c) => {
    if (!starts.allow(address(c))) return c.json({ error: 'That was a lot at once. Try again in an hour.' }, 429);
    const b = await body(c);
    const v: Stored = {
      id: secret(), ownerKey: secret(), about: words(b.about, 60), language: isLang(b.language) ? b.language : 'en', createdAt: now(),
      people: [], questions: [], links: [], wonders: [],
    };
    await store.create(v);
    return c.json(v, 201); // the only time the owner key is sent
  });

  app.get('/api/villages/:id', async (c) => c.json(visible(await village(c))));

  app.delete('/api/villages/:id', async (c) => {
    const v = await village(c);
    if (!isOwner(c, v)) return c.json({ error: 'Only the person who started this can delete it.' }, 403);
    await store.remove(v);
    return c.body(null, 204);
  });

  app.get('/api/villages/:id/copy', async (c) => {
    const v = await village(c);
    return c.body(new Uint8Array(await exportVillage(store, v)), 200, {
      'Content-Type': 'application/zip', 'Content-Disposition': 'attachment; filename="istoryaha.zip"',
    });
  });

  app.post('/api/villages/:id/people', async (c) => {
    const b = await body(c);
    const person: Person = {
      id: secret(), name: words(b.name, 60), relation: words(b.relation, 120),
      language: words(b.language, 40),
    };
    await store.update(c.req.param('id'), (v) => {
      if (v.people.length >= LIMITS.people) throw new Bad('There is no room for more people.');
      v.people.push(person);
      // Somebody new may know the questions nobody could answer.
      for (const q of v.questions) if (!q.clips.length) q.looked = false;
    });
    return c.json(person, 201);
  });

  app.post('/api/villages/:id/questions', async (c) => {
    const b = await body(c);
    const q: Question = {
      id: secret(), text: words(b.text, 300), askedBy: words(b.askedBy, 60),
      createdAt: now(), looked: false, found: [], suggestion: null, requests: [], clips: [],
    };
    await store.update(c.req.param('id'), (v) => {
      if (v.questions.length >= LIMITS.questions) throw new Bad('There is no room for more questions.');
      v.questions.push(q);
      v.wonders = v.wonders.filter((w) => w.question !== q.text);
    });
    return c.json(q, 201);
  });

  app.delete('/api/villages/:id/questions/:q', async (c) => {
    await store.update(c.req.param('id'), (v) => {
      const q = findQuestion(v, c.req.param('q'));
      if (q.clips.length) throw new Bad('Somebody already has this question, so it stays.');
      if (q.requests.some((r) => !r.declinedAt)) throw new Bad('Somebody already has this question, so it stays.');
      v.questions = v.questions.filter((x) => x !== q);
    });
    return c.body(null, 204);
  });

  /** Looks for an answer that was already told, and for who may know. */
  app.post('/api/villages/:id/questions/:q/look', async (c) => {
    const v = await village(c);
    const q = findQuestion(v, c.req.param('q'));
    const askable = v.people.filter((p) => !q.requests.some((r) => r.personId === p.id));
    const r = await attempt('looking', (b) => b.route(v, q.text, askable));
    await store.update(v.id, (v) => {
      const q = findQuestion(v, c.req.param('q'));
      q.looked = true;
      if (!r) return;
      const own = new Set(q.clips.map((x) => x.id));
      q.found = r.found.filter((f) => !own.has(f.clipId) && isQuote(f.quote, shared(v, f.clipId))).slice(0, 2);
      q.suggestion = askable.some((p) => p.id === r.personId) && r.reason ? { personId: r.personId!, reason: r.reason } : null;
    });
    return c.body(null, 204);
  });

  app.post('/api/villages/:id/questions/:q/ask', async (c) => {
    const { personId } = await body(c);
    const v = await village(c);
    const q = findQuestion(v, c.req.param('q'));
    const person = v.people.find((p) => p.id === personId);
    if (!person) throw new Bad('Something went wrong. Please try again.');
    const already = q.requests.find((r) => r.personId === person.id);
    if (already && q.clips.some((x) => x.token === already.token)) throw new Bad('This person has already answered.');
    if (already) return c.json(already); // the first link keeps working
    const opener = (await attempt('wording the question', (b) => b.open(v, q.text, person), 15_000)) || q.text;
    const fresh: Request = { token: secret(), personId: person.id, opener, prompt: opener, consentAt: null, declinedAt: null };
    await store.saveToken(fresh.token, v.id);
    const request = await store.update(v.id, (v) => {
      const q = findQuestion(v, c.req.param('q'));
      const twice = q.requests.find((r) => r.personId === person.id);
      if (twice) return twice;
      if (q.requests.length >= LIMITS.requestsPerQuestion) throw new Bad('Enough people have this question for now.');
      q.requests.push(fresh);
      return fresh;
    });
    return c.json(request, 201);
  });

  /** The family knows better than Gemini how they talk. Not once the person has begun. */
  app.put('/api/villages/:id/questions/:q/ask/:person', async (c) => {
    const text = words((await body(c)).text, 300);
    await store.update(c.req.param('id'), (v) => {
      const q = findQuestion(v, c.req.param('q'));
      const r = q.requests.find((r) => r.personId === c.req.param('person'));
      if (!r) throw new NotFound();
      if (r.consentAt || q.clips.some((x) => x.token === r.token)) throw new Bad('Somebody already has this question, so it stays.');
      r.opener = r.prompt = text;
    });
    return c.body(null, 204);
  });

  /**
   * Catches up on one recording: writes it down if that failed before, then
   * compares it with the others. The family's page calls this, so that the
   * person who is talking never has to wait for it.
   */
  app.post('/api/villages/:id/catch-up', async (c) => {
    const v = await village(c);
    const due = (x: Clip) => x.failures < LIMITS.failures && (!x.notes || !x.woven);
    const clip = brain ? allClips(v).find(due) : undefined;
    if (!clip || resting() || weaving.has(v.id)) return c.json({ more: false });
    weaving.add(v.id);
    try {
      let notes = clip.notes;
      if (!notes) {
        const q = v.questions.find((q) => q.clips.includes(clip))!;
        const audio = await store.readAudio(v.id, clip.id);
        notes = audio && (await hear(v, q, clip, audio))?.notes || null;
      }
      const w = notes?.transcript ? await attempt('comparing', (b) => b.weave(v, { ...clip, notes })) : notes && { links: [], wonders: [] };
      return c.json(await store.update(v.id, (v) => {
        const x = allClips(v).find((x) => x.id === clip.id);
        if (!x) return { more: true };
        x.notes ??= notes;
        if (!w) { if (!resting()) x.failures++; return { more: false }; } // no quota is not the recording's fault
        x.woven = true;
        for (const l of w.links) {
          const again = v.links.some((o) => (o.a === l.a && o.b === l.b) || (o.a === l.b && o.b === l.a));
          if (l.a !== l.b && !again && v.links.length < LIMITS.links && l.about
            && isQuote(l.quoteA, shared(v, l.a)) && isQuote(l.quoteB, shared(v, l.b))) v.links.push(l);
        }
        const asked = new Set([...v.questions.map((q) => q.text), ...v.wonders.map((o) => o.question)]);
        const fresh = w.wonders.filter((o) => {
          if (!o.question || o.question.length > 300 || asked.has(o.question) || !isQuote(o.quote, shared(v, o.clipId))) return false;
          asked.add(o.question);
          return true;
        });
        v.wonders = [...fresh, ...v.wonders].slice(0, LIMITS.wonders);
        return { more: allClips(v).some(due) };
      }));
    } finally {
      weaving.delete(v.id);
    }
  });

  const hear = (v: Village, q: Question, clip: Clip, audio: Uint8Array, canContinue = false) => attempt('listening', (b) => b.listen({
    audio, mime: clip.mime, about: v.about, language: v.language, question: q.text, person: v.people.find((p) => p.id === clip.personId)!, asked: clip.prompt, canContinue,
    earlier: q.clips.flatMap((x) => (x.token === clip.token && x.id !== clip.id && x.notes ? [x.notes.transcript] : [])),
  }), 60_000);

  const sendAudio = async (c: Context, v: Village, clip: Clip | undefined) => {
    const data = clip && (await store.readAudio(v.id, clip.id));
    if (!clip || !data) throw new NotFound();
    // iPhones only play audio from servers that answer range requests.
    const range = /^bytes=(\d*)-(\d*)$/.exec(c.req.header('range') ?? '');
    const headers: Record<string, string> = { 'Content-Type': clip.mime, 'Accept-Ranges': 'bytes', 'Content-Disposition': 'inline' };
    if (range && (range[1] || range[2])) {
      const start = range[1] ? Number(range[1]) : Math.max(0, data.length - Number(range[2]));
      const end = range[1] && range[2] ? Math.min(Number(range[2]), data.length - 1) : data.length - 1;
      if (start > end) return c.body(null, 416, { 'Content-Range': `bytes */${data.length}` });
      return c.body(new Uint8Array(data.subarray(start, end + 1)), 206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${data.length}` });
    }
    return c.body(new Uint8Array(data), 200, headers);
  };

  app.get('/api/villages/:id/clips/:clip/audio', async (c) => {
    const v = await village(c);
    return sendAudio(c, v, allClips(v).find((x) => x.id === c.req.param('clip')));
  });

  // ---- The person answering ----

  const tell = async (c: Context) => {
    const token = c.req.param('token') ?? '';
    const id = await store.villageOf(token);
    const v = id && (await store.read(id));
    const q = v && v.questions.find((q) => q.requests.some((r) => r.token === token));
    if (!v || !q) throw new NotFound();
    return { v, q, request: q.requests.find((r) => r.token === token)!, mine: q.clips.filter((x) => x.token === token) };
  };
  const change = (v: Village, token: string, how: (r: Request, q: Question, v: Stored) => void | Promise<void>) => store.update(v.id, async (v) => {
    const q = v.questions.find((q) => q.requests.some((r) => r.token === token));
    if (!q) throw new NotFound();
    await how(q.requests.find((r) => r.token === token)!, q, v);
  });

  app.get('/api/tell/:token', async (c) => {
    const { v, q, request: r, mine } = await tell(c);
    const person = v.people.find((p) => p.id === r.personId)!;
    const view: TellView = {
      askedBy: q.askedBy, about: v.about, personName: person.name, language: isLang(person.language) ? person.language : null,
      prompt: r.prompt, opener: r.opener, consented: !!r.consentAt, declined: !!r.declinedAt, clips: mine.map(brief),
    };
    return c.json(view);
  });

  app.post('/api/tell/:token/consent', async (c) => {
    const { v, request } = await tell(c);
    await change(v, request.token, (r) => { r.consentAt ??= now(); r.declinedAt = null; });
    return c.body(null, 204);
  });

  /** "I don't know this one." The family can then ask somebody else. */
  app.post('/api/tell/:token/decline', async (c) => {
    const { v, request } = await tell(c);
    await change(v, request.token, (r, q) => {
      if (q.clips.some((x) => x.token === r.token)) throw new Bad('You have already answered this.');
      r.declinedAt = now();
      q.looked = false; // look again, without them
      q.suggestion = null;
    });
    return c.body(null, 204);
  });

  /** "That's all." Stops asking follow-ups, also when the link is opened again. */
  app.post('/api/tell/:token/done', async (c) => {
    const { v, request } = await tell(c);
    await change(v, request.token, (r) => { r.prompt = null; });
    return c.body(null, 204);
  });

  app.post('/api/tell/:token/clips', bodyLimit({
    maxSize: LIMITS.audioBytes,
    onError: (c) => c.json({ error: 'That is too long. Try a shorter one.' }, 413),
  }), async (c) => {
    const { v, q, request, mine } = await tell(c);
    if (!request.consentAt) return c.json({ error: 'Please agree to being recorded first.' }, 403);
    const mime = (c.req.header('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
    if (!AUDIO.includes(mime)) throw new Bad('That kind of recording is not supported.');
    const audio = new Uint8Array(await c.req.arrayBuffer());
    if (audio.length < 1000) throw new Bad('Nothing was recorded. Please try again.');

    // Save the voice before anything else. It may be the only time it is told.
    const clip: Clip = {
      id: secret(), personId: request.personId, token: request.token, mime, createdAt: now(), prompt: request.prompt ?? request.opener,
      seconds: Math.min(3600, Math.max(0, Math.round(Number(c.req.query('seconds')) || 0))), shape: /^[0-9a-z]{48}$/.exec(c.req.query('shape') ?? '')?.[0] ?? '', notes: null, woven: false, failures: 0,
    };
    await change(v, request.token, async (r, q, v) => {
      if (q.clips.filter((x) => x.token === r.token).length >= LIMITS.clipsPerRequest) throw new Bad('That is all we can keep here. Thank you.');
      await store.saveAudio(v.id, clip.id, audio);
      q.clips.push(clip);
      r.declinedAt = null;
    });

    const heard = await hear(v, q, clip, audio, mine.length + 1 < LIMITS.clipsPerRequest);
    const quiet = !!heard && !heard.notes.transcript;
    const next = quiet ? null : heard?.next ?? null;
    await change(v, request.token, (r, q) => {
      const saved = q.clips.find((x) => x.id === clip.id);
      if (!saved) return; // deleted meanwhile
      if (heard) saved.notes = heard.notes;
      if (!quiet) r.prompt = next;
    });
    const reply: ClipReply = { clip: brief(clip), next, quiet };
    return c.json(reply, 201);
  });

  app.get('/api/tell/:token/clips/:clip/audio', async (c) => {
    const { v, mine } = await tell(c);
    return sendAudio(c, v, mine.find((x) => x.id === c.req.param('clip')));
  });

  app.delete('/api/tell/:token/clips/:clip', async (c) => {
    const { v, request, mine } = await tell(c);
    const id = c.req.param('clip');
    if (!mine.some((x) => x.id === id)) throw new NotFound();
    await change(v, request.token, (r, q, v) => {
      q.clips = q.clips.filter((x) => x.id !== id);
      // Nothing that quotes it may stay behind.
      v.links = v.links.filter((l) => l.a !== id && l.b !== id);
      v.wonders = v.wonders.filter((w) => w.clipId !== id);
      for (const o of v.questions) o.found = o.found.filter((f) => f.clipId !== id);
      if (!q.clips.some((x) => x.token === r.token)) r.prompt = r.opener;
    });
    await store.removeAudio(v.id, id);
    return c.body(null, 204);
  });

  app.all('/api/*', (c) => c.json({ error: 'Not found.' }, 404));
  return app;
}
