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

/** True when the label should be drawn. */
export function labelVisible(textWidthPx: number, footprintScreenWidthPx: number, anchorInFront: boolean): boolean {
  if (!anchorInFront) return false;
  if (!(textWidthPx > 0)) return false;
  return textWidthPx + 2 * LABEL_PAD_PX <= footprintScreenWidthPx;
}
