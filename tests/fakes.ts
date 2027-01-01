import { allClips, type Clip, type Person, type Village } from '../shared/types.ts';
import type { Brain, ListenInput } from '../server/gemini.ts';

/** Stands in for Gemini in tests. Never used by the app itself. */
export class FakeBrain implements Brain {
  heard: ListenInput[] = [];
  says = ['She sang while she rowed the blue boat.', 'The blue boat leaked, but she loved it.', 'She laughed at her own jokes.'];
  next: string | null = 'What did she sing?';
  async route(v: Village, question: string, askable: Person[]) {
    const sang = /sing|song/.test(question) ? allClips(v).filter((c) => c.notes?.english.includes('She sang')) : [];
    const p = askable[0];
    return { found: sang.map((c) => ({ clipId: c.id, quote: 'she sang while she rowed' })), personId: p?.id ?? null, reason: p ? `${p.name} may have been there.` : '' };
  }
  async open(_v: Village, question: string) { return question; }
  async listen(i: ListenInput) {
    const said = this.says[this.heard.push(i) - 1] ?? 'She was kind to everyone she met.';
    return { notes: { language: 'English', transcript: said, english: said, title: said ? 'The blue boat' : '' }, next: i.canContinue ? this.next : null };
  }
  async weave(v: Village, clip: Clip) {
    const other = allClips(v).find((c) => c.id !== clip.id && c.notes?.english.includes('blue boat'));
    return {
      links: other && clip.notes!.english.includes('blue boat') ? [{ a: clip.id, b: other.id, about: 'The blue boat', quoteA: 'the blue boat', quoteB: 'the blue boat' }] : [],
      wonders: [{ clipId: clip.id, question: 'Where did she row to?', quote: clip.notes!.english }, { clipId: clip.id, question: 'Made up?', quote: 'she never said these words' }],
    };
  }
}
