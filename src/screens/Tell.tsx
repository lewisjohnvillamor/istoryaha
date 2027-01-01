import { useEffect, useState, type CSSProperties } from 'react';
import type { Clip, TellView } from '../../shared/types.ts';
import { api, clock } from '../api.ts';
import { Icon } from '../Icon.tsx';
import { Player } from '../Player.tsx';
import { canRecord, MAX_SECONDS, useRecorder } from '../useRecorder.ts';

/**
 * What a parent or aunt sees after tapping a link in a chat. One question, and
 * one main button that is always in the same place. Nothing is sent until they
 * say so.
 */
export function Tell({ token }: { token: string }) {
  const [view, setView] = useState<TellView | null>(null);
  const [clips, setClips] = useState<Clip[]>([]);
  const [prompt, setPrompt] = useState('');
  const [step, setStep] = useState<'hello' | 'answer' | 'next' | 'thanks'>('hello');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const rec = useRecorder();

  useEffect(() => {
    api.tell(token).then((v) => {
      setView(v);
      setClips(v.clips);
      setPrompt(v.opener);
      setStep(v.clips.length ? 'thanks' : v.consented ? 'answer' : 'hello');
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

  async function attempt(run: () => Promise<void>) {
    setError('');
    try { await run(); } catch (e) { setError((e as Error).message); }
  }
  const send = async () => {
    setSending(true);
    await attempt(async () => {
      const { clip, next } = await api.sendClip(token, rec.recording!.blob, Math.round(rec.recording!.seconds), prompt);
      setClips((c) => [...c, clip]);
      rec.discard();
      if (next) setPrompt(next);
      setStep(next ? 'next' : 'thanks');
    });
    setSending(false);
  };

  const noMic = !canRecord() || rec.problem === 'missing';
  const message = error && <p className="error" role="alert">{error}</p>;

  if (noMic && step !== 'thanks') return <OpenElsewhere question={prompt} />;

  if (step === 'hello') return (
    <main className="tell">
      <p className="lead">{view.askerName} asks about {view.about}</p>
      <h1>{view.opener}</h1>
      <p className="note">Your voice will be recorded. Anyone with the family link can hear it. Google’s AI listens and writes it down. You can delete it any time.</p>
      {message}
      <div className="dock glass"><button className="main" onClick={() => attempt(async () => { await api.consent(token); setStep('answer'); })}>OK, I’ll answer</button></div>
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
            <button className="main" onClick={send} disabled={sending}>{sending ? 'Sending…' : `Send to ${view.askerName}`}</button>
            <button className="other" onClick={rec.discard} disabled={sending}>Try again</button>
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

  if (step === 'next') return (
    <main className="tell">
      <p className="lead">Thank you. One more?</p>
      <h1>{prompt}</h1>
      <div className="dock glass">
        <button className="main" onClick={() => setStep('answer')}>Answer</button>
        <button className="other" onClick={() => setStep('thanks')}>I’m done</button>
      </div>
    </main>
  );

  return (
    <main className="tell">
      <h1>{clips.length ? `Thank you, ${view.personName}.` : 'Deleted.'}</h1>
      <p className="lead">{clips.length ? `${view.askerName} can hear you now.` : 'Nothing is kept.'}</p>
      {message}
      <ul className="told">
        {clips.map((c) => (
          <li key={c.id}>
            <p>{c.prompt}</p>
            <Player src={api.tellClipUrl(token, c.id)} seconds={c.seconds} label="your answer" />
            <button className="plain delete" onClick={() => {
              if (confirm('Delete this for everyone?')) void attempt(async () => { await api.deleteClip(token, c.id); setClips((x) => x.filter((y) => y.id !== c.id)); });
            }}>Delete</button>
          </li>
        ))}
      </ul>
      {clips.length === 0 && <div className="dock glass"><button className="main" onClick={() => { setPrompt(view.opener); setStep('answer'); }}>Answer again</button></div>}
    </main>
  );
}

/** Messenger and similar apps open links in a browser without a microphone. */
function OpenElsewhere({ question }: { question: string }) {
  const [copied, setCopied] = useState(false);
  const browser = /iPhone|iPad/.test(navigator.userAgent) ? 'Safari' : 'Chrome';
  const byHand = () => void window.prompt('Copy this link:', location.href);
  return (
    <main className="tell">
      <p className="lead">{question}</p>
      <h1>To answer, open this in {browser}.</h1>
      <p>Tap ••• above, then “Open in {browser}”. Or copy the link and paste it there.</p>
      <div className="dock glass"><button className="main" onClick={() => (navigator.clipboard ? void navigator.clipboard.writeText(location.href).then(() => setCopied(true), byHand) : byHand())}>{copied ? 'Copied' : 'Copy link'}</button></div>
    </main>
  );
}
