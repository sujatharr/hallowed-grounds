// Pure validators for the new-design form. Inputs are the raw field strings.
// Each returns null when valid, else a message naming the field.
// Mirrors backend/src/validation/createDesign.ts (same bounds).

/** Parses a field string to a number. Blank or non-numeric text gives NaN. */
function parseNumber(v: string): number {
  if (v.trim() === '') return NaN;
  return Number(v);
}

export function validateName(v: string): string | null {
  return v.trim() === '' ? 'Name must not be blank' : null;
}

export function validatePostcode(v: string): string | null {
  return /^\d{4}$/.test(v) ? null : 'Postcode must be exactly 4 digits';
}

export function validateLotDimension(v: string, field: 'lot width' | 'lot depth'): string | null {
  const n = parseNumber(v);
  if (!Number.isFinite(n) || n <= 0) {
    const label = field.charAt(0).toUpperCase() + field.slice(1);
    return `${label} must be a number greater than 0`;
  }
  return null;
}

export function validateNorthAngle(v: string): string | null {
  const n = parseNumber(v);
  if (!Number.isFinite(n) || n < 0 || n > 359) {
    return 'North angle must be a number from 0 to 359';
  }
  return null;
}
