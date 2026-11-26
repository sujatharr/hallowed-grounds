export interface CreateDesignInput {
  name: string;
  postcode: string;
  lotWidth: number;
  lotDepth: number;
  northAngle: number;
}

export type CreateDesignValidation = { ok: true; value: CreateDesignInput } | { ok: false; error: string };

function isFinitePositive(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0;
}

/** Validates the POST /api/designs body. The error message names the offending field. */
export function validateCreateDesign(body: unknown): CreateDesignValidation {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, error: 'Request body must be a JSON object' };
  }
  const b = body as Record<string, unknown>;
  if (typeof b.name !== 'string' || b.name.trim() === '') {
    return { ok: false, error: 'name must be a non-blank string' };
  }
  if (typeof b.postcode !== 'string' || !/^\d{4}$/.test(b.postcode)) {
    return { ok: false, error: 'postcode must be a 4-digit string' };
  }
  if (!isFinitePositive(b.lotWidth)) {
    return { ok: false, error: 'lotWidth must be a finite number greater than 0' };
  }
  if (!isFinitePositive(b.lotDepth)) {
    return { ok: false, error: 'lotDepth must be a finite number greater than 0' };
  }
  let northAngle = 0;
  if (b.northAngle !== undefined) {
    const n = b.northAngle;
    if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 359) {
      return { ok: false, error: 'northAngle must be a finite number from 0 to 359' };
    }
    northAngle = n;
  }
  return {
    ok: true,
    value: { name: b.name, postcode: b.postcode, lotWidth: b.lotWidth, lotDepth: b.lotDepth, northAngle },
  };
}
