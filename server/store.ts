import { mkdir, readFile, rename, rm, writeFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { Village } from '../shared/types.ts';

/** Where villages and recordings live. Swap this for a cloud store to deploy. */
export interface Store {
  read(id: string): Promise<Village | null>;
  /** Runs one change at a time per village, so that two people can answer at once. */
  update<T>(id: string, change: (v: Village) => T | Promise<T>): Promise<T>;
  create(v: Village): Promise<void>;
  remove(id: string): Promise<void>;
  findByToken(token: string): Promise<{ villageId: string; questionId: string } | null>;
  saveAudio(villageId: string, clipId: string, data: Uint8Array): Promise<void>;
  readAudio(villageId: string, clipId: string): Promise<Uint8Array | null>;
  removeAudio(villageId: string, clipId: string): Promise<void>;
}

const safe = /^[A-Za-z0-9_-]{8,64}$/;

/** Plain files, for development and a single server. */
export class FileStore implements Store {
  private queue = new Map<string, Promise<unknown>>();
  constructor(private root: string) {}

  private dir(id: string) {
    if (!safe.test(id)) throw new Error('bad id');
    return join(this.root, id);
  }

  async read(id: string): Promise<Village | null> {
    if (!safe.test(id)) return null;
    try {
      return JSON.parse(await readFile(join(this.dir(id), 'village.json'), 'utf8')) as Village;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw e;
    }
  }

  private async write(v: Village) {
    const file = join(this.dir(v.id), 'village.json');
    await writeFile(file + '.tmp', JSON.stringify(v));
    await rename(file + '.tmp', file);
  }

  async create(v: Village) {
    await mkdir(this.dir(v.id), { recursive: true });
    await this.write(v);
  }

  async update<T>(id: string, change: (v: Village) => T | Promise<T>): Promise<T> {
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

  async remove(id: string) {
    await rm(this.dir(id), { recursive: true, force: true });
  }

  async findByToken(token: string) {
    if (!safe.test(token)) return null;
    const ids = await readdir(this.root).catch(() => [] as string[]);
    for (const id of ids) {
      const q = (await this.read(id))?.questions.find((q) => q.request?.token === token);
      if (q) return { villageId: id, questionId: q.id };
    }
    return null;
  }

  private audio(villageId: string, clipId: string) {
    if (!safe.test(clipId)) throw new Error('bad id');
    return join(this.dir(villageId), clipId + '.audio');
  }
  async saveAudio(villageId: string, clipId: string, data: Uint8Array) {
    await writeFile(this.audio(villageId, clipId), data);
  }
  async readAudio(villageId: string, clipId: string) {
    return readFile(this.audio(villageId, clipId)).catch(() => null);
  }
  async removeAudio(villageId: string, clipId: string) {
    await rm(this.audio(villageId, clipId), { force: true });
  }
}

export class NotFound extends Error {}
