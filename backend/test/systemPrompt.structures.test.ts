import { describe, expect, it } from 'vitest';
import { buildSystemPrompt } from '../src/claude/systemPrompt.js';

const design = {
  id: 'd1',
  name: 'Test yard',
  northAngle: 0,
  lotBoundary: [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ],
};

const prompt = buildSystemPrompt(design);

describe('buildSystemPrompt structure rules (Requirement 10.7)', () => {
  it('10.1: place the house first when designing from scratch', () => {
    expect(prompt).toContain(
      '8. When designing a real yard from scratch, place the house first, before beds, enclosures or other elements.',
    );
  });

  it('10.2: suggest netted_enclosure or shade_house for wildlife', () => {
    expect(prompt).toContain(
      '9. When the user wants protection from possums, rats, bush turkeys or birds, suggest a netted_enclosure or a shade_house.',
    );
  });

  it('10.3: glasshouse overheats in a Brisbane summer', () => {
    expect(prompt).toContain(
      '10. A glasshouse overheats in a Brisbane summer. Say so, and suggest a netted_enclosure or a shade_house instead.',
    );
  });

  it('10.4: protected only with an enclosureId from a tool result', () => {
    expect(prompt).toContain(
      '11. Say a Bed is protected only when it has an enclosureId in the latest Design data from a tool result. Do not rely on the Design_Snapshot for this.',
    );
  });

  it('10.5: unprotected without enclosureId, and offer an Enclosure', () => {
    expect(prompt).toContain(
      '12. Say a Bed is unprotected when it has no enclosureId, and offer to add an Enclosure for it.',
    );
  });

  it('keeps the original seven rules unchanged', () => {
    const original = [
      '1. Call tools only with designId "d1", the Design identified in this chat request. Make no changes to any other Design.',
      '2. When the user has not specified the size or position of an element, choose a size and position yourself, and state each chosen value with its unit (for example, metres) in the same reply.',
      '3. Before any change that removes 3 or more elements, or that cannot be reversed by a single follow-up tool call, ask the user for explicit confirmation. Make no tool call for that change until the user confirms.',
      '4. State that a change succeeded only when the corresponding tool result reports success. Otherwise, report that the change failed or is unconfirmed.',
      '5. The Design_Snapshot was taken at the start of the current chat request and may be stale after tool calls. Tool results show the latest state of the Design.',
      '6. For any compass direction (north, east, south, west, NE, NW, SE, SW), use the Compass-to-page table above. Do not work out directions yourself.',
      '7. If you notice you made a mistake about a direction or position, say so plainly, correct it, and fix the affected elements.',
    ];
    for (const rule of original) expect(prompt).toContain(rule);
    // Original rules stay in order and come before the new ones.
    const idx = original.map((r) => prompt.indexOf(r));
    expect([...idx].sort((a, b) => a - b)).toEqual(idx);
    expect(idx[6]).toBeLessThan(prompt.indexOf('8. When designing'));
  });
});
