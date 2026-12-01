import { CATEGORIES, FORMS, TAGS, SUN_CLASSES, WATER_NEEDS, PET_STATUSES } from './types.js';
import type { Category, Form, Tag, SunClass, WaterNeed, PetStatus } from './types.js';
export { TAGS };

export type PlantValidationResult = { ok: true } | { ok: false; field: string; message: string };

const ID_PATTERN = /^[a-z0-9_]+$/;

function fail(field: string, message: string): PlantValidationResult {
  return { ok: false, field, message };
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

function isPositiveFinite(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0;
}

function isHttpsUrl(v: unknown): boolean {
  if (typeof v !== 'string' || v.length === 0) return false;
  try {
    return new URL(v).protocol === 'https:';
  } catch {
    return false;
  }
}

/** True for an https URL whose host is `www.aspca.org` or `aspca.org`. */
export function isAspcaUrl(v: unknown): boolean {
  if (typeof v !== 'string' || v.length === 0) return false;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && (u.hostname === 'www.aspca.org' || u.hostname === 'aspca.org');
  } catch {
    return false;
  }
}

function isRealDate(v: unknown): boolean {
  if (typeof v !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

/**
 * Checks the per-Plant shape and consistency rules of Requirement 1 (criteria 5 to 12, 14, 15).
 * Pure: no I/O. Returns the first violation found, naming the field.
 */
export function validatePlant(candidate: unknown): PlantValidationResult {
  if (typeof candidate !== 'object' || candidate === null || Array.isArray(candidate)) {
    return fail('plant', 'must be an object');
  }
  const p = candidate as Record<string, unknown>;

  if (typeof p.id !== 'string' || !ID_PATTERN.test(p.id)) {
    return fail('id', 'must be a non-empty string of lowercase letters, digits and underscores');
  }
  if (!isNonEmptyString(p.commonName)) return fail('commonName', 'must be a non-empty string');
  if (!isNonEmptyString(p.botanicalName)) return fail('botanicalName', 'must be a non-empty string');

  if (typeof p.category !== 'string' || !CATEGORIES.includes(p.category as Category)) {
    return fail('category', `must be one of: ${CATEGORIES.join(', ')}`);
  }

  if (typeof p.form !== 'string' || !FORMS.includes(p.form as Form)) {
    return fail('form', `must be one of: ${FORMS.join(', ')}`);
  }

  if (!Array.isArray(p.tags)) return fail('tags', 'must be an array');
  const seen = new Set<unknown>();
  for (const t of p.tags) {
    if (typeof t !== 'string' || !TAGS.includes(t as Tag)) {
      return fail('tags', `contains an invalid tag; accepted: ${TAGS.join(', ')}`);
    }
    if (seen.has(t)) return fail('tags', `contains a duplicate tag: ${t}`);
    seen.add(t);
  }

  if (typeof p.sun !== 'string' || !SUN_CLASSES.includes(p.sun as SunClass)) {
    return fail('sun', `must be one of: ${SUN_CLASSES.join(', ')}`);
  }
  if (typeof p.water !== 'string' || !WATER_NEEDS.includes(p.water as WaterNeed)) {
    return fail('water', `must be one of: ${WATER_NEEDS.join(', ')}`);
  }

  if (!isPositiveFinite(p.matureSpread)) return fail('matureSpread', 'must be a finite number greater than 0');
  if (!isPositiveFinite(p.matureHeight)) return fail('matureHeight', 'must be a finite number greater than 0');

  if (p.flowerColour !== undefined && !isNonEmptyString(p.flowerColour)) {
    return fail('flowerColour', 'must be a non-empty string when present');
  }

  if (typeof p.edible !== 'boolean') return fail('edible', 'must be a boolean');

  const tox = p.toxicToPets;
  if (typeof tox !== 'object' || tox === null || Array.isArray(tox)) {
    return fail('toxicToPets', 'must be an object with status, note, checkedAgainst and checkedOn');
  }
  const toxObj = tox as Record<string, unknown>;
  if (typeof toxObj.status !== 'string' || !PET_STATUSES.includes(toxObj.status as PetStatus)) {
    return fail('toxicToPets.status', `must be one of: ${PET_STATUSES.join(', ')}`);
  }
  if (typeof toxObj.note !== 'string' || toxObj.note.length < 1 || toxObj.note.length > 200) {
    return fail('toxicToPets.note', 'must be a string of 1 to 200 characters');
  }
  if (toxObj.checkedAgainst !== 'ASPCA') {
    return fail('toxicToPets.checkedAgainst', 'must be "ASPCA"');
  }
  if (!isRealDate(toxObj.checkedOn)) {
    return fail('toxicToPets.checkedOn', 'must be a real calendar date in YYYY-MM-DD format');
  }

  if (!Array.isArray(p.sources) || p.sources.length < 1) {
    return fail('sources', 'must be an array with at least one https URL');
  }
  if (!p.sources.every(isHttpsUrl)) {
    return fail('sources', 'every entry must be an absolute https URL');
  }
  const hasAspca = (p.sources as string[]).some(isAspcaUrl);
  if (toxObj.status !== 'not_listed' && !hasAspca) {
    return fail('sources', 'a toxic or non_toxic plant must list an ASPCA source');
  }

  const hasEdibleTag = (p.tags as unknown[]).includes('edible');
  if (hasEdibleTag !== p.edible) {
    return fail('tags', 'must include the edible tag if and only if edible is true');
  }

  if (p.category === 'native' && !(p.tags as unknown[]).includes('native')) {
    return fail('tags', 'must include the native tag when category is native');
  }

  return { ok: true };
}
