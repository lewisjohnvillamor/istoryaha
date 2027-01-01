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
  await shot(ana, 'start');
  await ana.getByLabel('Their name').fill('Rosa');
  await ana.getByLabel('Your name').fill('Ana');
  await ana.getByRole('button', { name: 'Start', exact: true }).tap();
  await ana.getByRole('heading', { name: 'Rosa’s stories' }).waitFor();
  const id = ana.url().split('/v/')[1].split('#')[0];
  const village = async () => (await fetch(`${base}/api/villages/${id}`)).json();
  const askQuestion = async (text) => {
    await ana.getByRole('button', { name: 'Ask a question' }).tap();
    await ana.getByLabel('Your question').fill(text);
    await ana.getByRole('button', { name: 'Choose who to ask' }).tap();
    await ana.locator('dialog').getByText(text).first().waitFor();
  };
  const askButton = (page) => page.getByRole('button', { name: 'Ask a question' });
  const close = () => ana.getByRole('button', { name: 'Close' }).tap();
  const tokenOf = async (name) => {
    const v = await village();
    return v.questions[0].requests.find((r) => r.personId === v.people.find((p) => p.name === name).id).token;
  };

  await ana.getByRole('button', { name: 'Ask a question' }).tap();
  await shot(ana, 'ask');
  await close();
  await askQuestion('What did she do on Sundays?');
  for (const [name, relation] of [['Tomas', 'Her eldest son'], ['Lena', 'Her neighbour for years'], ['Ben', 'Her nephew']]) {
    await ana.getByLabel('Name', { exact: true }).fill(name);
    await ana.getByLabel(/^Who are they/).fill(relation);
    await ana.getByLabel('Their language').selectOption(name === 'Ben' ? 'ceb' : 'en');
    await ana.getByRole('button', { name: 'Add', exact: true }).tap();
    await ana.getByRole('button', { name: `Ask ${name}` }).waitFor();
    if (name !== 'Ben') await ana.getByRole('button', { name: 'Add someone' }).tap();
  }
  await ana.getByText('may have been there').waitFor();
  await shot(ana, 'who');
  await ana.getByRole('button', { name: 'Ask Tomas' }).tap();
  await ana.getByRole('button', { name: 'Send to Tomas' }).waitFor();
  await shot(ana, 'send');
  await ana.getByRole('button', { name: 'Change the words' }).tap();
  await ana.getByLabel('Your question').fill('What did Rosa do on Sundays?');
  await shot(ana, 'reword');
  await ana.getByRole('button', { name: 'Save' }).tap();
  await ana.getByText('What did Rosa do on Sundays?').waitFor();
  await ana.getByRole('button', { name: 'Done' }).tap();
  for (const name of ['Lena', 'Ben']) {
    await ana.getByRole('button', { name: 'Ask someone else' }).tap();
    await ana.getByRole('button', { name: `Ask ${name}` }).tap();
    await ana.getByRole('button', { name: 'Done' }).tap();
  }
  await shot(ana, 'waiting');
  await close();

  // Ben does not know.
  const ben = await open('/tell/' + (await tokenOf('Ben')));
  await shot(ben, 'teller-bisaya'); // he speaks Bisaya, so the page does too
  await ben.getByRole('button', { name: 'Wala ko kahibalo' }).tap();
  await ben.getByText('Okay ra kana.').waitFor();
  await shot(ben, 'declined');

  // Tomas answers, and is asked one more.
  const say = async (page) => {
    await page.getByRole('button', { name: 'Talk' }).tap();
    await page.getByText('Tap when done').waitFor();
    await page.waitForTimeout(2200);
  };
  const tomas = await open('/tell/' + (await tokenOf('Tomas')));
  await tomas.getByRole('button', { name: 'OK, I’ll answer' }).waitFor();
  await tomas.getByText('What did Rosa do on Sundays?').waitFor();
  await shot(tomas, 'teller');
  await tomas.getByRole('button', { name: 'OK, I’ll answer' }).tap();
  await say(tomas);
  await shot(tomas, 'recording');
  await tomas.getByRole('button', { name: 'Stop' }).tap();
  await tomas.getByRole('button', { name: 'Play your answer' }).waitFor();
  await shot(tomas, 'review');
  await tomas.getByRole('button', { name: 'Send to Ana' }).tap();
  await tomas.getByText('What did she sing?').waitFor();
  await shot(tomas, 'follow-up');
  await tomas.reload(); // closing and coming back keeps the place
  await tomas.getByText('What did she sing?').waitFor();
  await tomas.getByRole('button', { name: 'I’m done' }).tap();
  await tomas.getByText('Thank you, Tomas').waitFor();
  await shot(tomas, 'thanks');

  const lena = await open('/tell/' + (await tokenOf('Lena')));
  await lena.getByRole('button', { name: 'OK, I’ll answer' }).tap();
  await say(lena);
  await lena.getByRole('button', { name: 'Stop' }).tap();
  await lena.getByRole('button', { name: 'Send to Ana' }).tap();
  await lena.getByRole('button', { name: 'I’m done' }).tap();

  // Both remember the boat.
  await ana.getByText('Answered: Tomas and Lena').waitFor({ timeout: 15000 });
  await ana.waitForFunction(async (id) => (await (await fetch('/api/villages/' + id)).json()).links.length === 1, id, { timeout: 15000 });
  await ana.reload();
  await ana.getByRole('button', { name: /^What did she do on Sundays/ }).tap();
  await ana.getByText('also remembers: The blue boat').first().waitFor();
  await shot(ana, 'answers');
  await ana.getByRole('button', { name: 'Play Tomas' }).first().tap();
  await ana.waitForFunction(() => [...document.querySelectorAll('audio')].some((a) => a.currentTime > 0.3));
  await close();

  // A new question that was already answered, and ideas that come from the stories.
  await ana.getByRole('button', { name: 'Ask a question' }).tap();
  await ana.getByRole('button', { name: 'Where did she row to?' }).waitFor();
  await close();
  await askQuestion('Did she sing?');
  await ana.getByText('Already told').waitFor();
  await shot(ana, 'already-told');
  await close();
  await askQuestion('Was she ever afraid of anything?');
  await close();
  await shot(ana, 'village');
  await ana.goBack(); // nothing open: leaves, and comes back
  await ana.goto(base + '/v/' + id);
  await askButton(ana).tap();
  await ana.locator('dialog').waitFor();
  await ana.goBack(); // the phone's back button only closes the panel
  await ana.locator('dialog').waitFor({ state: 'detached' });
  assert.ok(ana.url().endsWith(id));
  await ana.getByRole('button', { name: 'Family' }).tap();
  const [copy] = await Promise.all([ana.waitForEvent('download'), ana.getByText('Save a copy of everything').tap()]);
  assert.equal(copy.suggestedFilename(), 'istoryaha.zip');
  await shot(ana, 'family');

  // A cousin with the family link, on a laptop.
  const wide = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false };
  const cousin = await open('/v/' + id, wide);
  await cousin.getByText('Answered: Tomas and Lena').waitFor();
  await shot(cousin, 'wide-village');
  await cousin.getByRole('button', { name: /^What did she do on Sundays/ }).click();
  await cousin.getByText('also remembers').first().waitFor();
  await shot(cousin, 'wide-answers');
  await cousin.getByRole('button', { name: 'Rosa’s stories' }).click();
  await cousin.getByRole('button', { name: 'Ask a question' }).click();
  await cousin.getByLabel('Your name').waitFor(); // not known on this computer yet
  await shot(cousin, 'wide-ask');
  await cousin.getByRole('button', { name: 'Rosa’s stories' }).click();
  await cousin.getByRole('button', { name: 'Family' }).click();
  await cousin.getByRole('heading', { name: 'Rosa’s family' }).waitFor();
  assert.equal(await cousin.getByText('Delete everything').count(), 0);
  await shot(cousin, 'wide-family');
  await shot(await open('/', wide), 'wide-start');
  const wideTell = await open('/tell/' + (await tokenOf('Ben')), wide);
  await wideTell.getByText('Okay ra kana.').waitFor();
  await wideTell.getByRole('button', { name: 'Naa koy nahinumdoman' }).click();
  await wideTell.getByRole('button', { name: 'Sulti' }).waitFor();
  await shot(wideTell, 'wide-teller');

  // Inside a chat app's own browser there may be no microphone.
  const chat = await browser.newContext(phone);
  await chat.addInitScript(() => Object.defineProperty(navigator, 'mediaDevices', { value: undefined }));
  const inChat = await chat.newPage();
  await inChat.goto(base + '/tell/' + (await tokenOf('Ben')));
  await inChat.getByText('Aron makatubag, ablihi kini sa').waitFor();
  await shot(inChat, 'no-microphone');

  const narrow = await open('/v/' + id, { viewport: { width: 320, height: 568 } });
  await narrow.getByText('Answered: Tomas and Lena').waitFor();
  await shot(narrow, 'small-phone');
  // Every language on the smallest phone: nothing may run off the side.
  for (const code of ['tl', 'ceb', 'zh', 'hi', 'es', 'fr']) {
    await narrow.goto(base + '/');
    await narrow.locator('.language').selectOption(code);
    await shot(narrow, `start-${code}`);
    await narrow.goto(base + '/v/' + id);
    await narrow.locator('.stories h1').waitFor();
    assert.equal(await narrow.locator('.language').inputValue(), code); // remembered
    await shot(narrow, `village-${code}`);
    await narrow.goto(base + '/v/' + id + '#family');
    await narrow.locator('.family h1').waitFor();
    await shot(narrow, `family-${code}`);
  }

  ana.on('dialog', (d) => d.accept());
  await ana.getByText('Delete everything').tap();
  await ana.getByText('Who do you wish').waitFor();
  assert.equal((await fetch(`${base}/api/villages/${id}`)).status, 404);
  assert.deepEqual(problems, []);
  console.log('The whole visit works.');
} finally {
  await browser.close();
  server.close();
}
