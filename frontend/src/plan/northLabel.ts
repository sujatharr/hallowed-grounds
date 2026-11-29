export interface NorthLabelPlacement {
  x: number;
  y: number;
  rotation: 0;
}

/**
 * Position of the upright "N" label, relative to the compass centre in screen
 * coordinates (y increases downward). The label sits beyond the arrow tip, in the
 * arrow's direction. northAngle is degrees clockwise from the top of the page.
 * The distance from the centre is armLengthPx + labelOffsetPx for every angle,
 * and the rotation is always 0 so the text stays upright.
 */
export function northLabelPlacement(
  northAngle: number,
  armLengthPx: number,
  labelOffsetPx: number,
): NorthLabelPlacement {
  const radians = (northAngle * Math.PI) / 180;
  const distance = armLengthPx + labelOffsetPx;
  return {
    x: Math.sin(radians) * distance,
    y: -Math.cos(radians) * distance,
    rotation: 0,
  };
}
