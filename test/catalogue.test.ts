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
  it('has 55 entries', () => {
    expect(raw.length).toBe(55);
  });

  it('keeps ids and categories in the same order', () => {
    expect(sha(raw.map((p) => [p.id, p.category]))).toBe(
      // Re-pinned after the designer merge of 14 plants (37 -> 51) and its new tags.
      // Re-pinned again for designer-fit task 3.2 (51 -> 55: canna_lily, dwarf_ixora, dwarf_golden_penda, pentas).
      '93a66ffad438bae76869d7376494261177b7b263a67fb3de973768e835367eca',
    );
  });

  it('keeps every other field unchanged', () => {
    const withoutForm = raw.map(({ form: _form, ...rest }) => rest);
    expect(sha(withoutForm)).toBe('81154b449b8e4b686af152dd2538945f56c06dc9f361287853b5212fc3fc3c1a');
  });
});
