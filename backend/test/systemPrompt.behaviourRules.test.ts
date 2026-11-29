import { describe, expect, it } from 'vitest';
import { buildSystemPrompt } from '../src/claude/systemPrompt.js';

/**
 * Bugs 2, 3, 4 exploration (groundskeeper-behaviour). MUST FAIL on unfixed code: the rules are absent.
 *
 * **Validates: Requirements 1.4, 1.5, 1.6, 2.4, 2.5, 2.6, 2.7**
 */

const home = {
  id: 'd1',
  name: 'Home',
  northAngle: 90,
  lotBoundary: [
    [0, 0],
    [20, 0],
    [20, 32],
    [0, 32],
  ],
};

describe('behaviour rules in the system prompt', () => {
  const p = buildSystemPrompt(home);

  it('treats the lot boundary as the fence when there is no fence structure (Bug 2)', () => {
    expect(p).toMatch(/lot boundary as the fence/i);
    expect(p).toMatch(/no structure of type fence/i);
  });

  it('tells the agent to call add_bed with along for "along the <side> fence" and to state or ask the side (Bug 3)', () => {
    expect(p).toMatch(/add_bed with width, depth, along/i);
    expect(p).toMatch(/no polygon/i);
    expect(p).toMatch(/ask which side|pick one and say/i);
  });

  it('reads a wall or edge facing from the Compass-to-page table (Bug 4)', () => {
    expect(p).toMatch(/faces,? read it from the Compass-to-page table/i);
  });
});
