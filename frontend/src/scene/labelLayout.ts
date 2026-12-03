// Pure label decisions for the 3D view. No React and no Three.js imports.
//
// A label is shown only when its text, with a little padding, fits the width the label's object
// takes up on the screen, and its anchor is in front of the camera.

/** Padding on each side of the text, in screen pixels. */
export const LABEL_PAD_PX = 6;
/** Estimated width of one character of label text, in screen pixels (the plan labels use the same kind of estimate). */
export const LABEL_CHAR_PX = 7;

/** The width a label's text takes on screen, estimated from its length. */
export function estimateLabelWidth(text: string): number {
  return text.length * LABEL_CHAR_PX;
}

/** Estimated height of one text label on screen, in pixels (font-size-xs at line-height 1.3, plus a little). */
export const LABEL_HEIGHT_PX = 18;
/** Estimated side of the skull icon on screen, in pixels (1.6 times font-size-xs). */
export const SKULL_SIZE_PX = 20;

export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The box of a text label whose bottom centre is at (x, y), as the overlay places it. */
export function labelRect(x: number, y: number, text: string): ScreenRect {
  const half = (estimateLabelWidth(text) + 2 * LABEL_PAD_PX) / 2;
  return { left: x - half, top: y - LABEL_HEIGHT_PX, right: x + half, bottom: y };
}

/** The box of a skull icon whose bottom centre is at (x, y). */
export function skullRect(x: number, y: number): ScreenRect {
  return { left: x - SKULL_SIZE_PX / 2, top: y - SKULL_SIZE_PX, right: x + SKULL_SIZE_PX / 2, bottom: y };
}

/** True when the two boxes share area. Boxes that only touch do not overlap. */
export function rectsOverlap(a: ScreenRect, b: ScreenRect): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/** True when the label should be drawn. */
export function labelVisible(textWidthPx: number, footprintScreenWidthPx: number, anchorInFront: boolean): boolean {
  if (!anchorInFront) return false;
  if (!(textWidthPx > 0)) return false;
  return textWidthPx + 2 * LABEL_PAD_PX <= footprintScreenWidthPx;
}
