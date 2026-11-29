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
  it('has 37 entries', () => {
    expect(raw.length).toBe(37);
  });

  it('keeps ids and categories in the same order', () => {
    expect(sha(raw.map((p) => [p.id, p.category]))).toBe(
      'a6ff0928998eb6c17e16a458090a76c7d8bc1437a9823cdbe35ce942e04ff532',
    );
  });

  it('keeps every other field unchanged', () => {
    const withoutForm = raw.map(({ form: _form, ...rest }) => rest);
    expect(sha(withoutForm)).toBe('721411f5cae79b3f32654e80a7f98d65739d89c985c60ac98a104a49b8c371de');
  });
});
