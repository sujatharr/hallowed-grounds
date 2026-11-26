/** Candidate scale bar lengths, in metres, in ascending order. */
export const SCALE_BAR_OPTIONS = [1, 2, 5, 10, 20, 50] as const;

/**
 * Pick the scale bar length in metres: the largest option whose pixel length
 * (metres * scale) is at most a quarter of the panel width. If none fit,
 * return the smallest option.
 *
 * @param panelWidthPx panel width in pixels
 * @param scale pixels per metre
 */
export function pickScaleBarLength(panelWidthPx: number, scale: number): number {
  const maxPx = panelWidthPx / 4;
  let best: number = SCALE_BAR_OPTIONS[0];
  for (const option of SCALE_BAR_OPTIONS) {
    if (option * scale <= maxPx) best = option;
  }
  return best;
}
