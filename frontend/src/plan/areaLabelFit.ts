// Pure fitting of an Area label, so it is never cut off. Widths are estimated from the character
// count, as the other plan labels are.

export interface AreaLabelLayout {
  /** Screen x where the text starts. */
  x: number;
  /** One entry per line, top to bottom. Joining them with a space gives the label back. */
  lines: string[];
}

/**
 * Places `text` starting at `x`, between `minX` and `maxX` (screen pixels). If it would run past
 * `maxX` the start moves left, but not before `minX`. If it still does not fit it wraps at spaces.
 * A single word wider than the room stays whole on its own line; the label is never shortened.
 */
export function fitAreaLabel(
  text: string,
  x: number,
  minX: number,
  maxX: number,
  charWidthPx: number,
): AreaLabelLayout {
  if (text === '') return { x, lines: [] };
  const room = Math.max(maxX - minX, 0);
  const width = text.length * charWidthPx;
  if (width <= room) {
    const start = Math.min(Math.max(x, minX), maxX - width);
    return { x: start, lines: [text] };
  }
  // Wrap at spaces, greedy, into lines no wider than the room.
  const maxChars = Math.max(Math.floor(room / charWidthPx), 1);
  const lines: string[] = [];
  let current = '';
  for (const word of text.split(' ')) {
    const next = current === '' ? word : `${current} ${word}`;
    if (next.length <= maxChars || current === '') {
      current = next;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current !== '') lines.push(current);
  return { x: minX, lines };
}
