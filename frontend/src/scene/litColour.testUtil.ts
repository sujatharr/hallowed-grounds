// Test helper (final-touches task 5.2): a rough colour for a surface lit by the ambient and hemisphere
// lights only (no sun). This is a heuristic, not three.js's exact result: it multiplies the surface colour
// by the light that reaches it, in sRGB space. It is used to check that Night buildings do not sink into
// the background. The final look still needs a check in the browser.
import { parseHex } from './contrast';

const toHex = (channels: [number, number, number]): string =>
  `#${channels.map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0')).join('')}`;

/**
 * Per channel: albedo * min(1, ambient * ambientIntensity + hemisphereSky * hemisphereIntensity).
 * Colours are hex literals. Returns a hex colour.
 */
export function ambientLitColour(
  albedo: string,
  ambient: { colour: string; intensity: number },
  hemisphere: { skyColour: string; intensity: number },
): string {
  const a = parseHex(albedo);
  const amb = parseHex(ambient.colour);
  const sky = parseHex(hemisphere.skyColour);
  if (!a || !amb || !sky) throw new Error(`not a hex colour: ${albedo} ${ambient.colour} ${hemisphere.skyColour}`);
  const lit = [0, 1, 2].map((i) => {
    const light = Math.min(1, (amb[i]! / 255) * ambient.intensity + (sky[i]! / 255) * hemisphere.intensity);
    return a[i]! * light;
  }) as [number, number, number];
  return toHex(lit);
}
