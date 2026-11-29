import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { WARNING_KINDS, type WarningKind } from '../api/types';
import { warningToEffect, type Effect } from './warningToEffect';
import { plantFillFor } from './plantFill';
import { hasEyes, warningTooltipText } from './warningTooltip';

const EFFECTS: Effect[] = ['skull', 'bang', 'wilt', 'ghost', 'eyes'];
const kindArb = fc.constantFrom(...WARNING_KINDS);

describe('warningToEffect', () => {
  it('maps each kind as specified', () => {
    expect(warningToEffect('pet_toxic')).toBe('skull');
    expect(warningToEffect('pet_unlisted')).toBe('bang');
    expect(warningToEffect('scorch')).toBe('wilt');
    expect(warningToEffect('sulk')).toBe('ghost');
    expect(warningToEffect('possum')).toBe('eyes');
    expect(warningToEffect('crowding')).toBe('bang');
  });

  it('fails when a Warning_Kind has no mapping', () => {
    for (const kind of WARNING_KINDS) {
      expect(EFFECTS, `no Effect for ${kind}`).toContain(warningToEffect(kind));
    }
  });

  // Feature: haunted-ui, Property: every kind maps to exactly one effect, deterministically
  // **Validates: Requirements 4.8**
  it('returns one known Effect, the same every time', () => {
    fc.assert(
      fc.property(kindArb, (kind) => {
        const e = warningToEffect(kind);
        expect(EFFECTS).toContain(e);
        expect(warningToEffect(kind)).toBe(e);
      }),
      { numRuns: 100 },
    );
  });
});

describe('plantFillFor', () => {
  // Feature: haunted-ui, Property: scorch beats sulk, exactly one fill
  // **Validates: Requirements 5.10**
  it('returns one fill with scorch over sulk', () => {
    fc.assert(
      fc.property(fc.array(kindArb, { maxLength: 8 }), (kinds: WarningKind[]) => {
        const fill = plantFillFor(kinds);
        if (kinds.includes('scorch')) expect(fill).toBe('brown');
        else if (kinds.includes('sulk')) expect(fill).toBe('ghost');
        else expect(fill).toBe('normal');
      }),
      { numRuns: 100 },
    );
  });
});

describe('warningTooltipText and hasEyes', () => {
  it('includes every message and any detail', () => {
    const text = warningTooltipText([
      { message: 'A burns', detail: 'in summer' },
      { message: 'B sulks' },
    ]);
    expect(text).toContain('A burns');
    expect(text).toContain('in summer');
    expect(text).toContain('B sulks');
  });

  it('is empty for no warnings', () => {
    expect(warningTooltipText([])).toBe('');
  });

  it('detects possum eyes only', () => {
    expect(hasEyes([{ kind: 'possum' }, { kind: 'scorch' }])).toBe(true);
    expect(hasEyes([{ kind: 'scorch' }, { kind: 'crowding' }])).toBe(false);
    expect(hasEyes([])).toBe(false);
  });
});
