import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { allClips, stateOf, type Question, type Village } from '../../shared/types.ts';
import { api, forget, myName, remember, setMyName, villages } from '../api.ts';
import { Cottage, Loading, Scene, Window } from '../art.tsx';
import { Icon } from '../Icon.tsx';
import { said, t } from '../lang.ts';
import { PlayDot } from '../Player.tsx';
import { ShareButton } from '../ShareButton.tsx';
import { BackLink, Reader, Sheet } from '../Sheet.tsx';
import { Top } from '../Top.tsx';
import { AddPerson, Detail, PersonLine } from './Detail.tsx';

export function VillageScreen({ id }: { id: string }) {
  const [village, setVillage] = useState<Village | null>(null);
  const [error, setError] = useState('');
  const { at, go, back } = useOpen();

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
  const [again, setAgain] = useState(0);
  useEffect(() => {
    if (!due || caughtUp.current === due) return;
    caughtUp.current = due;
    void (async () => {
      try { while ((await api.catchUp(id)).more); await load(); } catch { /* next time */ }
      // If some are still waiting, Gemini may be busy or out of quota. Try once a minute.
      setTimeout(() => { caughtUp.current = 0; setAgain((n) => n + 1); }, 60_000);
    })();
  }, [due, again, id, load]);

  if (!village) return error
    ? <main className="centred"><Cottage /><p role="alert">{said(error)}</p><a className="other" href="/">{t('Go to the start')}</a></main>
    : <Loading />;

  const { about, questions } = village;
  const nameOf = (p?: string) => village.people.find((x) => x.id === p)?.name ?? '';
  const voiceOf = (q: Question) => q.clips[0] ?? clips.find((c) => c.id === q.found[0]?.clipId);
  const names = (all: string[]) => (all.length > 2 ? t('{n} people', { n: all.length }) : all.length === 2 ? t('{a} and {b}', { a: all[0]!, b: all[1]! }) : all[0] ?? '');
  const status = (q: Question) => {
    const voices = [...new Set([...q.clips.map((c) => c.personId), ...q.found.map((f) => clips.find((c) => c.id === f.clipId)?.personId)])].map(nameOf);
    if (voices.length) return t('Answered: {names}', { names: names(voices) });
    const waiting = q.requests.filter((r) => !r.declinedAt).map((r) => nameOf(r.personId));
    return waiting.length ? t('Waiting for {names}', { names: names(waiting) }) : t('Choose who to ask');
  };
  const selected = questions.find((q) => at === `q/${q.id}`);
  const family = at === 'family';

  return (
    <main className={family ? 'village family' : 'village'}>
      <Top>
        <button className="plain wide" onClick={() => go('family')}><Icon name="family" />{t('Family')}</button>
      </Top>
      {family ? (
        <Reader bar={<BackLink about={about} onClick={back} />}><Family village={village} reload={load} /></Reader>
      ) : (
        <>
          <Scene />
          <section className="body stories">
            <div className="line">
              <div>
                <h1>{t('{about}’s stories', { about })}</h1>
                {questions.length > 0 && <p className="note">{t('Questions: {n}', { n: questions.length })}{clips.length > 0 && ` · ${t('Voices: {n}', { n: new Set(clips.map((c) => c.personId)).size })}`}</p>}
              </div>
              <button className="main" onClick={() => go('ask')}><Icon name="plus" />{t('Ask a question')}</button>
            </div>
            {error && <p className="error" role="alert">{said(error)}</p>}
            {questions.length > 0 && (
              <ul className="rows">
                {[...questions].reverse().map((q) => {
                  const lit = stateOf(q) === 'lit', voice = voiceOf(q);
                  return (
                    <li key={q.id} className={lit ? 'lit' : ''}>
                      <button className="row" onClick={() => go(`q/${q.id}`)}>
                        <Window id={q.id} lit={lit} />
                        <div className="text"><strong className="serif">{q.text}</strong><span>{status(q)}</span></div>
                      </button>
                      {voice ? <PlayDot src={api.clipUrl(id, voice.id)} label={t('the answer to {question}', { question: q.text })} />
                        : stateOf(q) === 'asked' && <div className="waiting"><Icon name="clock" /></div>}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}
      <nav className="tabs phone">
        <button aria-current={family ? undefined : 'page'} onClick={() => family && back()}><Icon name="stories" />{t('Stories')}</button>
        <button aria-current={family ? 'page' : undefined} onClick={() => family || go('family')}><Icon name="family" />{t('Family')}</button>
      </nav>

      {at === 'ask' && <AskSheet village={village} onClose={back} onAsked={async (q) => { await load(); go(`q/${q.id}`); }} />}
      {selected && <Sheet key={selected.id} about={about} label={selected.text} onClose={back}><Detail village={village} question={selected} reload={load} onRemoved={back} /></Sheet>}
    </main>
  );
}

/**
 * Keeps what is open in the address, so that the phone's back button closes it
 * instead of leaving the page. Never more than one step deep.
 */
function useOpen() {
  const read = () => location.hash.slice(1);
  const [at, setAt] = useState(read);
  useEffect(() => {
    const follow = () => setAt(read());
    addEventListener('popstate', follow);
    return () => removeEventListener('popstate', follow);
  }, []);
  const go = (to: string) => {
    if (read()) history.replaceState(history.state, '', `#${to}`);
    else history.pushState({ opened: true }, '', `#${to}`);
    setAt(to);
    scrollTo(0, 0);
  };
  const back = () => {
    if (!read()) return;
    if (history.state?.opened) return history.back();
    history.replaceState(null, '', location.pathname); // came here by a link to it
    setAt('');
  };
  return { at, go, back };
}

function AskSheet({ village, onClose, onAsked }: { village: Village; onClose: () => void; onAsked: (q: Question) => Promise<void> }) {
  const [text, setText] = useState('');
  const [known] = useState(myName);
  const [name, setName] = useState(known);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const asked = new Set(village.questions.map((q) => q.text));
  // Questions that grew out of real stories come first.
  const ideas = [...village.wonders.map((w) => w.question), ...(['What made {about} laugh?', 'What did {about} love to cook?', 'When was {about} brave?'] as const).map((i) => t(i, { about: village.about }))]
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
    <Sheet about={village.about} label={t('Ask a question')} onClose={onClose}>
      <h2>{t('What would you like to know about {about}?', { about: village.about })}</h2>
      <form onSubmit={submit}>
        <label>{t('Your question')}<textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={300} required /></label>
        {!known && <label>{t('Your name')}<input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required autoComplete="given-name" /></label>}
        {error && <p className="error" role="alert">{said(error)}</p>}
        <button className="main" disabled={busy}>{busy ? t('One moment…') : t('Choose who to ask')}</button>
      </form>
      {!text && ideas.length > 0 && <ul className="rows" aria-label={t('Ideas')}>{ideas.map((i) => <li key={i}><button className="row" onClick={() => setText(i)}><strong className="text">{i}</strong><Icon name="go" /></button></li>)}</ul>}
    </Sheet>
  );
}

function Family({ village, reload }: { village: Village; reload: () => Promise<unknown> }) {
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const ownerKey = villages().find((v) => v.id === village.id)?.ownerKey;
  if (adding) return (
    <>
      <h1>{t('Who knew {about}?', { about: village.about })}</h1>
      <AddPerson village={village} onAdded={async () => { await reload(); setAdding(false); }} />
      <button className="plain" onClick={() => setAdding(false)}>{t('Cancel')}</button>
    </>
  );
  return (
    <>
      <h1>{t('{about}’s family', { about: village.about })}</h1>
      <p className="lead">{t('Anyone with the family link can ask questions and hear all the answers.')}</p>
      <ShareButton icon="link" label={t('Invite family to ask')} text={t('Come and ask about {about}, and hear the answers: {url}', { about: village.about, url: `${location.origin}/v/${village.id}` })} />
      {village.people.length > 0 && <ul className="rows">{village.people.map((p) => <li key={p.id}><PersonLine name={p.name} note={p.relation} /></li>)}</ul>}
      <button className="other" onClick={() => setAdding(true)}><Icon name="plus" />{t('Add someone who can answer')}</button>
      {allClips(village).length > 0 && <a className="plain" href={api.copyUrl(village.id)} download><Icon name="download" />{t('Save a copy of everything')}</a>}
      {error && <p className="error" role="alert">{said(error)}</p>}
      {ownerKey && (
        <button className="plain delete" onClick={async () => {
          if (!confirm(t('Delete everything about {about}, with every recording, for the whole family? This cannot be undone.', { about: village.about }))) return;
          try { await api.deleteVillage(village.id, ownerKey); forget(village.id); location.assign('/'); } catch (e) { setError((e as Error).message); }
        }}>{t('Delete everything')}</button>
      )}
    </>
  );
}
