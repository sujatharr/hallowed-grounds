import type { Design } from './types.js';

/** Copy a Design into a new Draft: new id and name, `draftOf` set to the source id. Never mutates the source. */
export function createDraft(
  source: Design,
  name: string,
  newId: string,
): { ok: true; design: Design } {
  const copy = structuredClone(source);
  return { ok: true, design: { ...copy, id: newId, name, draftOf: source.id } };
}

export function assertIsDraft(
  design: Pick<Design, 'draftOf'>,
): { ok: true } | { ok: false; kind: 'not_a_draft'; message: string } {
  if (design.draftOf === undefined) {
    return {
      ok: false,
      kind: 'not_a_draft',
      message: 'This design is not a draft. Use create_draft to make a draft copy first, then apply the layout to the draft.',
    };
  }
  return { ok: true };
}

/** "<name> (draft of <original name>)", or the plain name when not a draft or the original is missing. */
export function draftLabel(
  design: { id?: string; name: string; draftOf?: string },
  original?: { id?: string; name: string },
): string {
  if (design.draftOf === undefined || original === undefined) return design.name;
  return `${design.name} (draft of ${original.name})`;
}
