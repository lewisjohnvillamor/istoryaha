import { useEffect, useRef, useState } from 'react';
import { allClips, type Clip, type Person, type Question, type Village } from '../../shared/types.ts';
import { api } from '../api.ts';
import { Icon } from '../Icon.tsx';
import { Player } from '../Player.tsx';
import { ShareButton } from '../ShareButton.tsx';

interface Props { village: Village; question: Question; reload: () => Promise<unknown> }

/** Everything about one question: the answers, who is being asked, and who could be. */
export function Detail({ village, question: q, reload, onRemoved }: Props & { onRemoved: () => void }) {
  const [view, setView] = useState<'main' | 'who' | 'add' | { send: string }>('main');
  const looking = useRef(false);
  useEffect(() => {
    if (q.looked || looking.current) return;
    looking.current = true;
    api.look(village.id, q.id).then(reload, () => {}).finally(() => { looking.current = false; });
  }, [q.looked, q.id, village.id, reload]);

  const answered = q.clips.length + q.found.length > 0;
  const waiting = q.requests.filter((r) => !r.declinedAt && !q.clips.some((c) => c.personId === r.personId));
  const nameOf = (id: string) => village.people.find((p) => p.id === id)?.name ?? '';
  const free = village.people.filter((p) => !q.requests.some((r) => r.personId === p.id));

  if (typeof view === 'object') {
    const request = q.requests.find((r) => r.personId === view.send);
    if (request) return <Send village={village} name={nameOf(request.personId)} opener={request.opener} url={`${location.origin}/tell/${request.token}`} onBack={() => setView('main')} />;
  }
  if (view === 'add' || (view === 'main' && !village.people.length && q.looked && !answered)) return (
    <>
      <h2>Who could tell you?</h2>
      <p className="box">{q.text}</p>
      <AddPerson village={village} onAdded={async () => { await reload(); setView('who'); }} />
    </>
  );
  if (view === 'who' || (!answered && !waiting.length)) return (
    <>
      <h2>{free.length || !q.looked ? 'Who might know?' : 'Who else might know?'}</h2>
      <p className="box">{q.text}</p>
      {q.requests.filter((r) => r.declinedAt).map((r) => <p className="lead" key={r.personId}>{nameOf(r.personId)} doesn’t know this one.</p>)}
      <Who village={village} question={q} people={free} onAsked={async (p) => { await reload(); setView({ send: p }); }} onAdd={() => setView('add')} />
      {!answered && !waiting.length && (
        <button className="plain delete" onClick={() => api.removeQuestion(village.id, q.id).then(() => { onRemoved(); return reload(); }, () => reload())}>Remove question</button>
      )}
    </>
  );
  return (
    <>
      <h2>{q.text}</h2>
      {answered && <Answers village={village} question={q} />}
      {waiting.length > 0 && (
        <ul className="rows">
          {waiting.map((r) => (
            <li key={r.personId}>
              <Icon name="clock" />
              <div className="text"><strong>{nameOf(r.personId)}</strong><span>Waiting</span></div>
              <button className="plain" onClick={() => setView({ send: r.personId })}>Send again</button>
            </li>
          ))}
        </ul>
      )}
      <button className="main" onClick={() => setView('who')}><Icon name="plus" />Ask someone else</button>
    </>
  );
}

export const PersonLine = ({ name, note }: { name: string; note: string }) => (
  <>
    <span className="initial" aria-hidden="true">{[...name][0]?.toUpperCase()}</span>
    <div className="text"><strong>{name}</strong><span>{note}</span></div>
  </>
);

