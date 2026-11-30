// Task 6.2 (landscape-elements): validateSetKeep (Req 9.2).
import { describe, expect, it } from 'vitest';
import { validateSetKeep } from './validator.js';

const DESIGN_ID = '123e4567-e89b-42d3-a456-426614174000';

describe('validateSetKeep', () => {
  it.each([true, false])('accepts keep %s and returns camelCase keys', (keep) => {
    expect(validateSetKeep({ design_id: DESIGN_ID, item_id: 'bed-1', keep })).toEqual({
      ok: true,
      value: { designId: DESIGN_ID, itemId: 'bed-1', keep },
    });
  });

  it('rejects a bad design_id', () => {
    const r = validateSetKeep({ design_id: 'x', item_id: 'a', keep: true });
    expect(!r.ok && r.error.field).toBe('design_id');
  });

  it.each(['', '  ', 3, undefined])('rejects item_id %j', (item_id) => {
    const r = validateSetKeep({ design_id: DESIGN_ID, item_id, keep: true });
    expect(!r.ok && r.error.field).toBe('item_id');
  });

  it.each(['yes', 1, undefined])('rejects keep %j', (keep) => {
    const r = validateSetKeep({ design_id: DESIGN_ID, item_id: 'a', keep });
    expect(!r.ok && r.error.field).toBe('keep');
  });
});
