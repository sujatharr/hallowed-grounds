import { afterEach, describe, expect, it, vi } from 'vitest';
import { getCheckResult } from './client';
import type { CheckResult } from './types';

// Typed as CheckResult: this fails typecheck if `category` becomes required.
const withoutCategory: CheckResult = {
  beds: [],
  warnings: [],
  unknownPlantIds: [],
  plants: { lavender: { commonName: 'Lavender', botanicalName: 'Lavandula' } },
  location: { lat: -27.47, lon: 153.03, fallback: false },
};

const withCategory: CheckResult = {
  ...withoutCategory,
  plants: { lavender: { commonName: 'Lavender', botanicalName: 'Lavandula', category: 'herb' } },
};

describe('Check_Result category field', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('parses a response whose plants entries have no category', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(JSON.stringify(withoutCategory), { status: 200 }))),
    );
    const result = await getCheckResult('d1');
    expect(result.plants.lavender?.commonName).toBe('Lavender');
    expect(result.plants.lavender?.category).toBeUndefined();
  });

  it('keeps category when the response carries it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(JSON.stringify(withCategory), { status: 200 }))),
    );
    const result = await getCheckResult('d1');
    expect(result.plants.lavender?.category).toBe('herb');
  });
});
