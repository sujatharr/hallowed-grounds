import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { buildSystemPrompt } from '../src/claude/systemPrompt.js';

// Feature: groundskeeper-backend, Property 12: The System_Prompt embeds the fetched Design's identifying values and snapshot verbatim
describe('Property 12: System_Prompt embeds Design values and snapshot verbatim', () => {
  it('contains id, name, northAngle in degrees, and the full snapshot JSON', () => {
    // **Validates: Requirements 8.2**
    const designArb = fc.record({
      id: fc.string({ minLength: 1 }),
      name: fc.string(),
      northAngle: fc.double({ min: 0, max: 360, noNaN: true }),
      elements: fc.array(
        fc.record({
          id: fc.string(),
          type: fc.string(),
          x: fc.double({ noNaN: true, noDefaultInfinity: true }),
          y: fc.double({ noNaN: true, noDefaultInfinity: true }),
        }),
        { maxLength: 8 },
      ),
    });

    fc.assert(
      fc.property(designArb, (design) => {
        const prompt = buildSystemPrompt(design);
        expect(prompt).toContain(`- id: ${design.id}`);
        expect(prompt).toContain(`- name: ${design.name}`);
        expect(prompt).toContain(`- northAngle: ${design.northAngle} degrees`);
        expect(prompt).toContain(JSON.stringify({ ...design, hasPets: false }, null, 2));
      }),
      { numRuns: 100 },
    );
  });
});
