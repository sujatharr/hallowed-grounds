// Plain-language labels for Groundskeeper tool calls. Pure, no React.

export const FALLBACK_TOOL_LABEL = 'Used a tool';

const TOOL_LABELS: ReadonlyMap<string, string> = new Map([
  ['get_design', 'Looked at the design'],
  ['create_design', 'Created a design'],
  ['add_bed', 'Added a bed'],
  ['set_pets', 'Updated the pets'],
  ['add_structure', 'Added a structure'],
  ['remove_item', 'Removed an item'],
  ['suggest_plants', 'Found plants'],
  ['place_plant', 'Placed a plant'],
  ['check_design', 'Checked the design'],
  ['list_designs', 'Listed designs'],
  ['get_sun_map', 'Read the sun'],
  ['list_styles', 'Looked at styles'],
  ['find_spot', 'Found spots'],
  ['create_draft', 'Made a draft'],
  ['set_brief', 'Saved your brief'],
  ['apply_layout', 'Applied the layout'],
  ['set_louvres', 'Set the louvres'],
  ['arrange_bed', 'Arranged a bed'],
  ['add_tree', 'Added a tree'],
  ['add_area', 'Added an area'],
  ['add_window', 'Added a window'],
  ['set_bed_edging', 'Set the bed edging'],
  ['set_keep', 'Marked what to keep'],
]);

/** Total and deterministic. Map lookup, so 'constructor' and '__proto__' fall back. */
export function toolLabel(name: string): string {
  return TOOL_LABELS.get(name) ?? FALLBACK_TOOL_LABEL;
}
