import type { Brain, ListenInput } from '../server/gemini.ts';

/** Stands in for Gemini in tests. Never used by the app itself. */
export class FakeBrain implements Brain {
  heard: ListenInput[] = [];
  async chooseWho(v: Parameters<Brain['chooseWho']>[0]) {
    const p = v.people[0];
    return p ? { personId: p.id, reason: `${p.name} may remember, as ${p.relation}.` } : null;
  }
  async open(_v: unknown, question: string) { return `Tell me: ${question}`; }
  async listen(i: ListenInput) {
    this.heard.push(i);
    return {
      notes: { language: 'English', transcript: 'She sang while she cooked.', english: 'She sang while she cooked.', title: 'Singing in the kitchen' },
      next: i.canContinue ? 'What did she sing?' : null,
    };
  }
}
