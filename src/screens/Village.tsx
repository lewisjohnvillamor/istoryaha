import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { allClips, stateOf, type Question, type Village } from '../../shared/types.ts';
import { api, forget, myName, remember, setMyName, villages } from '../api.ts';
import { Scene, Window } from '../art.tsx';
import { ShareButton } from '../ShareButton.tsx';
import { Sheet } from '../Sheet.tsx';
import { AddPerson, Detail } from './Detail.tsx';

export function VillageScreen({ id }: { id: string }) {
  const [village, setVillage] = useState<Village | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<'ask' | 'family' | { question: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const v = await api.village(id);
      setVillage(v);
      setError('');
      return v;
    } catch (e) {
      setError((e as Error).message);
      return null;
    }
  }, [id]);

  useEffect(() => {
    void load().then((v) => v && remember(v));
    // Look for new answers while the page is on screen.
    const timer = setInterval(() => { if (!document.hidden) void load(); }, 6000);
    return () => clearInterval(timer);
  }, [load]);

  // Let Gemini compare new recordings with the old ones. Once per new recording.
  const clips = village ? allClips(village) : [];
  const due = clips.some((c) => !c.woven && c.failures < 3) ? clips.length : 0;
  const caughtUp = useRef(0);
  useEffect(() => {
    if (!due || caughtUp.current === due) return;
    caughtUp.current = due;
    void (async () => {
      try { while ((await api.catchUp(id)).more); await load(); } catch { /* next time */ }
    })();
  }, [due, id, load]);

  if (!village) return <main className="centred">{error ? <><p role="alert">{error}</p><a className="brand" href="/">Go to the start</a></> : <p>One moment…</p>}</main>;

  const nameOf = (p?: string) => village.people.find((x) => x.id === p)?.name ?? '';
  const names = (all: string[]) => (all.length > 2 ? `${all.length} people` : all.join(' and '));
  const status = (q: Question) => {
    const voices = [...new Set([...q.clips.map((c) => c.personId), ...q.found.map((f) => clips.find((c) => c.id === f.clipId)?.personId)])].map(nameOf);
    if (voices.length) return `${names(voices)} answered`;
    const waiting = q.requests.filter((r) => !r.declinedAt).map((r) => nameOf(r.personId));
    return waiting.length ? `Waiting for ${names(waiting)}` : 'Choose who to ask';
  };
  const selected = open && typeof open === 'object' ? village.questions.find((q) => q.id === open.question) : undefined;
  const close = () => setOpen(null);

  return (
    <main className="split village">
      <Scene><h1 className="plate glass">{village.about}</h1></Scene>
      <section>
        {error && <p className="error" role="alert">{error}</p>}
        {village.questions.length === 0 && <h2>What would you ask?</h2>}
        <ul className="cards">
          {[...village.questions].reverse().map((q) => (
            <li key={q.id}>
              <button className={`card ${stateOf(q)}`} onClick={() => setOpen({ question: q.id })}>
                <Window id={q.id} lit={stateOf(q) === 'lit'} />
                <div><strong>{q.text}</strong><span>{status(q)}</span></div>
              </button>
            </li>
          ))}
        </ul>
        <div className="dock glass">
          <button className="main" onClick={() => setOpen('ask')}>Ask a question</button>
          {village.questions.length > 0 && <button className="other" onClick={() => setOpen('family')}>Family</button>}
        </div>
      </section>

      {open === 'ask' && <AskSheet village={village} onClose={close} onAsked={async (q) => { await load(); setOpen({ question: q.id }); }} />}
      {open === 'family' && <FamilySheet village={village} onClose={close} reload={load} />}
      {selected && <Sheet key={selected.id} title={selected.text} onClose={close}><Detail village={village} question={selected} reload={load} onRemoved={close} /></Sheet>}
    </main>
  );
}

function AskSheet({ village, onClose, onAsked }: { village: Village; onClose: () => void; onAsked: (q: Question) => Promise<void> }) {
  const [text, setText] = useState('');
  const [known] = useState(myName);
  const [name, setName] = useState(known);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const asked = new Set(village.questions.map((q) => q.text));
  // Questions that grew out of real stories come first.
  const ideas = [...village.wonders.map((w) => w.question), ...[`What made ${village.about} laugh?`, `What did ${village.about} love to cook?`, `When was ${village.about} brave?`]]
    .filter((i) => !asked.has(i)).slice(0, 3);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const q = await api.addQuestion(village.id, text, name);
      setMyName(name);
      await onAsked(q);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return (
    <Sheet title="Your question" onClose={onClose}>
      <form onSubmit={submit}>
        <textarea aria-label="Your question" value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={300} required />
        {!text && ideas.length > 0 && <div className="ideas">{ideas.map((i) => <button type="button" key={i} onClick={() => setText(i)}>{i}</button>)}</div>}
        {!known && <label>Your name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required autoComplete="given-name" /></label>}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="main" disabled={busy}>{busy ? 'One moment…' : 'Next'}</button>
      </form>
    </Sheet>
  );
}

function FamilySheet({ village, onClose, reload }: { village: Village; onClose: () => void; reload: () => Promise<unknown> }) {
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const ownerKey = villages().find((v) => v.id === village.id)?.ownerKey;
  if (adding) return <Sheet title="Who knew them?" onClose={onClose}><AddPerson village={village} onAdded={async () => { await reload(); setAdding(false); }} /></Sheet>;
  return (
    <Sheet title="Family" onClose={onClose}>
      <ShareButton label="Invite family to ask" text={`Come and ask about ${village.about}, and hear the answers: ${location.origin}/v/${village.id}`} />
      <p className="note">Anyone with this link can ask and hear everything.</p>
      {village.people.length > 0 && <ul className="names">{village.people.map((p) => <li key={p.id}><strong>{p.name}</strong><span>{p.relation}</span></li>)}</ul>}
      <button className="plain" onClick={() => setAdding(true)}>Add someone who can answer</button>
      {allClips(village).length > 0 && <a className="plain" href={api.copyUrl(village.id)} download>Save a copy of everything</a>}
      {error && <p className="error" role="alert">{error}</p>}
      {ownerKey && (
        <button className="plain delete" onClick={async () => {
          if (!confirm(`Delete everything about ${village.about}, with every recording, for the whole family? This cannot be undone.`)) return;
          try { await api.deleteVillage(village.id, ownerKey); forget(village.id); location.assign('/'); } catch (e) { setError((e as Error).message); }
        }}>Delete everything</button>
      )}
    </Sheet>
  );
}
