import { useEffect, useState, type ReactNode } from 'react';
import type { TellClip, TellView } from '../../shared/types.ts';
import { api, clock } from '../api.ts';
import { Cottage, Loading } from '../art.tsx';
import { Icon } from '../Icon.tsx';
import { said, setLang, t } from '../lang.ts';
import { Player, Wave } from '../Player.tsx';
import { ShareButton } from '../ShareButton.tsx';
import { Top } from '../Top.tsx';
import { BARS, canRecord, MAX_SECONDS, useRecorder } from '../useRecorder.ts';

type Step = 'hello' | 'answer' | 'next' | 'quiet' | 'thanks' | 'declined';

/**
 * What a parent or aunt sees after tapping a link in a chat. One question, and
 * one main button. Nothing is sent until they say so.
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
      if (v.language) setLang(v.language, false);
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

  if (!view) return error ? <main className="centred"><Cottage /><p role="alert">{said(error)}</p></main> : <Loading />;

  async function go(run: () => Promise<Step>) {
    setBusy(true);
    setError('');
    try { setStep(await run()); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  }
  const send = () => go(async () => {
    const r = await api.sendClip(token, rec.recording!.blob, Math.round(rec.recording!.seconds), rec.recording!.shape);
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
  const message = error && <p className="error" role="alert">{said(error)}</p>;
  const asks = <p className="lead">{t('{name} asks about {about}', { name: view.askedBy, about: view.about })}</p>;
  const decline = () => go(async () => { await api.decline(token); return 'declined'; });

  if ((!canRecord() || rec.problem === 'missing') && step !== 'thanks' && step !== 'declined') return <OpenElsewhere question={prompt} />;

  if (step === 'hello') return (
    <Page>
      <div>{asks}<h1>{prompt}</h1></div>
      <p className="note">{t('Your voice will be recorded. Anyone with the family link can hear it. Google’s AI listens and writes it down. You can delete it any time.')}</p>
      {message}
      <div className="buttons">
        <button className="main" disabled={busy} onClick={agree}>{t('OK, I’ll answer')}</button>
        <button className="other" disabled={busy} onClick={decline}>{t('I don’t know')}</button>
      </div>
    </Page>
  );

  if (step === 'declined') return (
    <Page>
      <h1>{t('That’s all right.')}</h1>
      <p className="lead">{t('{name} can ask someone else.', { name: view.askedBy })}</p>
      {message}
      <div className="buttons"><button className="other" disabled={busy} onClick={agree}>{t('I remember something')}</button></div>
    </Page>
  );

  if (step === 'answer' && rec.recording) return (
    <Page>
      <div>{asks}<h1>{prompt}</h1></div>
      <div className="box"><strong>{t('Your recording')}</strong><Player src={rec.recording.url} seconds={rec.recording.seconds} shape={rec.recording.shape} label={t('your answer')} /></div>
      {error && <p className="error" role="alert">{said(error)} {t('Your answer is still here.')}</p>}
      <div className="buttons">
        <button className="main" onClick={send} disabled={busy}><Icon name="send" />{busy ? t('Sending…') : t('Send to {name}', { name: view.askedBy })}</button>
        <button className="other" onClick={rec.discard} disabled={busy}>{t('Try again')}</button>
      </div>
    </Page>
  );

  if (step === 'answer') return (
    <Page>
      <div>{asks}<h1>{prompt}</h1></div>
      {rec.problem === 'denied' && <p className="error" role="alert">{t('Please allow the microphone, then tap again.')}</p>}
      {message}
      <div className="talk">
        {rec.state === 'recording' && <Wave levels={[...Array<number>(Math.max(0, BARS - rec.wave.length)).fill(0), ...rec.wave]} />}
        <button className={`dot ${rec.state}`} disabled={rec.state === 'starting'} onClick={rec.state === 'recording' ? rec.stop : rec.start} aria-label={rec.state === 'recording' ? t('Stop') : t('Talk')}>
          <Icon name={rec.state === 'recording' ? 'stop' : 'mic'} />
        </button>
        <p className="serif">{rec.state === 'recording' ? `${rec.seconds > MAX_SECONDS - 30 ? t('{time} of {max}', { time: clock(rec.seconds), max: clock(MAX_SECONDS) }) : clock(rec.seconds)} · ${t('Tap when done')}` : t('Tap and talk')}</p>
        {rec.state === 'idle' && <button className="plain" disabled={busy} onClick={clips.length ? finish : decline}>{t('Skip this question')}</button>}
      </div>
    </Page>
  );

  if (step === 'quiet') return (
    <Page>
      <h1>{t('I didn’t hear any words.')}</h1>
      {message}
      <div className="buttons">
        <button className="main" disabled={busy} onClick={() => remove(clips.at(-1)!.id, 'answer')}><Icon name="mic" />{t('Try again')}</button>
        <button className="other" disabled={busy} onClick={finish}>{t('Keep it anyway')}</button>
      </div>
    </Page>
  );

  if (step === 'next') return (
    <Page>
      <div><p className="lead">{t('Thank you, {name}. One more?', { name: view.personName })}</p><h1>{prompt}</h1></div>
      {message}
      <div className="buttons">
        <button className="main" disabled={busy} onClick={() => setStep('answer')}><Icon name="mic" />{t('Answer')}</button>
        <button className="other" disabled={busy} onClick={finish}>{t('I’m done')}</button>
      </div>
    </Page>
  );

  return (
    <Page>
      <h1>{clips.length ? t('Thank you, {name}.', { name: view.personName }) : t('Deleted.')}</h1>
      <p className="lead">{clips.length ? t('{name} can hear you now.', { name: view.askedBy }) : t('Nothing is kept.')}</p>
      {message}
      {clips.map((c) => (
        <div className="box" key={c.id}>
          <strong>{c.prompt}</strong>
          <Player src={api.tellClipUrl(token, c.id)} seconds={c.seconds} shape={c.shape} label={t('your answer')} />
          <button className="plain delete" disabled={busy} onClick={() => { if (confirm(t('Delete this for everyone?'))) void remove(c.id, 'thanks'); }}>{t('Delete recording')}</button>
        </div>
      ))}
      <div className="buttons">
        {clips.length ? <ShareButton label={t('Tell {name}', { name: view.askedBy })} text={t('I answered your question about {about}.', { about: view.about })} />
          : <button className="main" onClick={() => setStep('answer')}>{t('Answer again')}</button>}
      </div>
    </Page>
  );
}

const Page = ({ children }: { children: ReactNode }) => (
  <main className="tell"><Top /><div className="body"><Cottage />{children}</div></main>
);

/** Messenger and similar apps open links in a browser without a microphone. */
function OpenElsewhere({ question }: { question: string }) {
  const [copied, setCopied] = useState(false);
  const browser = /iPhone|iPad/.test(navigator.userAgent) ? 'Safari' : 'Chrome';
  return (
    <Page>
      <p className="lead">{question}</p>
      <h1>{t('To answer, open this in {browser}.', { browser })}</h1>
      <p>{t('Tap ••• above, then “Open in {browser}”. Or copy the link and paste it there.', { browser })}</p>
      <div className="buttons"><button className="main" onClick={async () => {
        try { await navigator.clipboard.writeText(location.href); setCopied(true); } catch { window.prompt(t('Copy this link:'), location.href); }
      }}><Icon name="link" />{copied ? t('Copied') : t('Copy link')}</button></div>
    </Page>
  );
}
