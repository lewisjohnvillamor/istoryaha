import { readFile } from 'node:fs/promises';
import { serve } from '@hono/node-server';
import { getConnInfo } from '@hono/node-server/conninfo';
import { serveStatic } from '@hono/node-server/serve-static';
import type { Context } from 'hono';
import { createApp } from './app.ts';
import { Gemini } from './gemini.ts';
import { languageOf, page } from './page.ts';
import { FileStore } from './store.ts';

const key = process.env.GEMINI_API_KEY;
const brain = key ? new Gemini(key) : null;
if (!brain) console.warn('GEMINI_API_KEY is not set. Asking, recording and listening work; everything Gemini does is off.');

const store = new FileStore(process.env.DATA_DIR || 'data');
const app = createApp({
  store,
  brain,
  dailyCalls: Number(process.env.GEMINI_DAILY_CALLS) || undefined,
  // Cloud Run adds the real address as the last entry. Earlier ones can be made up.
  address: (c) => (process.env.K_SERVICE && c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim()) || getConnInfo(c).remote.address || 'unknown',
});
app.use('/assets/*', async (c, next) => { await next(); c.header('Cache-Control', 'public, max-age=31536000, immutable'); });
const html = async (c: Context) => {
  const file = await readFile('dist/index.html', 'utf8').catch(() => 'Run "npm run build" first.');
  return c.html(page(file, c.req.path, `${process.env.K_SERVICE ? 'https' : 'http'}://${c.req.header('host')}`, await languageOf(store, c.req.path).catch(() => 'en' as const)));
};
app.get('/', html);
app.use('/*', serveStatic({ root: './dist' }));
app.get('/*', html);

const port = Number(process.env.PORT) || 8080;
const server = serve({ fetch: app.fetch, port }, () => console.log(`Istoryaha is on http://localhost:${port}`));
process.on('SIGTERM', () => server.close(() => process.exit(0)));
