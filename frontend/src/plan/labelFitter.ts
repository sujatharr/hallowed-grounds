// Pure label fitting for the Plan_View (Requirements 11.1, 11.7, 11.8).
// No React, no DOM, no canvas text metrics: width is estimated from charWidthPx.

export type LabelFit = 'full' | 'shortened' | 'hidden';

export interface LabelFitInput {
  fullLabel: string;
  itemSizePx: { width: number; height: number };
  charWidthPx: number;
}

export interface PlacedLabel {
  id: string;
  itemAreaPx: number;
  boxPx: { x: number; y: number; width: number; height: number };
}

const ELLIPSIS = '…';
/** A label line needs this many character widths of height. */
const LINE_HEIGHT_IN_CHARS = 2;

/**
 * Decides whether a label is shown in full, shortened with an ellipsis, or hidden.
 * A shortened label is always strictly shorter than the full label.
 */
export function fitLabel(input: LabelFitInput): { text: string; fit: LabelFit } {
  const { fullLabel, itemSizePx, charWidthPx } = input;
  const hidden = { text: '', fit: 'hidden' as const };

  if (
    !(charWidthPx > 0) ||
    !Number.isFinite(itemSizePx.width) ||
    !Number.isFinite(itemSizePx.height) ||
    itemSizePx.height < charWidthPx * LINE_HEIGHT_IN_CHARS
  ) {
    return fullLabel.length === 0 ? { text: '', fit: 'full' } : hidden;
  }

  const maxChars = Math.floor(itemSizePx.width / charWidthPx);
  if (fullLabel.length <= maxChars) return { text: fullLabel, fit: 'full' };

  // Keep at least one original character before the ellipsis.
  const keep = maxChars - 1;
  if (keep < 1) return hidden;
  return { text: fullLabel.slice(0, keep) + ELLIPSIS, fit: 'shortened' };
}

function overlaps(a: PlacedLabel['boxPx'], b: PlacedLabel['boxPx']): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

/**
 * Returns the ids whose label should be hidden. Labels are kept in order of
 * item area (largest first, id as tiebreak); a label is hidden when its box
 * overlaps the box of a label already kept.
 */
export function resolveLabelOverlaps(labels: readonly PlacedLabel[]): ReadonlySet<string> {
  const sorted = [...labels].sort(
    (a, b) => b.itemAreaPx - a.itemAreaPx || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  const kept: PlacedLabel[] = [];
  const hide = new Set<string>();
  for (const label of sorted) {
    if (kept.some((k) => overlaps(k.boxPx, label.boxPx))) hide.add(label.id);
    else kept.push(label);
  }
  return hide;
}