function Who({ village, question, people, onAsked, onAdd }: { village: Village; question: Question; people: Person[]; onAsked: (personId: string) => Promise<void>; onAdd: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const s = question.suggestion;
  const sorted = [...people].sort((a, b) => Number(b.id === s?.personId) - Number(a.id === s?.personId));
  async function ask(p: Person) {
    setBusy(true);
    setError('');
    try { await api.ask(village.id, question.id, p.id); await onAsked(p.id); } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return (
    <>
      <p className="lead" aria-live="polite" hidden={question.looked && !busy}>{busy ? 'One moment…' : 'Looking through the stories…'}</p>
      {question.looked && people.length > 0 && (
        <ul className="rows">
          {sorted.map((p) => (
            <li key={p.id}>
              <button className={p.id === s?.personId ? 'row likely' : 'row'} disabled={busy} onClick={() => ask(p)} aria-label={`Ask ${p.name}`}>
                <PersonLine name={p.name} note={p.id === s?.personId ? s.reason : p.relation} />
                <Icon name="go" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <button className={people.length ? 'other' : 'main'} onClick={onAdd}><Icon name="plus" />Add someone</button>
    </>
  );
}

export function AddPerson({ village, onAdded }: { village: Village; onAdded: () => Promise<void> }) {
  const [form, setForm] = useState({ name: '', relation: '', language: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const field = (k: keyof typeof form) => ({ value: form[k], required: true, autoComplete: 'off', onChange: (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value }) });
  return (
    <form onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true);
      setError('');
      try { await api.addPerson(village.id, form); await onAdded(); } catch (e) { setError((e as Error).message); setBusy(false); }
    }}>
      <label>Name<input {...field('name')} maxLength={60} /></label>
      <label>Who are they to {village.about}?<input {...field('relation')} maxLength={120} /></label>
      <label>Their language<input {...field('language')} maxLength={40} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="main" disabled={busy}>{busy ? 'One moment…' : 'Add'}</button>
    </form>
  );
}

function Send({ village, name, opener, url, onBack }: { village: Village; name: string; opener: string; url: string; onBack: () => void }) {
  return (
    <>
      <h2>Ask {name}</h2>
      <p className="lead">{name} will see this question.</p>
      <p className="box serif">{opener}</p>
      <div className="buttons">
        <ShareButton label={`Send to ${name}`} text={`${name}, I have a question about ${village.about}. Would you tell me, in your own voice? ${url}`} />
        <a className="other" href={url}>Answer on this phone</a>
      </div>
      <button className="plain" onClick={onBack}>Done</button>
    </>
  );
}

function Answers({ village, question }: { village: Village; question: Question }) {
  const clips = allClips(village);
  const clipOf = (id: string) => clips.find((c) => c.id === id);
  return (
    <>
      {question.found.map((f) => {
        const clip = clipOf(f.clipId);
        return clip && <div className="box" key={f.clipId}><p className="note">Already told</p><Voice village={village} clip={clip} quote={f.quote} /></div>;
      })}
      {question.clips.map((clip) => (
        <div className="box" key={clip.id}>
          <Voice village={village} clip={clip} />
          {village.links.filter((l) => l.a === clip.id || l.b === clip.id).map((l) => {
            const mine = l.a === clip.id, other = clipOf(mine ? l.b : l.a);
            if (!other) return null;
            const name = village.people.find((p) => p.id === other.personId)?.name;
            return (
              <div key={other.id}>
                <p className="note">{name} also remembers: {l.about}</p>
                {/* If both are on this screen already, do not show the player twice. */}
                {!question.clips.includes(other) && <Voice village={village} clip={other} quote={mine ? l.quoteB : l.quoteA} />}
              </div>
            );
          })}
        </div>
      ))}
    </>
  );
}

/** The first sentence or two, to recognise a story by. */
function start(text: string) {
  if (text.length <= 140) return text;
  const cut = text.slice(0, 140);
  return (/^.*[.!?](?=\s)/su.exec(cut)?.[0] ?? cut.replace(/\s+\S*$/, '') + '…');
}

function Voice({ village, clip, quote }: { village: Village; clip: Clip; quote?: string }) {
  const person = village.people.find((p) => p.id === clip.personId);
  const n = clip.notes;
  const line = quote ?? (n?.english && start(n.english));
  return (
    <>
      <strong>{person?.name}</strong>
      <Player src={api.clipUrl(village.id, clip.id)} seconds={clip.seconds} shape={clip.shape} label={person?.name ?? 'this story'} />
      {line && <p className="lead">“{line}”</p>}
      {!quote && n?.transcript && (
        <details><summary>Read</summary>
          <p>{n.transcript}</p>
          {n.english && n.english !== n.transcript && <p lang="en"><b>English:</b> {n.english}</p>}
          <p className="note">Written by AI. It may have mistakes.</p>
        </details>
      )}
    </>
  );
}
