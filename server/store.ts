import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Village } from '../shared/types.ts';

/** What is kept. The owner key never leaves the server after the first reply. */
export interface Stored extends Village { ownerKey: string }

/** Where villages and recordings live. */
export interface Store {
  read(id: string): Promise<Stored | null>;
  /** Runs one change at a time per village, so that two people can answer at once. */
  update<T>(id: string, change: (v: Stored) => T | Promise<T>): Promise<T>;
  create(v: Stored): Promise<void>;
  remove(v: Stored): Promise<void>;
  /** Remembers which village an answer link belongs to. */
  saveToken(token: string, villageId: string): Promise<void>;
  villageOf(token: string): Promise<string | null>;
  saveAudio(villageId: string, clipId: string, data: Uint8Array): Promise<void>;
  readAudio(villageId: string, clipId: string): Promise<Uint8Array | null>;
  removeAudio(villageId: string, clipId: string): Promise<void>;
}

/** Pages made before the app had languages. They were all in English. */
function upgrade(v: Stored): Stored {
  v.language ??= 'en';
  for (const q of v.questions) for (const { notes } of q.clips) if (notes) notes.shared ??= (notes as { english?: string }).english ?? '';
  return v;
}

const safe = /^[A-Za-z0-9_-]{8,64}$/;
const missing = (e: unknown) => (e as NodeJS.ErrnoException).code === 'ENOENT';

/**
 * Plain files. Good for one server with a disk, or one Cloud Run instance with a
 * storage bucket mounted as a folder. Not for several servers at once: the queue
 * that keeps changes in order is in memory.
 */
export class FileStore implements Store {
  private queue = new Map<string, Promise<unknown>>();
  constructor(private root: string) {}

  private path(kind: 'villages' | 'tokens', id: string, ...rest: string[]) {
    if (!safe.test(id)) throw new Error('bad id');
    return join(this.root, kind, id, ...rest);
  }

  async read(id: string): Promise<Stored | null> {
    if (!safe.test(id)) return null;
    try {
      return upgrade(JSON.parse(await readFile(this.path('villages', id, 'village.json'), 'utf8')) as Stored);
    } catch (e) {
      if (missing(e)) return null;
      throw e;
    }
  }

  private async write(v: Stored) {
    const file = this.path('villages', v.id, 'village.json');
    await writeFile(file + '.tmp', JSON.stringify(v));
    await rename(file + '.tmp', file);
  }

  async create(v: Stored) {
    await mkdir(this.path('villages', v.id), { recursive: true });
    await this.write(v);
  }

  async update<T>(id: string, change: (v: Stored) => T | Promise<T>): Promise<T> {
    const before = this.queue.get(id) ?? Promise.resolve();
    const run = before.catch(() => {}).then(async () => {
      const v = await this.read(id);
      if (!v) throw new NotFound();
      const result = await change(v);
      await this.write(v);
      return result;
    });
    this.queue.set(id, run);
    try {
      return await run;
    } finally {
      if (this.queue.get(id) === run) this.queue.delete(id);
    }
  }

  async remove(v: Stored) {
    await rm(this.path('villages', v.id), { recursive: true, force: true });
    for (const r of v.questions.flatMap((q) => q.requests)) await rm(this.path('tokens', r.token), { force: true });
  }

  async saveToken(token: string, villageId: string) {
    await mkdir(join(this.root, 'tokens'), { recursive: true });
    await writeFile(this.path('tokens', token), villageId);
  }
  async villageOf(token: string) {
    if (!safe.test(token)) return null;
    return readFile(this.path('tokens', token), 'utf8').catch((e) => { if (missing(e)) return null; throw e; });
  }

  private audio(villageId: string, clipId: string) {
    if (!safe.test(clipId)) throw new Error('bad id');
    return this.path('villages', villageId, clipId + '.audio');
  }
  async saveAudio(villageId: string, clipId: string, data: Uint8Array) {
    await writeFile(this.audio(villageId, clipId), data);
  }
  async readAudio(villageId: string, clipId: string) {
    return readFile(this.audio(villageId, clipId)).catch((e) => { if (missing(e)) return null; throw e; });
  }
  async removeAudio(villageId: string, clipId: string) {
    await rm(this.audio(villageId, clipId), { force: true });
  }
}

export class NotFound extends Error {}
