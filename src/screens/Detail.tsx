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
  if (view === 'add' || (view === 'main' && !village.people.length && q.looked && !answered)) {
    return <AddPerson village={village} onAdded={async () => { await reload(); setView('who'); }} />;
  }
  if (view === 'who' || (!answered && !waiting.length)) {
    return (
      <>
        {q.requests.filter((r) => r.declinedAt).map((r) => <p key={r.personId}>{nameOf(r.personId)} doesn’t know this one.</p>)}
        <Who village={village} question={q} people={free} onAsked={async (p) => { await reload(); setView({ send: p }); }} onAdd={() => setView('add')} />
        {!answered && !waiting.length && (
          <button className="plain delete" onClick={() => api.removeQuestion(village.id, q.id).then(() => { onRemoved(); return reload(); }, () => reload())}>Remove question</button>
        )}
      </>
    );
  }
  return (
    <>
      {answered && <Answers village={village} question={q} />}
      {waiting.length > 0 && (
        <ul className="names">
          {waiting.map((r) => <li key={r.personId}><strong>Waiting for {nameOf(r.personId)}</strong><button className="plain" onClick={() => setView({ send: r.personId })}>Send again</button></li>)}
        </ul>
      )}
      <button className="other" onClick={() => setView('who')}>Ask someone else too</button>
    </>
  );
}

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
      <p aria-live="polite">{busy ? 'One moment…' : !question.looked ? 'Looking through the stories…' : people.length ? 'Who might know?' : 'Who else could tell you?'}</p>
      {question.looked && (
        <ul className="people">
          {sorted.map((p) => (
            <li key={p.id}>
              <button className={p.id === s?.personId ? 'likely' : ''} disabled={busy} onClick={() => ask(p)} aria-label={`Ask ${p.name}`}>
                <div><strong>{p.name}</strong><span>{p.id === s?.personId ? s.reason : p.relation}</span></div>
                <Icon name="go" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <button className={people.length ? 'plain' : 'main'} onClick={onAdd}>Add someone</button>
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
      <p>Who could tell you?</p>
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
      <p className="lead">{name} will see:</p>
      <p className="said">{opener}</p>
      <ShareButton label={`Send to ${name}`} text={`${name}, I have a question about ${village.about}. Would you tell me, in your own voice? ${url}`} />
      <a className="other" href={url}>Answer on this phone</a>
      <button className="plain" onClick={onBack}>Done</button>
    </>
  );
}

function Answers({ village, question }: { village: Village; question: Question }) {
  const clips = allClips(village);
  const found = question.found.flatMap((f) => { const clip = clips.find((c) => c.id === f.clipId); return clip ? [{ ...f, clip }] : []; });
  return (
    <ol className="answers">
      {found.map((f) => (
        <li key={f.clipId}>
          <p className="lead">Already told</p>
          <Voice village={village} clip={f.clip} quote={f.quote} />
        </li>
      ))}
      {question.clips.map((clip) => (
        <li key={clip.id}>
          <Voice village={village} clip={clip} />
          {village.links.filter((l) => l.a === clip.id || l.b === clip.id).map((l) => {
            const mine = l.a === clip.id;
            const other = clips.find((c) => c.id === (mine ? l.b : l.a));
            if (!other) return null;
            // Both are on this screen already, so do not show the player twice.
            if (question.clips.includes(other)) return <p className="note" key={other.id}>{village.people.find((p) => p.id === other.personId)?.name} also remembers: {l.about}</p>;
            return (
              <div className="same" key={other.id}>
                <p><strong>Also remembers: {l.about}</strong></p>
                <Voice village={village} clip={other} quote={mine ? l.quoteB : l.quoteA} />
              </div>
            );
          })}
        </li>
      ))}
    </ol>
  );
}

function Voice({ village, clip, quote }: { village: Village; clip: Clip; quote?: string }) {
  const person = village.people.find((p) => p.id === clip.personId);
  const n = clip.notes;
  return (
    <>
      <p><strong>{person?.name}</strong>{quote ? `: “${quote}”` : n?.title ? `: ${n.title}` : ''}</p>
      <Player src={api.clipUrl(village.id, clip.id)} seconds={clip.seconds} label={person?.name ?? 'this story'} />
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
