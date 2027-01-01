import { useState, type FormEvent } from 'react';
import { api, myName, remember, setMyName, villages } from '../api.ts';
import { Scene } from '../art.tsx';
import { Icon } from '../Icon.tsx';
import { lang, said, t } from '../lang.ts';
import { Top } from '../Top.tsx';

export function Start() {
  const [about, setAbout] = useState('');
  const [name, setName] = useState(myName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mine = villages();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const v = await api.createVillage(about, lang());
      remember(v);
      setMyName(name);
      location.assign(`/v/${v.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="start">
      <Top />
      <div className="split">
        <Scene />
        <section className="body">
          <h1>{t('Who do you wish you knew better?')}</h1>
          <p className="lead">{t('Ask a question. Hear the people who loved them answer, in their own voices.')}</p>
          {mine.length > 0 && (
            <ul className="rows" aria-label={t('Your people')}>
              {mine.map((v) => <li key={v.id}><a className="row" href={`/v/${v.id}`}><strong className="text">{t('{about}’s stories', { about: v.about })}</strong><Icon name="go" /></a></li>)}
            </ul>
          )}
          <form onSubmit={submit}>
            <label>{t('Their name')}<input value={about} onChange={(e) => setAbout(e.target.value)} maxLength={60} required autoComplete="off" /></label>
            <label>{t('Your name')}<input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required autoComplete="given-name" /></label>
            {error && <p className="error" role="alert">{said(error)}</p>}
            <button className="main" disabled={busy}>{busy ? t('One moment…') : t('Start')}</button>
          </form>
        </section>
      </div>
    </main>
  );
}
