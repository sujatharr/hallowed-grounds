import { describe, expect, it } from 'vitest';

import { checkDesignOutput } from './outputSchemas.js';

// BedCheckSchema is not exported, so take it from the checkDesign output schema.
const BedCheck = checkDesignOutput.beds.element;

const openBed = { id: 'b1', name: 'Bed', summerHours: 8, winterHours: 4 };
const enclosedBed = {
  ...openBed,
  enclosureId: 'e1',
  openSkySummerHours: 14,
  openSkyWinterHours: 7.3,
  enclosureType: 'netted_enclosure',
  transmission: 0.9,
};

describe('BedCheck output schema (enclosure fields)', () => {
  it('accepts an enclosed bed', () => {
    expect(BedCheck.safeParse(enclosedBed).success).toBe(true);
  });

  it('accepts an open bed without the enclosure fields', () => {
    expect(BedCheck.safeParse(openBed).success).toBe(true);
  });

  it('rejects transmission above 1', () => {
    expect(BedCheck.safeParse({ ...enclosedBed, transmission: 1.5 }).success).toBe(false);
  });

  it('rejects an unknown enclosureType', () => {
    expect(BedCheck.safeParse({ ...enclosedBed, enclosureType: 'igloo' }).success).toBe(false);
  });
});
