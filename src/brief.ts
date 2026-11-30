import type { Brief, Design, StyleChoice } from './types.js';

export const MAX_BRIEF_TEXT = 500;
const MAINTENANCE_VALUES: readonly Brief['maintenance'][] = ['low', 'medium', 'high'];

export type SetBriefResult =
  | { ok: true; design: Design }
  | { ok: false; kind: 'invalid_brief'; message: string };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Validates `brief` and returns a copy of `design` whose `brief` is replaced wholesale.
 * Pure: the given design is never modified. `hasPets` is left as it was.
 */
export function setBrief(design: Design, brief: unknown, styleIds: readonly string[]): SetBriefResult {
  const problems: string[] = [];
  if (!isRecord(brief)) {
    return { ok: false, kind: 'invalid_brief', message: 'Invalid brief: must be an object with a maintenance field' };
  }

  const maintenance = brief.maintenance;
  if (!MAINTENANCE_VALUES.includes(maintenance as Brief['maintenance'])) {
    problems.push(`Invalid maintenance: must be one of ${MAINTENANCE_VALUES.join(', ')}`);
  }

  const styles: StyleChoice[] = [];
  if (brief.styles !== undefined) {
    if (!Array.isArray(brief.styles)) {
      problems.push('Invalid styles: must be an array of { area?, styleId }');
    } else {
      const areaNames = (design.areas ?? []).map((a) => a.name);
      brief.styles.forEach((entry: unknown, i: number) => {
        if (!isRecord(entry)) {
          problems.push(`Invalid styles[${i}]: must be an object with a styleId`);
          return;
        }
        const { styleId, area } = entry;
        let entryOk = true;
        if (typeof styleId !== 'string' || !styleIds.includes(styleId)) {
          problems.push(
            `Invalid styleId in styles[${i}]: no such style. Valid style ids: ${styleIds.join(', ') || 'none'}`,
          );
          entryOk = false;
        }
        if (area !== undefined && (typeof area !== 'string' || !areaNames.includes(area))) {
          problems.push(
            `Invalid area in styles[${i}]: no such area in the design. Area names: ${areaNames.join(', ') || 'none'}`,
          );
          entryOk = false;
        }
        if (entryOk) {
          styles.push(area === undefined ? { styleId: styleId as string } : { area: area as string, styleId: styleId as string });
        }
      });
    }
  }

  let uses: string[] | undefined;
  if (brief.uses !== undefined) {
    if (Array.isArray(brief.uses) && brief.uses.every((u: unknown) => typeof u === 'string')) {
      uses = [...(brief.uses as string[])];
    } else {
      problems.push('Invalid uses: must be an array of strings');
    }
  }

  if (brief.fragrance !== undefined && typeof brief.fragrance !== 'boolean') {
    problems.push('Invalid fragrance: must be a boolean');
  }

  for (const field of ['wishes', 'keepNotes'] as const) {
    const v = brief[field];
    if (v === undefined) continue;
    if (typeof v !== 'string') problems.push(`Invalid ${field}: must be a string`);
    else if (v.length > MAX_BRIEF_TEXT) {
      problems.push(`Invalid ${field}: must be at most ${MAX_BRIEF_TEXT} characters (got ${v.length})`);
    }
  }

  if (problems.length > 0) return { ok: false, kind: 'invalid_brief', message: problems.join('; ') };

  const clean: Brief = { maintenance: maintenance as Brief['maintenance'] };
  if (brief.styles !== undefined) clean.styles = styles;
  if (uses !== undefined) clean.uses = uses;
  if (brief.fragrance !== undefined) clean.fragrance = brief.fragrance as boolean;
  if (brief.wishes !== undefined) clean.wishes = brief.wishes as string;
  if (brief.keepNotes !== undefined) clean.keepNotes = brief.keepNotes as string;

  return { ok: true, design: { ...design, brief: clean } };
}

/** The Style that applies to an Area: its own entry, else the entry without an area. */
export function effectiveStyleFor(brief: Brief | undefined, areaName: string): string | undefined {
  const styles = brief?.styles;
  if (!styles) return undefined;
  return (
    styles.find((s) => s.area === areaName)?.styleId ?? styles.find((s) => s.area === undefined)?.styleId
  );
}
