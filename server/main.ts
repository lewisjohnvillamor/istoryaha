import { readFile } from 'node:fs/promises';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { createApp } from './app.ts';
import { Gemini } from './gemini.ts';
import { FileStore } from './store.ts';

const key = process.env.GEMINI_API_KEY;
const model = process.env.GEMINI_MODEL ?? 'gemini-3.8-flash';
const brain = key ? new Gemini(key, model) : null;
if (!brain) console.warn('GEMINI_API_KEY is not set. Recording works; choosing who to ask, writing down and follow-ups are off.');

const app = createApp({ store: new FileStore(process.env.DATA_DIR ?? 'data'), brain });
app.use('/*', serveStatic({ root: './dist' }));
app.get('/*', async (c) => c.html(await readFile('dist/index.html', 'utf8').catch(() => 'Run "npm run build" first.')));

const port = Number(process.env.PORT ?? 8080);
serve({ fetch: app.fetch, port }, () => console.log(`Istoryaha is on http://localhost:${port}`));
