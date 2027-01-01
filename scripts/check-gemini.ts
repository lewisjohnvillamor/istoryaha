// One real call for each thing Gemini does, except listening:
//   npm run check:gemini
// Add a recording to check that too:
//   npm run check:gemini -- path/to/voice.m4a audio/m4a
import { readFile } from 'node:fs/promises';
import type { Village } from '../shared/types.ts';
import { Gemini } from '../server/gemini.ts';

const key = process.env.GEMINI_API_KEY;
if (!key) throw new Error('Put GEMINI_API_KEY in .env first.');
const gemini = new Gemini(key, process.env.GEMINI_MODEL ?? 'gemini-3.8-flash');
const village: Village = {
  id: 'check', about: 'Rosa', askerName: 'Ana', createdAt: '', questions: [],
  people: [
    { id: 'p1', name: 'Tomas', relation: 'her eldest son', language: 'Cebuano' },
    { id: 'p2', name: 'Lena', relation: 'neighbour from her last years', language: 'English' },
  ],
};
const question = 'What was she like as a young mother?';
console.log('Who:', await gemini.chooseWho(village, question));
console.log('Opener:', await gemini.open(village, question, village.people[0]!));
const [file, mime = 'audio/m4a'] = process.argv.slice(2);
if (file) {
  console.log('Heard:', await gemini.listen({
    audio: await readFile(file), mime, about: village.about, question, asked: question,
    person: village.people[0]!, earlier: [], canContinue: true,
  }));
}
