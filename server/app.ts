import { randomBytes } from 'node:crypto';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { routePath } from 'hono/route';
import { secureHeaders } from 'hono/secure-headers';
import type { Clip, ClipReply, Question, TellView, Village } from '../shared/types.ts';
import type { Brain } from './gemini.ts';
import { NotFound, type Store } from './store.ts';

export const LIMITS = { people: 30, questions: 60, clipsPerQuestion: 5, audioBytes: 12_000_000 };
const AUDIO = ['audio/mp4', 'audio/m4a', 'audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/wav', 'audio/aac'];

class Bad extends Error {}
const body = async (c: Context): Promise<Record<string, unknown>> => {
  const b: unknown = await c.req.json();
  return b && typeof b === 'object' ? (b as Record<string, unknown>) : {};
};
const secret = () => randomBytes(16).toString('base64url');

function words(value: unknown, what: string, max: number): string {
  const s = typeof value === 'string' ? value.trim() : '';
  if (!s) throw new Bad(`Please enter ${what}.`);
  if (s.length > max) throw new Bad(`That is too long. Keep ${what} under ${max} characters.`);
  return s;
}

/**
 * Links are the keys here: whoever has a village link can see that village, and
 * whoever has a tell link can answer that one question and see only their part.
 */
export function createApp({ store, brain, log = console.error }: { store: Store; brain: Brain | null; log?: (...a: unknown[]) => void }) {
  const app = new Hono();

  app.use(secureHeaders({
    referrerPolicy: 'no-referrer', // the address itself is a secret
    contentSecurityPolicy: {
      defaultSrc: ["'self'"], fontSrc: ["'self'", 'data:'], imgSrc: ["'self'", 'data:'], mediaSrc: ["'self'", 'blob:'],
      styleSrc: ["'self'", "'unsafe-inline'"], frameAncestors: ["'none'"],
    },
    permissionsPolicy: { microphone: ['self'], camera: [], geolocation: [] },
  }));
  app.use('/api/*', async (c, next) => {
    await next();
    c.header('Cache-Control', 'private, no-store');
  });

  app.onError((e, c) => {
    if (e instanceof NotFound) return c.json({ error: 'This link does not work. Ask for a new one.' }, 404);
    if (e instanceof Bad || e instanceof SyntaxError) return c.json({ error: e instanceof Bad ? e.message : 'That could not be read.' }, 400);
    log('request failed', c.req.method, routePath(c), e.message);
    return c.json({ error: 'Something went wrong on our side. Please try again.' }, 500);
  });

  /** Gemini may be down, slow or out of quota. The family's part must still work. */
  async function attempt<T>(what: string, run: (b: Brain) => Promise<T>): Promise<T | null> {
    if (!brain) return null;
    try {
      return await run(brain);
    } catch (e) {
      log(`gemini: ${what} failed`, (e as Error).message);
      return null;
    }
  }

  const village = async (c: Context): Promise<Village> => {
    const v = await store.read(c.req.param('id') ?? '');
    if (!v) throw new NotFound();
    return v;
  };
  const findQuestion = (v: Village, id: string): Question => {
    const q = v.questions.find((q) => q.id === id);
    if (!q) throw new NotFound();
    return q;
  };

  app.get('/api/health', (c) => c.json({ ok: true, gemini: brain !== null }));

  // ---- The asker ----

  app.post('/api/villages', async (c) => {
    const b = await body(c);
    const v: Village = {
      id: secret(), about: words(b.about, 'a name', 60), askerName: words(b.askerName, 'your name', 60),
      createdAt: new Date().toISOString(), people: [], questions: [],
    };
    await store.create(v);
    return c.json(v, 201);
  });

  app.get('/api/villages/:id', async (c) => c.json(await village(c)));

  app.delete('/api/villages/:id', async (c) => {
    await store.remove((await village(c)).id);
    return c.body(null, 204);
  });

  app.post('/api/villages/:id/people', async (c) => {
    const b = await body(c);
    const person = {
      id: secret(), name: words(b.name, 'a name', 60), relation: words(b.relation, 'how they knew them', 120),
      language: words(b.language, 'a language', 40),
    };
    await store.update(c.req.param('id'), (v) => {
      if (v.people.length >= LIMITS.people) throw new Bad('This village has as many people as it can hold.');
      v.people.push(person);
    });
    return c.json(person, 201);
  });

  app.post('/api/villages/:id/questions', async (c) => {
    const question = words((await body(c)).text, 'a question', 300);
    const v = await village(c);
    if (v.questions.length >= LIMITS.questions) throw new Bad('This village has as many questions as it can hold.');
    const q: Question = { id: secret(), text: question, createdAt: new Date().toISOString(), suggestion: null, request: null, clips: [] };
    await store.update(v.id, (v) => { v.questions.push(q); });
    return c.json(q, 201);
  });

  /** Asks Gemini who might know. Separate, so that the question is saved first. */
  app.post('/api/villages/:id/questions/:q/suggest', async (c) => {
    const v = await village(c);
    const text = findQuestion(v, c.req.param('q')).text;
    const s = await attempt('choosing who to ask', (b) => b.chooseWho(v, text));
    const suggestion = s && v.people.some((p) => p.id === s.personId) ? s : null;
    await store.update(v.id, (v) => { findQuestion(v, c.req.param('q')).suggestion = suggestion; });
    return c.json({ suggestion });
  });

  app.post('/api/villages/:id/questions/:q/ask', async (c) => {
    const { personId } = await body(c);
    const v = await village(c);
    const q = findQuestion(v, c.req.param('q'));
    const person = v.people.find((p) => p.id === personId);
    if (!person) throw new Bad('Choose who to ask.');
    if (q.clips.length) throw new Bad('This question already has an answer.');
    const opener = (await attempt('wording the question', (b) => b.open(v, q.text, person))) || q.text;
    const request = { token: secret(), personId: person.id, opener, consentAt: null };
    await store.update(v.id, (v) => {
      const q = findQuestion(v, c.req.param('q'));
      if (q.clips.length) throw new Bad('This question already has an answer.');
      q.request = request;
    });
    return c.json(request, 201);
  });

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
    return sendAudio(c, v, v.questions.flatMap((q) => q.clips).find((x) => x.id === c.req.param('clip')));
  });

  // ---- The teller ----

  const tell = async (c: Context) => {
    const at = await store.findByToken(c.req.param('token') ?? '');
    const v = at && (await store.read(at.villageId));
    if (!at || !v) throw new NotFound();
    const q = findQuestion(v, at.questionId);
    const person = v.people.find((p) => p.id === q.request!.personId)!;
    return { v, q, person, request: q.request! };
  };

  app.get('/api/tell/:token', async (c) => {
    const { v, q, person, request } = await tell(c);
    const view: TellView = {
      askerName: v.askerName, about: v.about, personName: person.name, question: q.text,
      opener: request.opener, consented: request.consentAt !== null, clips: q.clips,
    };
    return c.json(view);
  });

  app.post('/api/tell/:token/consent', async (c) => {
    const { v, q } = await tell(c);
    await store.update(v.id, (v) => { findQuestion(v, q.id).request!.consentAt ??= new Date().toISOString(); });
    return c.body(null, 204);
  });

  app.post('/api/tell/:token/clips', bodyLimit({
    maxSize: LIMITS.audioBytes,
    onError: (c) => c.json({ error: 'That recording is too long. Try a shorter one.' }, 413),
  }), async (c) => {
    const { v, q, person, request } = await tell(c);
    if (!request.consentAt) return c.json({ error: 'Please agree to being recorded first.' }, 403);
    if (q.clips.length >= LIMITS.clipsPerQuestion) throw new Bad('That is all we can keep for this question. Thank you.');
    const mime = (c.req.header('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
    if (!AUDIO.includes(mime)) throw new Bad('That kind of recording is not supported.');
    const audio = new Uint8Array(await c.req.arrayBuffer());
    if (audio.length < 1000) throw new Bad('We could not hear anything. Please try again.');
    const seconds = Math.min(3600, Math.max(0, Math.round(Number(c.req.query('seconds')) || 0)));
    const prompt = (c.req.query('prompt') || request.opener).slice(0, 600);

    // Save the voice before anything else. It may be the only time it is told.
    const clip: Clip = { id: secret(), personId: person.id, mime, seconds, createdAt: new Date().toISOString(), prompt, notes: null };
    await store.update(v.id, async (v) => {
      const now = findQuestion(v, q.id);
      if (now.clips.length >= LIMITS.clipsPerQuestion) throw new Bad('That is all we can keep for this question. Thank you.');
      await store.saveAudio(v.id, clip.id, audio);
      now.clips.push(clip);
    });

    const heard = await attempt('listening', (b) => b.listen({
      audio, mime, about: v.about, question: q.text, person, asked: prompt,
      earlier: q.clips.flatMap((x) => (x.notes ? [x.notes.transcript] : [])),
      canContinue: q.clips.length + 1 < LIMITS.clipsPerQuestion,
    }));
    if (heard) {
      clip.notes = heard.notes;
      await store.update(v.id, (v) => {
        const saved = findQuestion(v, q.id).clips.find((x) => x.id === clip.id);
        if (saved) saved.notes = heard.notes; // gone if it was deleted meanwhile
      });
    }
    const reply: ClipReply = { clip, next: heard?.next ?? null };
    return c.json(reply, 201);
  });

  app.get('/api/tell/:token/clips/:clip/audio', async (c) => {
    const { v, q } = await tell(c);
    return sendAudio(c, v, q.clips.find((x) => x.id === c.req.param('clip')));
  });

  app.delete('/api/tell/:token/clips/:clip', async (c) => {
    const { v, q } = await tell(c);
    const id = c.req.param('clip');
    if (!q.clips.some((x) => x.id === id)) throw new NotFound();
    await store.update(v.id, (v) => {
      const mine = findQuestion(v, q.id);
      mine.clips = mine.clips.filter((x) => x.id !== id);
    });
    await store.removeAudio(v.id, id);
    return c.body(null, 204);
  });

  app.all('/api/*', (c) => c.json({ error: 'Not found.' }, 404));
  return app;
}
