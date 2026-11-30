import { describe, expect, it } from 'vitest';
import { buildSystemPrompt } from '../src/claude/systemPrompt.js';

/**
 * landscape-elements, requirement 15 criteria 3 to 7 (tested per criterion 8 and 21.3).
 * MUST FAIL until the five instructions are added to the system prompt.
 *
 * **Validates: Requirements 15.3, 15.4, 15.5, 15.6, 15.7, 15.8, 21.3**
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

describe('landscape-elements instructions in the system prompt', () => {
  const p = buildSystemPrompt(home);

  it('never removes a kept item with remove_item or clear_plants (15.3)', () => {
    expect(p).toMatch(/never call remove_item or clear_plants[^.\n]*\bkept\b/i);
  });

  it('asks for confirmation before any pool fence change and waits for the answer (15.4)', () => {
    expect(p).toMatch(/confirm[^.\n]*pool fence|pool fence[^.\n]*confirm/i);
    expect(p).toMatch(/wait for (the|their|your) (answer|reply|response)/i);
  });

  it('reads the keep flags in the latest Design data before removing anything (15.5)', () => {
    expect(p).toMatch(/keep flag[^.\n]*before[^.\n]*remov/i);
  });

  it('describes a closed louvred roof as shading and an open one as not shading (15.6)', () => {
    expect(p).toMatch(/closed louvred roof[^.\n]*\bshad/i);
    expect(p).toMatch(/\bopen\b[^.\n]*(does not|doesn't|not) (cast |give |provide )?shad/i);
  });

  it('reports siteWarnings in plain words with the QBCC reminder (15.7)', () => {
    expect(p).toMatch(/siteWarnings[^.\n]*plain words/i);
    expect(p).toMatch(/climbable_zone[^.\n]*QBCC/i);
  });
});
