/** Counts events per key inside a moving window of time. Kept in memory. */
export class Limiter {
  private hits = new Map<string, number[]>();
  constructor(private max: number, private windowMs: number, private now: () => number = Date.now) {}

  allow(key: string): boolean {
    const from = this.now() - this.windowMs;
    if (this.hits.size > 5000) for (const [k, t] of this.hits) if (t.at(-1)! < from) this.hits.delete(k);
    const recent = (this.hits.get(key) ?? []).filter((t) => t > from);
    const ok = recent.length < this.max;
    if (ok) recent.push(this.now());
    this.hits.set(key, recent);
    return ok;
  }
}

export function within<T>(ms: number, work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout;
  const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('took too long')), ms); });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/** How long Gemini asks us to wait, in ms, or null if this is another kind of error. */
export function waitAsked(e: unknown): number | null {
  const { status, message = '' } = e as { status?: number; message?: string };
  if (status !== 429 && !message.startsWith('429')) return null;
  const m = /retry in (?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?/.exec(message);
  const ms = m ? (Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0)) * 1000 : 0;
  // Never longer than ten minutes, in case the quota is raised meanwhile.
  return Math.min(600_000, Math.max(20_000, ms));
}

/** The model is overloaded or too slow. Another one may do. */
export function isBusy(e: unknown): boolean {
  const { status, message = '' } = e as { status?: number; message?: string };
  return status === 500 || status === 503 || status === 504 || /^50[034]\b|timed? ?out/i.test(message);
}
