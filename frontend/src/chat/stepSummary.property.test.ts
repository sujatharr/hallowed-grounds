import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { summariseSteps } from './stepSummary';
import type { ToolCallRecord } from '../api/types';

const stepArb: fc.Arbitrary<ToolCallRecord> = fc.record({
  name: fc.string(),
  arguments: fc.constant({} as Record<string, unknown>),
  status: fc.constantFrom('ok' as const, 'error' as const),
});

describe('summariseSteps properties', () => {
  // Feature: haunted-ui, Property 26: step summary count text and last-step rule
  /** **Validates: Requirements 28.9, 28.10, 28.11, 28.12, 28.13, 28.22, 28.23, 28.25** */
  it('has the right count text and lastFailed only from the last step', () => {
    fc.assert(
      fc.property(fc.array(stepArb, { minLength: 1 }), (steps) => {
        const info = summariseSteps(steps);
        expect(info).not.toBeNull();
        expect(info!.text).toBe(steps.length === 1 ? '1 step' : `${steps.length} steps`);
        expect(info!.lastFailed).toBe(steps[steps.length - 1].status === 'error');
      }),
      { numRuns: 100 },
    );
  });

  it('returns null for the empty list', () => {
    expect(summariseSteps([])).toBeNull();
  });
});
