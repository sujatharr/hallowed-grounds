import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Resolves the folder where designs are stored.
 * The repository root is the parent of the folder holding this module
 * (`src/` under tsx/vitest, `dist/` when built), never `process.cwd()`.
 * Blank or unset DATA_DIR -> `<repositoryRoot>/data`; relative values resolve
 * against the repository root; absolute values are used unchanged.
 */
export function resolveDataDir(
  env: Record<string, string | undefined> = process.env,
  moduleUrl: string = import.meta.url,
): string {
  const repositoryRoot = resolve(dirname(fileURLToPath(moduleUrl)), '..');
  const raw = env.DATA_DIR?.trim();
  if (!raw) return resolve(repositoryRoot, 'data');
  return isAbsolute(raw) ? raw : resolve(repositoryRoot, raw);
}
