import { useEffect, useRef, useState } from 'react';

/** MP4 first, because every phone can play it back. */
const TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
export const MAX_SECONDS = 240;

export interface Recording { blob: Blob; url: string; seconds: number }

/** Browsers inside chat apps often have no microphone at all. */
export function canRecord() {
  return typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
}

export function useRecorder() {
  const [state, setState] = useState<'idle' | 'starting' | 'recording'>('idle');
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const [recording, setRecording] = useState<Recording | null>(null);
  const [problem, setProblem] = useState<'denied' | 'missing' | null>(null);
  const live = useRef<{ stop: () => void; cancel: () => void } | null>(null);

  useEffect(() => () => live.current?.cancel(), []);
  useEffect(() => () => { if (recording) URL.revokeObjectURL(recording.url); }, [recording]);

  async function start() {
    if (live.current || state !== 'idle') return;
    setProblem(null);
    setRecording(null);
    if (!canRecord()) return setProblem('missing');
    setState('starting');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      setState('idle');
      return setProblem((e as Error).name === 'NotFoundError' ? 'missing' : 'denied');
    }
    const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    const recorder = new MediaRecorder(stream, { ...(type && { mimeType: type }), audioBitsPerSecond: 64_000 });
    const chunks: Blob[] = [];
    let wanted = true;
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };

    const context = new AudioContext();
    const meter = context.createAnalyser();
    meter.fftSize = 512;
    context.createMediaStreamSource(stream).connect(meter);
    const samples = new Float32Array(meter.fftSize);
    const began = performance.now();
    const elapsed = () => (performance.now() - began) / 1000;
    const timer = setInterval(() => {
      meter.getFloatTimeDomainData(samples);
      setLevel(Math.min(1, Math.sqrt(samples.reduce((a, x) => a + x * x, 0) / samples.length) * 6));
      setSeconds(elapsed());
      if (elapsed() >= MAX_SECONDS) stop();
    }, 100);

    let lasted = 0;
    recorder.onstop = () => {
      clearInterval(timer);
      stream.getTracks().forEach((t) => t.stop());
      void context.close();
      live.current = null;
      setState('idle');
      setLevel(0);
      if (!wanted) return;
      const blob = new Blob(chunks, { type: (recorder.mimeType || type || 'audio/mp4').split(';')[0] });
      setRecording({ blob, url: URL.createObjectURL(blob), seconds: lasted });
    };
    const stop = () => {
      if (recorder.state === 'inactive') return;
      lasted = elapsed();
      recorder.stop();
    };
    live.current = { stop, cancel: () => { wanted = false; stop(); } };
    setSeconds(0);
    recorder.start(1000);
    setState('recording');
  }

  return {
    state, seconds, level, recording, problem, start,
    stop: () => live.current?.stop(),
    discard: () => setRecording(null),
  };
}
