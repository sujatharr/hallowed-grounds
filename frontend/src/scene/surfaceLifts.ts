// Fixed y-offsets (metres) that stop coplanar surfaces from z-fighting.
// The single source of these values; the Scene_Builder defines no other lift.
export const SURFACE_LIFTS = Object.freeze({
  ground: 0,
  lawn: 0.01,
  poolWater: 0.015,
  flatPatioOrPath: 0.02,
} as const);
