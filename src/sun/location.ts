export interface Location {
  lat: number;
  lon: number;
  /** True when the postcode was not recognised and Brisbane was used instead. */
  fallback: boolean;
}

interface PostcodeRange {
  min: number;
  max: number;
  lat: number;
  lon: number;
}

export const BRISBANE = { lat: -27.47, lon: 153.03 } as const;
const SYDNEY = { lat: -33.87, lon: 151.21 } as const;
const CANBERRA = { lat: -35.28, lon: 149.13 } as const;
const MELBOURNE = { lat: -37.81, lon: 144.96 } as const;
const ADELAIDE = { lat: -34.93, lon: 138.6 } as const;
const PERTH = { lat: -31.95, lon: 115.86 } as const;
const HOBART = { lat: -42.88, lon: 147.33 } as const;
const DARWIN = { lat: -12.46, lon: 130.84 } as const;

// Ordered: the first matching range wins. Brisbane's own range comes first,
// then the remaining state and territory ranges (Requirement 3.2).
const RANGES: readonly PostcodeRange[] = [
  { min: 4000, max: 4179, ...BRISBANE },
  // NT
  { min: 800, max: 899, ...DARWIN },
  { min: 900, max: 999, ...DARWIN },
  // ACT (before the NSW ranges that surround it)
  { min: 2600, max: 2618, ...CANBERRA },
  { min: 2900, max: 2920, ...CANBERRA },
  // NSW
  { min: 1000, max: 2599, ...SYDNEY },
  { min: 2619, max: 2899, ...SYDNEY },
  { min: 2921, max: 2999, ...SYDNEY },
  // VIC
  { min: 3000, max: 3999, ...MELBOURNE },
  { min: 8000, max: 8999, ...MELBOURNE },
  // QLD
  { min: 4000, max: 4999, ...BRISBANE },
  { min: 9000, max: 9999, ...BRISBANE },
  // SA, WA, TAS
  { min: 5000, max: 5999, ...ADELAIDE },
  { min: 6000, max: 6999, ...PERTH },
  { min: 7000, max: 7999, ...HOBART },
];

const POSTCODE_PATTERN = /^[0-9]{4}$/;

/**
 * Approximate Location for a postcode: the state or territory capital for the
 * postcode's range, Brisbane for 4000 to 4179. Anything else falls back to
 * Brisbane with `fallback: true`. Pure: no I/O.
 */
export function locationForPostcode(postcode: string): Location {
  if (typeof postcode === 'string' && POSTCODE_PATTERN.test(postcode)) {
    const n = Number(postcode);
    const hit = RANGES.find((r) => n >= r.min && n <= r.max);
    if (hit) return { lat: hit.lat, lon: hit.lon, fallback: false };
  }
  return { lat: BRISBANE.lat, lon: BRISBANE.lon, fallback: true };
}
