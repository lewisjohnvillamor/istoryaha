import type { Lang } from './languages.ts';

/** A village is everything a family remembers about one person. */
export interface Village {
  id: string;
  about: string;
  /** What everybody in this family can read. Stories are translated into it. */
  language: Lang;
  createdAt: string;
  people: Person[];
  questions: Question[];
  /** Two recordings that remember the same thing. */
  links: Link[];
  /** Questions that grew out of something somebody said. */
  wonders: Wonder[];
}

/** Someone who knew the person and might answer. */
export interface Person {
  id: string;
  name: string;
  /** How they are connected, for example "her eldest son". */
  relation: string;
  /** The language they tell stories in: one of our codes, or a name. */
  language: string;
}

/** Dark: nobody has the question. Asked: someone does. Lit: there is a voice to hear. */
export type WindowState = 'dark' | 'asked' | 'lit';

export interface Question {
  id: string;
  text: string;
  askedBy: string;
  createdAt: string;
  /** Null until Gemini has looked through what was already told. */
  looked: boolean;
  /** Recordings made for other questions that already answer this one. */
  found: Found[];
  suggestion: { personId: string; reason: string } | null;
  requests: Request[];
  clips: Clip[];
}

/** One question, put to one person. Each has its own link. */
export interface Request {
  token: string;
  personId: string;
  /** The question as it is put to this person, in their language. */
  opener: string;
  /** What they are being asked now: the opener, or a follow-up. Null when done. */
  prompt: string | null;
  consentAt: string | null;
  declinedAt: string | null;
}

/** One real recording. What Gemini wrote about it is kept apart in `notes`. */
export interface Clip {
  id: string;
  personId: string;
  token: string;
  mime: string;
  seconds: number;
  /** How loud it was from start to end, as 48 digits in base 36. Empty if unknown. */
  shape: string;
  createdAt: string;
  /** What the person was answering. */
  prompt: string;
  notes: ClipNotes | null;
  /** Compared with the other recordings yet? */
  woven: boolean;
  /** Times Gemini tried and failed, so that it stops trying. */
  failures: number;
}

export interface ClipNotes {
  language: string;
  transcript: string;
  /** The same in the family's language. Quotes come from here. */
  shared: string;
  title: string;
}

/** Every quote has been checked to be really in the recording's text. */
export interface Found { clipId: string; quote: string }
export interface Link { a: string; b: string; about: string; quoteA: string; quoteB: string }
export interface Wonder { clipId: string; quote: string; question: string }

/** What the family sees. Links of other people's requests are only shown to resend them. */
export interface TellView {
  askedBy: string;
  about: string;
  personName: string;
  /** Theirs, if the app speaks it. */
  language: Lang | null;
  prompt: string | null;
  opener: string;
  consented: boolean;
  declined: boolean;
  clips: TellClip[];
}
export type TellClip = Pick<Clip, 'id' | 'seconds' | 'shape' | 'prompt'>;

export interface ClipReply {
  clip: TellClip;
  /** The next thing to ask, or null when it is time to stop. */
  next: string | null;
  /** Gemini listened and heard no words. */
  quiet: boolean;
}

export function stateOf(q: Question): WindowState {
  if (q.clips.length || q.found.length) return 'lit';
  return q.requests.some((r) => !r.declinedAt) ? 'asked' : 'dark';
}
export const allClips = (v: Village) => v.questions.flatMap((q) => q.clips);
