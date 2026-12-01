import { mkdir, readdir, readFile, rename, stat, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { withDerivedEnclosureIds } from './deriveEnclosures.js';
import { isValidDesignId } from './ids.js';
import { log } from './log.js';
import { DesignSchema } from './schema.js';
import type { Design, DesignSummary } from './types.js';

export type LoadResult =
  | { status: 'ok'; design: Design }
  | { status: 'not_found' }
  | { status: 'corrupt'; message: string };

export type SaveResult = { status: 'ok' } | { status: 'write_error'; message: string };

export class InvalidDesignIdError extends Error {
  constructor() {
    super('Invalid design id');
    this.name = 'InvalidDesignIdError';
  }
}

const FILE_PATTERN = /^(.+)\.json$/;

export class DesignStore {
  private readonly queues = new Map<string, Promise<unknown>>();

  constructor(private readonly dataDir: string = './data') {}

  /** mkdir -p the data folder. */
  async init(): Promise<void> {
    await mkdir(this.dataDir, { recursive: true });
  }

  /** Single place where file paths are built; validates the ID before any fs call. */
  private pathFor(id: string): string {
    if (!isValidDesignId(id)) throw new InvalidDesignIdError();
    return path.join(this.dataDir, `${id}.json`);
  }

  async load(id: string): Promise<LoadResult> {
    let file: string;
    try {
      file = this.pathFor(id);
    } catch {
      return { status: 'not_found' };
    }

    let raw: string;
    try {
      raw = await readFile(file, 'utf8');
    } catch {
      return { status: 'not_found' };
    }

    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      return { status: 'corrupt', message: 'File is not valid JSON' };
    }
    const parsed = DesignSchema.safeParse(json);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const where = issue?.path.join('.') ?? '';
      return {
        status: 'corrupt',
        message: `File does not match the design schema${where ? ` at ${where}` : ''}`,
      };
    }
    return { status: 'ok', design: withDerivedEnclosureIds(parsed.data as Design) };
  }

  async save(design: Design): Promise<SaveResult> {
    let file: string;
    try {
      file = this.pathFor(design.id);
    } catch {
      return { status: 'write_error', message: 'Invalid design id' };
    }
    const tmp = `${file}.tmp`;
    try {
      await writeFile(tmp, JSON.stringify(design, null, 2), 'utf8');
      await rename(tmp, file);
      return { status: 'ok' };
    } catch (err) {
      await unlink(tmp).catch(() => undefined);
      log('save failed for', design.id, err);
      return { status: 'write_error', message: 'Failed to write design' };
    }
  }

  async listIds(): Promise<string[]> {
    let names: string[];
    try {
      names = await readdir(this.dataDir);
    } catch {
      return [];
    }
    const ids: string[] = [];
    for (const name of names) {
      const m = FILE_PATTERN.exec(name);
      if (m && isValidDesignId(m[1])) ids.push(m[1]);
    }
    return ids;
  }

  /** Read-only. Skips unreadable or corrupt files and logs them to stderr. */
  async listSummaries(): Promise<DesignSummary[]> {
    const summaries: DesignSummary[] = [];
    for (const id of await this.listIds()) {
      const result = await this.load(id);
      if (result.status === 'ok') {
        const { name, postcode, draftOf } = result.design;
        summaries.push(draftOf === undefined ? { id, name, postcode } : { id, name, postcode, draftOf });
      } else {
        log(`skipping design ${id}: ${result.status}`);
      }
    }
    return summaries;
  }

  /** File modification time in ms, or undefined for a missing file or invalid id. */
  async modifiedAt(id: string): Promise<number | undefined> {
    let file: string;
    try {
      file = this.pathFor(id);
    } catch {
      return undefined;
    }
    try {
      return (await stat(file)).mtimeMs;
    } catch {
      return undefined;
    }
  }

  /** Removes the design file. True if a file was removed; false if missing or id invalid. */
  async delete(id: string): Promise<boolean> {
    let file: string;
    try {
      file = this.pathFor(id);
    } catch {
      return false;
    }
    return this.withLock(id, async () => {
      try {
        await unlink(file);
        return true;
      } catch {
        return false;
      }
    });
  }

  /**
   * Runs fn after all earlier tasks for the same design finish, so
   * load-modify-save sequences on one design never interleave.
   * A failure in one task does not block later ones.
   */
  withLock<T>(id: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.queues.get(id) ?? Promise.resolve();
    const run = prev.then(fn, fn);
    const tail = run.catch(() => undefined);
    this.queues.set(id, tail);
    void tail.then(() => {
      if (this.queues.get(id) === tail) this.queues.delete(id);
    });
    return run;
  }
}
