import type { Design } from '../api/types';

/** Structural equality for plain JSON values (objects, arrays, numbers, strings, booleans, null). */
function jsonEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, i) => jsonEqual(item, b[i]));
  }
  const ao = a as Record<string, unknown>;
  const bo = b as Record<string, unknown>;
  // An absent key and a key set to undefined are the same on the wire.
  const keys = new Set([...Object.keys(ao), ...Object.keys(bo)]);
  for (const key of keys) {
    if (!jsonEqual(ao[key], bo[key])) return false;
  }
  return true;
}

/**
 * True only when the two designs have the same id and equal beds, structures,
 * placements, pets, location (postcode), north angle and lot boundary.
 * The display name is ignored because it does not affect a check.
 */
export function designContentEqual(a: Design, b: Design): boolean {
  if (a === b) return true;
  return (
    a.id === b.id &&
    a.postcode === b.postcode &&
    a.northAngle === b.northAngle &&
    (a.hasPets ?? false) === (b.hasPets ?? false) &&
    jsonEqual(a.lotBoundary, b.lotBoundary) &&
    jsonEqual(a.beds, b.beds) &&
    jsonEqual(a.structures, b.structures) &&
    jsonEqual(a.plantPlacements, b.plantPlacements)
  );
}
