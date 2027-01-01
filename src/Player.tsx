import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { clock } from './api.ts';
import { Icon } from './Icon.tsx';

let current: HTMLAudioElement | null = null; // one voice at a time

export function Player({ src, seconds, label }: { src: string; seconds: number; label: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const a = audio.current;
    return () => { if (current === a) current = null; };
  }, []);

  function toggle() {
    const a = audio.current!;
    if (!a.paused) return a.pause();
    if (current && current !== a) current.pause();
    current = a;
    a.play().catch(() => setFailed(true));
  }

  return (
    <div className="player">
      <audio ref={audio} src={src} preload="metadata" onPlay={() => { setPlaying(true); setFailed(false); }}
        onPause={() => setPlaying(false)} onEnded={() => setAt(0)} onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)} />
      <button onClick={toggle} aria-label={`${playing ? 'Pause' : 'Play'} ${label}`}><Icon name={playing ? 'pause' : 'play'} /></button>
      <i aria-hidden="true" style={{ '--played': `${seconds ? Math.min(100, (at / seconds) * 100) : 0}%` } as CSSProperties} />
      <span>{clock(playing || at ? at : seconds)}</span>
      {failed && <p className="error" role="alert">It did not play. Try again.</p>}
    </div>
  );
}
