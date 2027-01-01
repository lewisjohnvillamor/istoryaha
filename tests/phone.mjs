// A whole visit on a phone-sized screen, with a pretend microphone and a
// stand-in for Gemini:  npm run build && npx tsx tests/phone.mjs [folder for pictures]
// Needs Playwright with Chromium. Set PLAYWRIGHT to its path if it is not installed here.
import { mkdtemp, mkdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { createApp } from '../server/app.ts';
import { FileStore } from '../server/store.ts';
import { FakeBrain } from './fakes.ts';

const pw = await import(process.env.PLAYWRIGHT ?? 'playwright');
const { chromium } = pw.chromium ? pw : pw.default;
const out = process.argv[2];
if (out) await mkdir(out, { recursive: true });
const app = createApp({ store: new FileStore(await mkdtemp(join(tmpdir(), 'phone-'))), brain: new FakeBrain() });
app.use('/*', serveStatic({ root: './dist' }));
app.get('/*', async (c) => c.html(await readFile('dist/index.html', 'utf8')));
const server = serve({ fetch: app.fetch, port: 8199 });
const base = 'http://localhost:8199';

const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const problems = [];
async function open(path, extra = {}) {
  const context = await browser.newContext({ ...phone, ...extra });
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text().slice(0, 200)));
  await page.goto(base + path);
  return page;
}
async function shot(page, name) {
  await page.waitForTimeout(450);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(wide <= 0, `${name} scrolls sideways by ${wide}px`);
  const small = await page.$$eval('button, summary', (all) => all.filter((b) => b.offsetParent && b.getBoundingClientRect().height < 44).map((b) => b.textContent || b.ariaLabel));
  assert.deepEqual(small, [], `${name} has buttons that are too small`);
  if (out) await page.screenshot({ path: join(out, name + '.png') });
}

try {
  const ana = await open('/');
  await shot(ana, '1-start');
  await ana.getByLabel('Their name').fill('Rosa');
  await ana.getByLabel('Your name').fill('Ana');
  await ana.getByRole('button', { name: 'Start', exact: true }).tap();
  await ana.getByText('What would you ask?').waitFor();

  await ana.getByRole('button', { name: 'Ask a question' }).tap();
  await shot(ana, '2-ask');
  await ana.getByRole('button', { name: 'What made Rosa laugh?' }).tap();
  await ana.getByRole('button', { name: 'Next' }).tap();
  for (const [name, relation, language] of [['Tomas', 'Her eldest son', 'Cebuano'], ['Lena', 'Her neighbour for years', 'Cebuano']]) {
    await ana.getByLabel('Name', { exact: true }).fill(name);
    await ana.getByLabel(/^Who are they/).fill(relation);
    await ana.getByLabel('Their language').fill(language);
    await ana.getByRole('button', { name: 'Add', exact: true }).tap();
    if (name === 'Tomas') await ana.getByRole('button', { name: 'Add someone' }).tap();
  }
  await ana.getByText('may remember').waitFor();
  await shot(ana, '3-who');
  await ana.getByRole('button', { name: 'Ask Tomas' }).tap();
  await ana.getByRole('button', { name: 'Send to Tomas' }).waitFor();
  await shot(ana, '4-send');
  const id = ana.url().split('/v/')[1];
  const village = await (await fetch(`${base}/api/villages/${id}`)).json();
  await ana.getByRole('button', { name: 'Close' }).tap();
  for (const text of ['What did she cook on Sundays?', 'How did she meet Grandpa?', 'Was she ever afraid of anything?']) {
    await ana.getByRole('button', { name: 'Ask a question' }).tap();
    await ana.getByRole('textbox').fill(text);
    await ana.getByRole('button', { name: 'Next' }).tap();
    await ana.getByRole('heading', { name: text }).waitFor();
    await ana.getByRole('button', { name: 'Close' }).tap();
  }

  const papa = await open('/tell/' + village.questions[0].request.token);
  await papa.getByRole('button', { name: 'OK, I’ll answer' }).waitFor();
  await shot(papa, '5-teller');
  await papa.getByRole('button', { name: 'OK, I’ll answer' }).tap();
  await papa.getByRole('button', { name: 'Talk' }).tap();
  await papa.getByText('Tap when done').waitFor();
  await papa.waitForTimeout(2500);
  await shot(papa, '6-recording');
  await papa.getByRole('button', { name: 'Stop' }).tap();
  await papa.getByRole('button', { name: 'Play your answer' }).waitFor();
  await shot(papa, '7-review');
  await papa.getByRole('button', { name: 'Send to Ana' }).tap();
  await papa.getByText('What did she sing?').waitFor();
  await shot(papa, '8-follow-up');
  await papa.getByRole('button', { name: 'I’m done' }).tap();
  await shot(papa, '9-thanks');

  await ana.getByText('Tomas answered').waitFor({ timeout: 9000 });
  await shot(ana, '10-lit');
  await ana.getByRole('button', { name: /What made Rosa laugh/ }).tap();
  await ana.getByText('Read', { exact: true }).tap();
  await shot(ana, '11-answer');
  await ana.getByRole('button', { name: 'Play Tomas' }).tap();
  await ana.waitForFunction(() => document.querySelector('audio').currentTime > 0.3);

  // Inside a chat app's own browser there may be no microphone.
  const chat = await browser.newContext(phone);
  await chat.addInitScript(() => Object.defineProperty(navigator, 'mediaDevices', { value: undefined }));
  const inChat = await chat.newPage();
  await inChat.goto(base + '/tell/' + village.questions[0].request.token);
  await papa.evaluate(() => {});
  await inChat.getByText('Thank you, Tomas').waitFor();
  const q2 = (await (await fetch(`${base}/api/villages/${id}`)).json()).questions[1];
  const ask = await (await fetch(`${base}/api/villages/${id}/questions/${q2.id}/ask`, { method: 'POST', body: JSON.stringify({ personId: village.people[0].id }) })).json();
  await inChat.goto(base + '/tell/' + ask.token);
  await inChat.getByText('To answer, open this in').waitFor();
  await shot(inChat, '12-no-microphone');

  const narrow = await open('/v/' + id, { viewport: { width: 320, height: 568 } });
  await narrow.getByText('Tomas answered').waitFor();
  await shot(narrow, '13-small-phone');
  assert.deepEqual(problems, []);
  console.log('The whole visit works.');
} finally {
  await browser.close();
  server.close();
}
