/** A village is everything a family remembers about one person. */
export interface Village {
  id: string;
  about: string;
  askerName: string;
  createdAt: string;
  people: Person[];
  questions: Question[];
}

/** Someone who knew the person and might answer. */
export interface Person {
  id: string;
  name: string;
  /** How they are connected, for example "her eldest son". */
  relation: string;
  /** The language they tell stories in. */
  language: string;
}

/** Dark: nobody asked yet. Asked: someone has the link. Lit: there is an answer. */
export type WindowState = 'dark' | 'asked' | 'lit';

export interface Question {
  id: string;
  text: string;
  createdAt: string;
  suggestion: { personId: string; reason: string } | null;
  request: Request | null;
  clips: Clip[];
}

export interface Request {
  token: string;
  personId: string;
  /** The question as it is put to this person, in their language. */
  opener: string;
  consentAt: string | null;
}

/** One real recording. What Gemini wrote about it is kept apart in `notes`. */
export interface Clip {
  id: string;
  personId: string;
  mime: string;
  seconds: number;
  createdAt: string;
  /** What the person was answering. */
  prompt: string;
  notes: ClipNotes | null;
}

export interface ClipNotes {
  language: string;
  transcript: string;
  english: string;
  title: string;
}

export interface TellView {
  askerName: string;
  about: string;
  personName: string;
  question: string;
  opener: string;
  consented: boolean;
  clips: Clip[];
}

export interface ClipReply {
  clip: Clip;
  /** The next thing to ask, or null when it is time to stop. */
  next: string | null;
}

export function stateOf(q: Question): WindowState {
  if (q.clips.length > 0) return 'lit';
  return q.request ? 'asked' : 'dark';
}
