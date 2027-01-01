import { useEffect, useState, type CSSProperties } from 'react';
import type { TellClip, TellView } from '../../shared/types.ts';
import { api, clock } from '../api.ts';
import { Icon } from '../Icon.tsx';
import { Player } from '../Player.tsx';
import { ShareButton } from '../ShareButton.tsx';
import { canRecord, MAX_SECONDS, useRecorder } from '../useRecorder.ts';

type Step = 'hello' | 'answer' | 'next' | 'quiet' | 'thanks' | 'declined';

/**
 * What a parent or aunt sees after tapping a link in a chat. One question, and
 * one main button that is always in the same place. Nothing is sent until they
 * say so.
 */
export function Tell({ token }: { token: string }) {
  const [view, setView] = useState<TellView | null>(null);
  const [clips, setClips] = useState<TellClip[]>([]);
  const [prompt, setPrompt] = useState('');
  const [step, setStep] = useState<Step>('hello');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const rec = useRecorder();

  useEffect(() => {
    api.tell(token).then((v) => {
      setView(v);
      setClips(v.clips);
      setPrompt(v.prompt ?? v.opener);
      setStep(v.declined ? 'declined' : v.clips.length ? (v.prompt ? 'next' : 'thanks') : v.consented ? 'answer' : 'hello');
    }, (e: Error) => setError(e.message));
  }, [token]);
  useEffect(() => { window.scrollTo(0, 0); }, [step]);

  // Do not lose a recording by closing the page too early.
  useEffect(() => {
    if (!rec.recording && rec.state === 'idle') return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [rec.recording, rec.state]);

  if (!view) return <main className="centred">{error ? <p role="alert">{error}</p> : <p>One moment…</p>}</main>;

  async function go(run: () => Promise<Step>) {
    setBusy(true);
    setError('');
    try { setStep(await run()); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  }
  const send = () => go(async () => {
    const r = await api.sendClip(token, rec.recording!.blob, Math.round(rec.recording!.seconds));
    setClips((c) => [...c, r.clip]);
    rec.discard();
    if (r.quiet) return 'quiet';
    if (r.next) setPrompt(r.next);
    return r.next ? 'next' : 'thanks';
  });
  const agree = () => go(async () => { await api.consent(token); return 'answer'; });
  const finish = () => go(async () => { await api.done(token); return 'thanks'; });
  const remove = (id: string, then: Step) => go(async () => {
    await api.deleteClip(token, id);
    const left = clips.filter((c) => c.id !== id);
    setClips(left);
    if (!left.length) setPrompt(view.opener);
    return then;
  });
  const message = error && <p className="error" role="alert">{error}</p>;

  if ((!canRecord() || rec.problem === 'missing') && step !== 'thanks' && step !== 'declined') return <OpenElsewhere question={prompt} />;

  if (step === 'hello') return (
    <main className="tell">
      <p className="lead">{view.askedBy} asks about {view.about}</p>
      <h1>{prompt}</h1>
      <p className="note">Your voice will be recorded. Anyone with the family link can hear it. Google’s AI listens and writes it down. You can delete it any time.</p>
      {message}
      <div className="dock glass">
        <button className="main" disabled={busy} onClick={agree}>OK, I’ll answer</button>
        <button className="other" disabled={busy} onClick={() => go(async () => { await api.decline(token); return 'declined'; })}>I don’t know</button>
      </div>
    </main>
  );

  if (step === 'declined') return (
    <main className="tell">
      <h1>That’s all right.</h1>
      <p className="lead">{view.askedBy} can ask someone else.</p>
      {message}
      <div className="dock glass"><button className="other" disabled={busy} onClick={agree}>I remember something</button></div>
    </main>
  );

  if (step === 'answer') return (
    <main className="tell">
      <h1>{prompt}</h1>
      {rec.problem === 'denied' && <p className="error" role="alert">Please allow the microphone, then tap again.</p>}
      {rec.recording && <Player src={rec.recording.url} seconds={rec.recording.seconds} label="your answer" />}
      {error && <p className="error" role="alert">{error} Your answer is still here.</p>}
      <div className="dock glass">
        {rec.recording ? (
          <>
            <button className="main" onClick={send} disabled={busy}>{busy ? 'Sending…' : `Send to ${view.askedBy}`}</button>
            <button className="other" onClick={rec.discard} disabled={busy}>Try again</button>
          </>
        ) : (
          <div className="talk">
            <button className={rec.state} style={{ '--level': rec.level } as CSSProperties} disabled={rec.state === 'starting'}
              onClick={rec.state === 'recording' ? rec.stop : rec.start} aria-label={rec.state === 'recording' ? 'Stop' : 'Talk'}>
              <Icon name={rec.state === 'recording' ? 'stop' : 'mic'} fill={rec.state === 'recording'} />
            </button>
            <p>{rec.state === 'recording' ? `${clock(rec.seconds)}${rec.seconds > MAX_SECONDS - 30 ? ` of ${clock(MAX_SECONDS)}` : ''}  Tap when done` : 'Tap and talk'}</p>
          </div>
        )}
      </div>
    </main>
  );

  if (step === 'quiet') return (
    <main className="tell">
      <h1>I didn’t hear any words.</h1>
      {message}
      <div className="dock glass">
        <button className="main" disabled={busy} onClick={() => remove(clips.at(-1)!.id, 'answer')}>Try again</button>
        <button className="other" disabled={busy} onClick={finish}>Keep it anyway</button>
      </div>
    </main>
  );

  if (step === 'next') return (
    <main className="tell">
      <p className="lead">Thank you. One more?</p>
      <h1>{prompt}</h1>
      {message}
      <div className="dock glass">
        <button className="main" disabled={busy} onClick={() => setStep('answer')}>Answer</button>
        <button className="other" disabled={busy} onClick={finish}>I’m done</button>
      </div>
    </main>
  );

  return (
    <main className="tell">
      <h1>{clips.length ? `Thank you, ${view.personName}.` : 'Deleted.'}</h1>
      <p className="lead">{clips.length ? `${view.askedBy} can hear you now.` : 'Nothing is kept.'}</p>
      {message}
      <ul className="told">
        {clips.map((c) => (
          <li key={c.id}>
            <p>{c.prompt}</p>
            <Player src={api.tellClipUrl(token, c.id)} seconds={c.seconds} label="your answer" />
            <button className="plain delete" disabled={busy} onClick={() => { if (confirm('Delete this for everyone?')) void remove(c.id, 'thanks'); }}>Delete</button>
          </li>
        ))}
      </ul>
      <div className="dock glass">
        {clips.length ? <ShareButton label={`Tell ${view.askedBy}`} text={`I answered your question about ${view.about}.`} />
          : <button className="main" onClick={() => setStep('answer')}>Answer again</button>}
      </div>
    </main>
  );
}

/** Messenger and similar apps open links in a browser without a microphone. */
function OpenElsewhere({ question }: { question: string }) {
  const [copied, setCopied] = useState(false);
  const browser = /iPhone|iPad/.test(navigator.userAgent) ? 'Safari' : 'Chrome';
  return (
    <main className="tell">
      <p className="lead">{question}</p>
      <h1>To answer, open this in {browser}.</h1>
      <p>Tap ••• above, then “Open in {browser}”. Or copy the link and paste it there.</p>
      <div className="dock glass"><button className="main" onClick={async () => {
        try { await navigator.clipboard.writeText(location.href); setCopied(true); } catch { window.prompt('Copy this link:', location.href); }
      }}>{copied ? 'Copied' : 'Copy link'}</button></div>
    </main>
  );
}
