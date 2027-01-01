import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { clock } from './api.ts';
import { Icon } from './Icon.tsx';
import { t } from './lang.ts';

let current: HTMLAudioElement | null = null; // one voice at a time

function usePlayer(src: string, label: string) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const a = audio.current;
    return () => { a?.pause(); if (current === a) current = null; };
  }, []);

  function toggle() {
    const a = audio.current!;
    if (!a.paused) return a.pause();
    if (current && current !== a) current.pause();
    current = a;
    a.play().catch((e: Error) => { if (e.name !== 'AbortError') setFailed(true); });
  }
  const button = (
    <>
      <audio ref={audio} src={src} preload="none" onPlay={() => { setPlaying(true); setFailed(false); }}
        onPause={() => setPlaying(false)} onEnded={() => setAt(0)} onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)} />
      <button className="dot play" onClick={toggle} aria-label={t(playing ? 'Pause {what}' : 'Play {what}', { what: label })}><Icon name={playing ? 'pause' : 'play'} /></button>
    </>
  );
  return { button, playing, at, failed };
}

/** Only the round button, for a list. */
export const PlayDot = ({ src, label }: { src: string; label: string }) => usePlayer(src, label).button;

/** The bars show how loud the recording really was. Flat if that is not known. */
export function Wave({ levels, played = 0 }: { levels: number[]; played?: number }) {
  return <div className="wave" aria-hidden="true">{levels.map((h, i) => <i key={i} className={i / levels.length < played ? 'done' : ''} style={{ '--h': h } as CSSProperties} />)}</div>;
}

export function Player({ src, seconds, shape, label }: { src: string; seconds: number; shape: string; label: string }) {
  const p = usePlayer(src, label);
  const levels = shape ? [...shape].map((d) => parseInt(d, 36) / 35) : Array<number>(48).fill(0);
  return (
    <div className="player">
      <div>{p.button}</div>
      <Wave levels={levels} played={seconds ? p.at / seconds : 0} />
      <span>{clock(p.playing || p.at ? p.at : seconds)}</span>
      {p.failed && <p className="error" role="alert">{t('It did not play. Try again.')}</p>}
    </div>
  );
}
