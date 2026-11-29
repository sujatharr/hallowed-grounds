// Pure ruler tick generator for the plan view. No React or DOM.

export interface Tick {
  /** Distance in metres from the lot origin edge. */
  value: number;
  /** Distance in pixels from the lot origin edge (value * scale). */
  position: number;
  /** True for every 5th metre. */
  major: boolean;
}

const STEPS = [1, 2, 5, 10, 20, 50, 100] as const;

function isPositiveFinite(n: number): boolean {
  return typeof n === 'number' && Number.isFinite(n) && n > 0;
}

/**
 * One Tick per multiple of the chosen whole-metre step from 0 up to the extent.
 * The step is the smallest of 1, 2, 5, 10, 20, 50, 100 whose pixel spacing is at
 * least `minSpacingPx` (100 when none is). `major` is true when value % 5 === 0.
 * Returns [] when extent or scale is not a finite number greater than 0.
 */
export function rulerTicks(extentMetres: number, scale: number, minSpacingPx: number): Tick[] {
  if (!isPositiveFinite(extentMetres) || !isPositiveFinite(scale)) return [];

  const minSpacing = Number.isFinite(minSpacingPx) ? minSpacingPx : 0;
  const step = STEPS.find((s) => s * scale >= minSpacing) ?? STEPS[STEPS.length - 1];

  const ticks: Tick[] = [];
  for (let value = 0; value <= extentMetres; value += step) {
    const position = value * scale;
    if (!Number.isFinite(position)) break;
    ticks.push({ value, position, major: value % 5 === 0 });
  }
  return ticks;
}
