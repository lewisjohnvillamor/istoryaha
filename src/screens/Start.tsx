import { useState, type FormEvent } from 'react';
import { api, myName, remember, setMyName, villages } from '../api.ts';
import { Scene } from '../art.tsx';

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
      const v = await api.createVillage(about);
      remember(v);
      setMyName(name);
      location.assign(`/v/${v.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="split start">
      <Scene><p className="plate glass brand">Istoryaha</p></Scene>
      <section>
        <h1>Who do you wish you knew better?</h1>
        <p className="lead">Ask. The people who loved them answer, in their own voices.</p>
        {mine.length > 0 && <nav className="mine" aria-label="Your people">{mine.map((v) => <a key={v.id} href={`/v/${v.id}`}>{v.about}</a>)}</nav>}
        <form onSubmit={submit}>
          <label>Their name<input value={about} onChange={(e) => setAbout(e.target.value)} maxLength={60} required autoComplete="off" /></label>
          <label>Your name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required autoComplete="given-name" /></label>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="dock glass"><button className="main" disabled={busy}>{busy ? 'One moment…' : 'Start'}</button></div>
        </form>
      </section>
    </main>
  );
}
