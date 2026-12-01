/**
 * designer-fit task 2 (preservation, frontend): the 10 existing step labels and the fallback keep
 * their text. Imports nothing from the backend.
 *
 * Feature: designer-fit, Property 2: Preservation
 * **Validates: Requirements 3.5**
 */
import { describe, expect, it } from 'vitest';
import { FALLBACK_TOOL_LABEL, toolLabel } from './toolLabel';

const EXISTING_LABELS: [string, string][] = [
  ['get_design', 'Looked at the design'],
  ['create_design', 'Created a design'],
  ['add_bed', 'Added a bed'],
  ['set_pets', 'Updated the pets'],
  ['add_structure', 'Added a structure'],
  ['remove_item', 'Removed an item'],
  ['suggest_plants', 'Found plants'],
  ['place_plant', 'Placed a plant'],
  ['check_design', 'Checked the design'],
  ['list_designs', 'Listed designs'],
];

describe('existing tool labels', () => {
  it.each(EXISTING_LABELS)('%s is labelled "%s"', (name, label) => {
    expect(toolLabel(name)).toBe(label);
  });

  it('keeps the fallback text', () => {
    expect(FALLBACK_TOOL_LABEL).toBe('Used a tool');
  });

  it('still shows "Used a tool" for mystery_tool', () => {
    expect(toolLabel('mystery_tool')).toBe('Used a tool');
  });
});
