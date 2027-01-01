import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { stateOf, type Person, type Question, type Village } from '../../shared/types.ts';
import { api, remember } from '../api.ts';
import { Scene, Window } from '../art.tsx';
import { Icon } from '../Icon.tsx';
import { Player } from '../Player.tsx';
import { Sheet } from '../Sheet.tsx';

export function VillageScreen({ id }: { id: string }) {
  const [village, setVillage] = useState<Village | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<'ask' | { question: string } | null>(null);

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

  if (!village) return <main className="centred">{error ? <><p role="alert">{error}</p><a className="brand" href="/">Go to the start</a></> : <p>One moment…</p>}</main>;

  const selected = typeof open === 'object' && open ? village.questions.find((q) => q.id === open.question) : undefined;
  const status = (q: Question) => {
    const name = village.people.find((p) => p.id === (q.clips[0]?.personId ?? q.request?.personId))?.name ?? '';
    return { dark: 'Choose who to ask', asked: `Waiting for ${name}`, lit: `${name} answered` }[stateOf(q)];
  };

  return (
    <main className="village">
      <Scene><h1 className="plate glass">{village.about}</h1></Scene>
      {error && <p className="error" role="alert">{error}</p>}
      {village.questions.length === 0 && <p>What would you ask?</p>}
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
      <div className="dock glass"><button className="main" onClick={() => setOpen('ask')}>Ask a question</button></div>

      {open === 'ask' && <AskSheet village={village} onClose={() => setOpen(null)} onAsked={async (q) => { await load(); setOpen({ question: q.id }); }} />}
      {selected && (
        <Sheet key={selected.id} title={selected.text} onClose={() => setOpen(null)}>
          {stateOf(selected) === 'lit' ? <Answer village={village} question={selected} /> : <Choose village={village} question={selected} reload={load} />}
        </Sheet>
      )}
    </main>
  );
}

function AskSheet({ village, onClose, onAsked }: { village: Village; onClose: () => void; onAsked: (q: Question) => Promise<void> }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ideas = [`What made ${village.about} laugh?`, `What did ${village.about} love to cook?`, `When was ${village.about} brave?`];

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try { await onAsked(await api.addQuestion(village.id, text)); } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return (
    <Sheet title="Your question" onClose={onClose}>
      <form onSubmit={submit}>
        <textarea aria-label="Your question" value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={300} required />
        {!text && <div className="ideas">{ideas.map((i) => <button type="button" key={i} onClick={() => setText(i)}>{i}</button>)}</div>}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="main" disabled={busy}>{busy ? 'One moment…' : 'Next'}</button>
      </form>
    </Sheet>
  );
}

/** Who should be asked, and the link to send them. */
function Choose({ village, question, reload }: { village: Village; question: Question; reload: () => Promise<unknown> }) {
  const [adding, setAdding] = useState(village.people.length === 0);
  const [changing, setChanging] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const { request, suggestion } = question;

  async function think() {
    setThinking(true);
    await api.suggest(village.id, question.id).then(reload, () => {});
    setThinking(false);
  }
  // With one person there is nothing to choose between.
  const shouldThink = !request && !suggestion && village.people.length > 1;
  useEffect(() => { if (shouldThink) void think(); }, [shouldThink, village.people.length]); // eslint-disable-line

  async function ask(p: Person) {
    setBusy(p.id);
    setError('');
    try {
      await api.ask(village.id, question.id, p.id);
      await reload();
      setChanging(false);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy('');
  }

  if (request && !changing) {
    const person = village.people.find((p) => p.id === request.personId)!;
    return <Share village={village} person={person} opener={request.opener} url={`${location.origin}/tell/${request.token}`} onChange={() => setChanging(true)} />;
  }
  if (adding) return <AddPerson village={village} onAdded={async () => { await reload(); setAdding(false); }} />;

  const people = [...village.people].sort((a, b) => Number(b.id === suggestion?.personId) - Number(a.id === suggestion?.personId));
  return (
    <>
      <p aria-live="polite">{busy ? 'One moment…' : thinking ? 'Thinking who might know…' : 'Who might know?'}</p>
      <ul className="people">
        {people.map((p) => {
          const likely = p.id === suggestion?.personId;
          return (
            <li key={p.id}>
              <button className={likely ? 'likely' : ''} disabled={!!busy} onClick={() => ask(p)} aria-label={`Ask ${p.name}`}>
                <div><strong>{p.name}</strong><span>{likely ? suggestion.reason : p.relation}</span></div>
                <Icon name="go" />
              </button>
            </li>
          );
        })}
      </ul>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="plain" onClick={() => setAdding(true)}>Add someone</button>
    </>
  );
}

function AddPerson({ village, onAdded }: { village: Village; onAdded: () => Promise<void> }) {
  const [form, setForm] = useState({ name: '', relation: '', language: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const field = (k: keyof typeof form) => ({ value: form[k], required: true, onChange: (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value }) });
  return (
    <form onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true);
      setError('');
      try { await api.addPerson(village.id, form); await onAdded(); } catch (e) { setError((e as Error).message); setBusy(false); }
    }}>
      <p>Who could tell you?</p>
      <label>Name<input {...field('name')} maxLength={60} autoComplete="off" /></label>
      <label>Who are they to {village.about}?<input {...field('relation')} maxLength={120} autoComplete="off" /></label>
      <label>Their language<input {...field('language')} maxLength={40} autoComplete="off" /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="main" disabled={busy}>{busy ? 'One moment…' : 'Add'}</button>
    </form>
  );
}

function Share({ village, person, opener, url, onChange }: { village: Village; person: Person; opener: string; url: string; onChange: () => void }) {
  const [copied, setCopied] = useState(false);
  const text = `${person.name}, I have a question about ${village.about}. Would you tell me, in your own voice? ${url}`;
  async function copy() {
    await navigator.clipboard.writeText(text).then(() => setCopied(true), () => window.prompt('Copy this message:', text));
  }
  async function share() {
    if (!navigator.share) return copy();
    await navigator.share({ text }).catch((e: Error) => { if (e.name !== 'AbortError') void copy(); });
  }
  return (
    <>
      <p className="lead">{person.name} will see:</p>
      <p className="said">{opener}</p>
      <button className="main" onClick={share}>{copied ? 'Copied. Paste it in a chat' : `Send to ${person.name}`}</button>
      <button className="plain" onClick={onChange}>Ask someone else</button>
    </>
  );
}

function Answer({ village, question }: { village: Village; question: Question }) {
  return (
    <ol className="answers">
      {question.clips.map((clip) => {
        const person = village.people.find((p) => p.id === clip.personId);
        const n = clip.notes;
        return (
          <li key={clip.id}>
            <p className="lead">{person?.name}{n?.title ? `: ${n.title}` : ''}</p>
            <Player src={api.clipUrl(village.id, clip.id)} seconds={clip.seconds} label={person?.name ?? 'this story'} />
            {n?.transcript && (
              <details><summary>Read</summary>
                <p>{n.transcript}</p>
                {n.english && n.english !== n.transcript && <p lang="en"><b>English:</b> {n.english}</p>}
                <p className="note">Written by AI. It may have mistakes.</p>
              </details>
            )}
          </li>
        );
      })}
    </ol>
  );
}
