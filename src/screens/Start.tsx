import { useState, type FormEvent } from 'react';
import { api, remember, remembered } from '../api.ts';
import { Scene } from '../art.tsx';

export function Start() {
  const [about, setAbout] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mine = remembered();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const v = await api.createVillage(about, name);
      remember(v);
      location.assign(`/v/${v.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="start">
      <Scene><p className="plate glass brand">Istoryaha</p></Scene>
      <h1>Who do you wish you knew better?</h1>
      {mine.length > 0 && <nav className="mine" aria-label="Your family">{mine.map((v) => <a key={v.id} href={`/v/${v.id}`}>{v.about}</a>)}</nav>}
      <form onSubmit={submit}>
        <label>Their name<input value={about} onChange={(e) => setAbout(e.target.value)} maxLength={60} required autoComplete="off" /></label>
        <label>Your name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required autoComplete="given-name" /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="dock glass"><button className="main" disabled={busy}>{busy ? 'One moment…' : 'Start'}</button></div>
      </form>
    </main>
  );
}
