export const MAX_MESSAGE_LENGTH = 200;

/** Shortens `text` to at most `max` characters, ending with an ellipsis when cut. */
function truncate(text: string, max: number): string {
  if (max <= 0) return '';
  if (text.length <= max) return text;
  if (max === 1) return '\u2026';
  return text.slice(0, max - 1) + '\u2026';
}

/** Builds a message from a fixed prefix/suffix and a name that is truncated to fit the cap. */
function withName(prefix: string, name: string, suffix: string): string {
  const room = MAX_MESSAGE_LENGTH - prefix.length - suffix.length;
  return prefix + truncate(name, room) + suffix;
}

/** Edge index and distance lead the message, so truncation can never cut them. */
export function outsideLotWarning(edgeIndex: number, distance: number): string {
  const msg = `Bed extends outside the lot boundary by ${distance.toFixed(2)} m past lot edge ${edgeIndex}; bed not added.`;
  return msg.length <= MAX_MESSAGE_LENGTH ? msg : msg.slice(0, MAX_MESSAGE_LENGTH);
}

export function structureOverlapWarning(name: string): string {
  return withName('Bed overlaps structure "', name, '"; bed not added.');
}

export function bedOverlapWarning(name: string): string {
  return withName('Bed overlaps bed "', name, '"; bed not added.');
}

export function duplicateBedNameMessage(name: string): string {
  return withName('A bed named "', name, '" already exists in the Design; bed not added.');
}
