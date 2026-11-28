import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { buildNurseryLinkUrl } from './nurseryLink';

describe('buildNurseryLinkUrl', () => {
  // Feature: plants-and-sun, Property 53: Nursery link encodes the postcode losslessly
  // **Validates: Requirements 16.8, 16.10, 18.4**
  it('postcode is the last "+"-separated segment and decodes back losslessly', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 20 }), (postcode) => {
        const url = buildNurseryLinkUrl(postcode);
        const last = url.split('+').pop() as string;
        expect(last).toBe(encodeURIComponent(postcode));
        expect(decodeURIComponent(last)).toBe(postcode);
      }),
      { numRuns: 100 },
    );
  });

  it('builds a plain maps search URL for a normal postcode', () => {
    const url = buildNurseryLinkUrl('4000');
    expect(url.startsWith('https://')).toBe(true);
    expect(url.endsWith('+4000')).toBe(true);
    expect(url).not.toMatch(/key=/i);
  });

  it('encodes unsafe characters', () => {
    const url = buildNurseryLinkUrl('40 00&x');
    expect(url.endsWith('+40%2000%26x')).toBe(true);
  });
});
