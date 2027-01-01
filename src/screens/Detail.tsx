import { useEffect, useRef, useState } from 'react';
import { allClips, type Clip, type Person, type Question, type Village } from '../../shared/types.ts';
import { api } from '../api.ts';
import { Icon } from '../Icon.tsx';
import { isLang, translate } from '../../shared/languages.ts';
import { choices, lang, said, t } from '../lang.ts';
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
    if (request) return <Send village={village} person={village.people.find((p) => p.id === request.personId)!} opener={request.opener} onReword={request.consentAt ? undefined : async (text) => { await api.reword(village.id, q.id, request.personId, text); await reload(); }} url={`${location.origin}/tell/${request.token}`} onBack={() => setView('main')} />;
  }
  if (view === 'add' || (view === 'main' && !village.people.length && q.looked && !answered)) return (
    <>
      <h2>{t('Who could tell you?')}</h2>
      <p className="box">{q.text}</p>
      <AddPerson village={village} onAdded={async () => { await reload(); setView('who'); }} />
    </>
  );
  if (view === 'who' || (!answered && !waiting.length)) return (
    <>
      <h2>{free.length || !q.looked ? t('Who might know?') : t('Who else might know?')}</h2>
      <p className="box">{q.text}</p>
      {q.requests.filter((r) => r.declinedAt).map((r) => <p className="lead" key={r.personId}>{t('{name} doesn’t know this one.', { name: nameOf(r.personId) })}</p>)}
      <Who village={village} question={q} people={free} onAsked={async (p) => { await reload(); setView({ send: p }); }} onAdd={() => setView('add')} />
      {!answered && !waiting.length && (
        <button className="plain delete" onClick={() => api.removeQuestion(village.id, q.id).then(() => { onRemoved(); return reload(); }, () => reload())}>{t('Remove question')}</button>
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
              <div className="text"><strong>{nameOf(r.personId)}</strong><span>{t('Waiting')}</span></div>
              <button className="plain" onClick={() => setView({ send: r.personId })}>{t('Send again')}</button>
            </li>
          ))}
        </ul>
      )}
      <button className="main" onClick={() => setView('who')}><Icon name="plus" />{t('Ask someone else')}</button>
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
      <p className="lead" aria-live="polite" hidden={question.looked && !busy}>{busy ? t('One moment…') : t('Looking through the stories…')}</p>
      {question.looked && people.length > 0 && (
        <ul className="rows">
          {sorted.map((p) => (
            <li key={p.id}>
              <button className={p.id === s?.personId ? 'row likely' : 'row'} disabled={busy} onClick={() => ask(p)} aria-label={t('Ask {name}', { name: p.name })}>
                <PersonLine name={p.name} note={p.id === s?.personId ? s.reason : p.relation} />
                <Icon name="go" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="error" role="alert">{said(error)}</p>}
      <button className={people.length ? 'other' : 'main'} onClick={onAdd}><Icon name="plus" />{t('Add someone')}</button>
    </>
  );
}

export function AddPerson({ village, onAdded }: { village: Village; onAdded: () => Promise<void> }) {
  const [form, setForm] = useState({ name: '', relation: '', language: village.language as string });
  const [other, setOther] = useState(false);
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
      <label>{t('Name')}<input {...field('name')} maxLength={60} /></label>
      <label>{t('Who are they to {about}?', { about: village.about })}<input {...field('relation')} maxLength={120} /></label>
      <label>{t('Their language')}
        <select value={other ? '' : form.language} onChange={(e) => { setOther(!e.target.value); setForm({ ...form, language: e.target.value }); }}>
          {choices.map((l) => <option key={l.code} value={l.code}>{l.own}</option>)}
          <option value="">{t('Another language')}</option>
        </select>
      </label>
      {other && <label>{t('Which language?')}<input {...field('language')} maxLength={40} /></label>}
      {error && <p className="error" role="alert">{said(error)}</p>}
      <button className="main" disabled={busy}>{busy ? t('One moment…') : t('Add')}</button>
    </form>
  );
}

function Send({ village, person, opener, onReword, url, onBack }: { village: Village; person: Person; opener: string; onReword?: (text: string) => Promise<void>; url: string; onBack: () => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { name } = person;
  // The message is read by them, so it is in their language.
  const message = translate(isLang(person.language) ? person.language : lang(), '{name}, I have a question about {about}. Would you tell me, in your own voice? {url}', { name, about: village.about, url });
  return (
    <>
      <h2>{t('Ask {name}', { name })}</h2>
      <p className="lead">{t('{name} will see this question.', { name })}</p>
      {draft === null ? (
        <div className="box">
          <p className="serif">{opener}</p>
          {onReword && <button className="plain" onClick={() => setDraft(opener)}>{t('Change the words')}</button>}
        </div>
      ) : (
        <form onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try { await onReword!(draft); setDraft(null); } catch (e) { setError((e as Error).message); }
          setBusy(false);
        }}>
          <label>{t('Your question')}<textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} maxLength={300} required /></label>
          {error && <p className="error" role="alert">{said(error)}</p>}
          <button className="main" disabled={busy}>{busy ? t('One moment…') : t('Save')}</button>
        </form>
      )}
      <div className="buttons" hidden={draft !== null}>
        <ShareButton label={t('Send to {name}', { name })} text={message} />
        <a className="other" href={url}>{t('Answer on this phone')}</a>
      </div>
      <button className="plain" onClick={onBack}>{t('Done')}</button>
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
        return clip && <div className="box" key={f.clipId}><p className="note">{t('Already told')}</p><Voice village={village} clip={clip} quote={f.quote} /></div>;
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
                <p className="note">{t('{name} also remembers: {what}', { name: name ?? '', what: l.about })}</p>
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
  return (/^.*(?:[.!?।](?=\s)|[。！？])/su.exec(cut)?.[0] ?? cut.replace(/\s+\S*$/, '') + '…');
}

function Voice({ village, clip, quote }: { village: Village; clip: Clip; quote?: string }) {
  const person = village.people.find((p) => p.id === clip.personId);
  const n = clip.notes;
  const line = quote ?? (n?.shared && start(n.shared));
  return (
    <>
      <strong>{person?.name}</strong>
      <Player src={api.clipUrl(village.id, clip.id)} seconds={clip.seconds} shape={clip.shape} label={person?.name ?? ''} />
      {line && <p className="lead">“{line}”</p>}
      {!quote && n?.transcript && (
        <details><summary>{t('Read')}</summary>
          <p>{n.transcript}</p>
          {n.shared && n.shared !== n.transcript && <p lang={village.language}><b>{t('Translation')}:</b> {n.shared}</p>}
          <p className="note">{t('Written by AI. It may have mistakes.')}</p>
        </details>
      )}
    </>
  );
}
