import { strToU8, zipSync, type Zippable } from 'fflate';
import type { Village } from '../shared/types.ts';
import type { Store } from './store.ts';

const ENDING: Record<string, string> = { 'audio/mp4': 'm4a', 'audio/m4a': 'm4a', 'audio/aac': 'aac', 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/wav': 'wav' };
const file = (s: string) => s.replace(/[^\p{L}\p{N} ]+/gu, '').trim().slice(0, 50) || 'story';

/** Everything in a form that outlives the app: sound files and one text file. */
export async function exportVillage(store: Store, v: Village): Promise<Uint8Array> {
  const zip: Zippable = {};
  const lines = [`Stories about ${v.about}`, ''];
  let n = 0;
  for (const q of v.questions) {
    if (!q.clips.length) continue;
    lines.push(`# ${q.text}`, `Asked by ${q.askedBy}`, '');
    for (const c of q.clips) {
      const who = v.people.find((p) => p.id === c.personId);
      const name = `${String(++n).padStart(2, '0')} ${file(who?.name ?? '')} - ${file(c.notes?.title ?? '')}.${ENDING[c.mime] ?? 'audio'}`;
      const audio = await store.readAudio(v.id, c.id);
      if (audio) zip[name] = [new Uint8Array(audio), { level: 0 }];
      lines.push(name, `${who?.name ?? ''}, ${who?.relation ?? ''}, ${c.createdAt.slice(0, 10)}`, `Asked: ${c.prompt}`);
      if (c.notes) {
        lines.push('', c.notes.transcript);
        if (c.notes.english !== c.notes.transcript) lines.push('', `English: ${c.notes.english}`);
      }
      lines.push('');
    }
  }
  lines.push('The text was written by AI and may have mistakes. The recordings are what was really said.');
  zip['stories.txt'] = strToU8(lines.join('\r\n'));
  return zipSync(zip);
}
