// Pure shopping-list builder. No React.

export interface ShoppingListRow {
  plantId: string;
  commonName: string;
  botanicalName: string;
  quantity: number;
}

export type PlantNames = Record<string, { commonName: string; botanicalName: string }>;

/**
 * One row per distinct plantId with its placement count, ordered by common name ascending.
 * A missing name falls back to the plantId (common name) and an empty botanical name.
 */
export function buildShoppingList(
  placements: ReadonlyArray<{ plantId: string }>,
  plants: PlantNames,
): ShoppingListRow[] {
  const counts = new Map<string, number>();
  for (const p of placements) {
    counts.set(p.plantId, (counts.get(p.plantId) ?? 0) + 1);
  }
  const rows: ShoppingListRow[] = [];
  for (const [plantId, quantity] of counts) {
    const names = Object.prototype.hasOwnProperty.call(plants, plantId) ? plants[plantId] : undefined;
    const commonName = names?.commonName ? names.commonName : plantId;
    rows.push({ plantId, commonName, botanicalName: names?.botanicalName ?? '', quantity });
  }
  rows.sort((a, b) => {
    if (a.commonName !== b.commonName) return a.commonName < b.commonName ? -1 : 1;
    return a.plantId < b.plantId ? -1 : a.plantId > b.plantId ? 1 : 0;
  });
  return rows;
}
