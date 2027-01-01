// One real call for each thing Gemini does, except listening:
//   npm run check:gemini
// Add a recording to check that too:
//   npm run check:gemini -- path/to/voice.m4a audio/m4a
import { readFile } from 'node:fs/promises';
import type { Clip, Person, Question, Village } from '../shared/types.ts';
import { Gemini, isQuote } from '../server/gemini.ts';

const key = process.env.GEMINI_API_KEY;
if (!key) throw new Error('Put GEMINI_API_KEY in .env first.');
const gemini = new Gemini(key, process.env.GEMINI_MODEL || 'gemini-3.8-flash');

const people: Person[] = [
  { id: 'person-tomas', name: 'Tomas', relation: 'her eldest son', language: 'Cebuano' },
  { id: 'person-lena', name: 'Lena', relation: 'neighbour for thirty years', language: 'English' },
];
const clip = (id: string, personId: string, english: string): Clip => ({
  id, personId, token: '', mime: '', seconds: 9, shape: '', createdAt: '', prompt: '', woven: false, failures: 0,
  notes: { language: 'English', transcript: english, english, title: '' },
});
const question = (text: string, clips: Clip[]): Question => ({ id: text, text, askedBy: 'Ana', createdAt: '', looked: true, found: [], suggestion: null, requests: [], clips });
const a = clip('clip-a', 'person-tomas', 'Every Sunday she took us out in the small blue boat, and she sang the whole way.');
const b = clip('clip-b', 'person-lena', 'I remember that blue boat. She painted it herself, and it leaked, but she loved it.');
const village: Village = { id: 'check', about: 'Rosa', createdAt: '', people, questions: [question('What did she do on Sundays?', [a]), question('What did she love?', [b])], links: [], wonders: [] };
const quoted = (q: string, c: Clip) => (isQuote(q, c.notes!.english) ? 'real quote' : 'NOT A REAL QUOTE, the app would drop it');

const known = await gemini.route(village, 'Did she like to sing?', people);
console.log('\nAlready told? (expect Tomas)', known.found.map((f) => [f, quoted(f.quote, f.clipId === 'clip-a' ? a : b)]));
console.log('\nWho may know? (expect Tomas)', await gemini.route(village, 'What was she like as a young mother?', people));
console.log('\nIn Cebuano:', await gemini.open(village, 'What was she like as a young mother?', people[0]!));
const woven = await gemini.weave(village, b);
console.log('\nSame memory? (expect the blue boat)', woven.links.map((l) => [l, quoted(l.quoteA, b), quoted(l.quoteB, a)]));
console.log('\nWhat to ask next:', woven.wonders.map((w) => [w, quoted(w.quote, b)]));
const [file, mime = 'audio/m4a'] = process.argv.slice(2);
if (file) console.log('\nHeard:', await gemini.listen({ audio: await readFile(file), mime, about: 'Rosa', question: 'What was she like?', asked: 'What was she like?', person: people[0]!, earlier: [], canContinue: true }));
