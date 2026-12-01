// Pure label fitting for the Plan_View (Requirements 2.1-2.5, 11.1, 11.7, 11.8).
// No React, no DOM, no canvas text metrics: width is estimated from charWidthPx.

export type LabelFit = 'full' | 'outside' | 'hidden';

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

export interface OutsideLabelInput {
  id: string;
  fullLabel: string;
  /** Screen-pixel bounding box of the shape the label belongs to. */
  shapeBoxPx: { x: number; y: number; width: number; height: number };
  charWidthPx: number;
  /** The Plan_View's visible screen area, so a placement is never off-panel. */
  panelSizePx: { width: number; height: number };
}

export interface OutsideLabelPlacement {
  id: string;
  /** Text anchor (top-left, hanging baseline), matching the other plan labels. */
  textPx: { x: number; y: number };
  /** Present when the label does not touch the shape; draws the Leader_Line. */
  leaderPx?: { fromPx: { x: number; y: number }; toPx: { x: number; y: number } };
  boxPx: { x: number; y: number; width: number; height: number };
}

/** A label line needs this many character widths of height. */
const LINE_HEIGHT_IN_CHARS = 2;
/** Gap between an outside label and its shape, and length of a leader line. */
const OUTSIDE_GAP_PX = 2;
const LEADER_LENGTH_PX = 6;

/**
 * Decides whether the full label fits inside the item ('full'), must be drawn
 * outside it ('outside'), or cannot be drawn ('hidden', for non-finite or
 * zero sizes). The text is never truncated.
 */
export function fitLabel(input: LabelFitInput): { fit: LabelFit } {
  const { fullLabel, itemSizePx, charWidthPx } = input;

  if (
    !(charWidthPx > 0) ||
    !Number.isFinite(itemSizePx.width) ||
    !Number.isFinite(itemSizePx.height) ||
    !(itemSizePx.width > 0) ||
    !(itemSizePx.height > 0)
  ) {
    return { fit: 'hidden' };
  }

  const fitsWidth = fullLabel.length * charWidthPx <= itemSizePx.width;
  const fitsHeight = itemSizePx.height >= charWidthPx * LINE_HEIGHT_IN_CHARS;
  return { fit: fitsWidth && fitsHeight ? 'full' : 'outside' };
}

function insidePanel(
  box: { x: number; y: number; width: number; height: number },
  panel: { width: number; height: number },
): boolean {
  return box.x >= 0 && box.y >= 0 && box.x + box.width <= panel.width && box.y + box.height <= panel.height;
}

/**
 * Places an outside label. Candidates in order: just above the shape's
 * top-left corner, just left of the shape's top-left corner, above the shape's
 * horizontal centre with a leader line down to the top edge. Returns the first
 * candidate fully inside the panel, or null when none is.
 */
export function placeOutsideLabel(input: OutsideLabelInput): OutsideLabelPlacement | null {
  const { id, fullLabel, shapeBoxPx: s, charWidthPx, panelSizePx } = input;
  const nums = [s.x, s.y, s.width, s.height, charWidthPx, panelSizePx.width, panelSizePx.height];
  if (!nums.every(Number.isFinite) || !(charWidthPx > 0)) return null;

  const width = fullLabel.length * charWidthPx;
  const height = charWidthPx * LINE_HEIGHT_IN_CHARS;

  const above = { x: s.x, y: s.y - OUTSIDE_GAP_PX - height, width, height };
  if (insidePanel(above, panelSizePx)) {
    return { id, textPx: { x: above.x, y: above.y }, boxPx: above };
  }

  const left = { x: s.x - OUTSIDE_GAP_PX - width, y: s.y, width, height };
  if (insidePanel(left, panelSizePx)) {
    return { id, textPx: { x: left.x, y: left.y }, boxPx: left };
  }

  const centreX = s.x + s.width / 2;
  const raised = {
    x: centreX - width / 2,
    y: s.y - LEADER_LENGTH_PX - height,
    width,
    height,
  };
  if (insidePanel(raised, panelSizePx)) {
    return {
      id,
      textPx: { x: raised.x, y: raised.y },
      leaderPx: {
        fromPx: { x: centreX, y: raised.y + height },
        toPx: { x: centreX, y: s.y },
      },
      boxPx: raised,
    };
  }
  return null;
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
