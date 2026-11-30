/**
 * The one place sun hours become text a person reads: one decimal, with a trailing zero.
 * It uses `toFixed(1)` on the absolute value, which rounds half up on the exact binary value, and
 * is the same arithmetic checkDesign.ts always used, so existing messages stay identical.
 */
export function formatSunHours(hours: number): string {
  const text = Math.abs(hours).toFixed(1);
  if (hours < 0 && text !== '0.0') return `-${text}`;
  return text;
}
