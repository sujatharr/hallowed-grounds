// Frontend copy of draftLabel from src/drafts.ts (repo root). Keep in sync by hand. Do not import from it.

/** "<name> (draft of <original name>)", or the plain name when not a draft or the original is missing. */
export function draftLabel(
  design: { id?: string; name: string; draftOf?: string },
  original?: { id?: string; name: string },
): string {
  if (design.draftOf === undefined || original === undefined) return design.name;
  if (/draft/i.test(design.name)) return design.name;
  return `${design.name} (draft of ${original.name})`;
}
