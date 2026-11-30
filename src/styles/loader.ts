import { readFileSync } from 'node:fs';
import { StyleSchema } from './schema.js';
import type { Style } from './schema.js';

export interface StyleLoadError {
  index: number;
  id?: string;
  field: string;
  message: string;
}

/**
 * Reads and validates a styles file. Never throws and never writes to the file.
 * A Style that fails is excluded and reported; the rest still load. For a duplicate id the
 * first Style is kept and the later one is excluded. File-level problems use index -1.
 */
export function loadStyleCatalogue(path: string): { styles: Style[]; errors: StyleLoadError[] } {
  const styles: Style[] = [];
  const errors: StyleLoadError[] = [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    errors.push({ index: -1, field: '(file)', message: `Cannot read styles file "${path}": ${reason}` });
    return { styles, errors };
  }
  if (!Array.isArray(parsed)) {
    errors.push({ index: -1, field: '(file)', message: `Invalid styles file "${path}": expected a JSON array of styles` });
    return { styles, errors };
  }

  const seen = new Set<string>();
  parsed.forEach((entry: unknown, index: number) => {
    const rawId =
      typeof entry === 'object' && entry !== null && typeof (entry as { id?: unknown }).id === 'string'
        ? ((entry as { id: string }).id as string)
        : undefined;
    const id = rawId !== undefined && rawId !== '' ? rawId : undefined;
    const label = id !== undefined ? `style "${id}"` : `style at index ${index}`;

    const result = StyleSchema.safeParse(entry);
    if (!result.success) {
      const issue = result.error.issues[0];
      const field = issue.path.length > 0 ? issue.path.join('.') : '(entry)';
      const error: StyleLoadError = {
        index,
        field,
        message: `Invalid ${label} in "${path}": field "${field}" ${issue.message}`,
      };
      if (id !== undefined) error.id = id;
      errors.push(error);
      return;
    }
    if (seen.has(result.data.id)) {
      errors.push({
        index,
        id: result.data.id,
        field: 'id',
        message: `Invalid ${label} in "${path}": field "id" is a duplicate`,
      });
      return;
    }
    seen.add(result.data.id);
    styles.push(result.data);
  });

  return { styles, errors };
}
