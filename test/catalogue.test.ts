import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// plan-visuals-polish task 3.2: adding `form` must not change any other catalogue field.
// Validates: Requirements 2.3a

const raw = JSON.parse(
  readFileSync(new URL('../src/plants/catalogue.json', import.meta.url), 'utf8'),
) as Array<Record<string, unknown>>;

const sha = (value: unknown): string => createHash('sha256').update(JSON.stringify(value)).digest('hex');

describe('catalogue unchanged apart from form (2.3a)', () => {
  it('has 51 entries', () => {
    expect(raw.length).toBe(51);
  });

  it('keeps ids and categories in the same order', () => {
    expect(sha(raw.map((p) => [p.id, p.category]))).toBe(
      // Re-pinned after the designer merge of 14 plants (37 -> 51) and its new tags.
      'eefa86c34c9e6415a6297190900bc8acdf04e70b796c89d2e7d90e5d5f217613',
    );
  });

  it('keeps every other field unchanged', () => {
    const withoutForm = raw.map(({ form: _form, ...rest }) => rest);
    expect(sha(withoutForm)).toBe('d77f9ffc64eb1a2273db6a9c60061047537559fad1dae8539ae7269b1f0a2d54');
  });
});
