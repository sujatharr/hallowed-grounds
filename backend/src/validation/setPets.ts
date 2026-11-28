export type SetPetsValidation = { ok: true; value: { hasPets: boolean } } | { ok: false; error: string };

/** Validates the PUT /api/designs/:id/pets body: a plain object with a boolean hasPets. */
export function validateSetPetsBody(body: unknown): SetPetsValidation {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, error: 'Request body must be a JSON object' };
  }
  const hasPets = (body as Record<string, unknown>).hasPets;
  if (typeof hasPets !== 'boolean') {
    return { ok: false, error: 'hasPets must be a boolean' };
  }
  return { ok: true, value: { hasPets } };
}
