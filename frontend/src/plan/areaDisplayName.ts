// Pure display name for an Area. The stored name is never changed; this is only for drawing.
//
//   front_yard    -> "Front yard"
//   side_south    -> "Side (south)"
//   backyard_west -> "Backyard (west)"

const COMPASS_WORDS: ReadonlySet<string> = new Set(['north', 'south', 'east', 'west']);
const COMPASS_PAIRS: ReadonlySet<string> = new Set(['north_east', 'north_west', 'south_east', 'south_west']);

const capitalise = (s: string): string => (s === '' ? s : s.charAt(0).toUpperCase() + s.slice(1));

export function areaDisplayName(stored: string): string {
  const tokens = stored.split('_').filter((t) => t !== '');
  if (tokens.length === 0) return '';

  const last = tokens[tokens.length - 1]!.toLowerCase();
  const lastTwo = tokens.length >= 2 ? `${tokens[tokens.length - 2]!.toLowerCase()}_${last}` : '';

  let direction = '';
  let keep = tokens.length;
  if (tokens.length === 2 && COMPASS_PAIRS.has(lastTwo)) {
    // The whole name is a compass direction, such as north_east: nothing to put in brackets.
    keep = tokens.length;
  } else if (tokens.length >= 3 && COMPASS_PAIRS.has(lastTwo)) {
    direction = lastTwo.replace('_', ' ');
    keep = tokens.length - 2;
  } else if (tokens.length >= 2 && COMPASS_WORDS.has(last)) {
    direction = last;
    keep = tokens.length - 1;
  }

  const base = capitalise(tokens.slice(0, keep).join(' '));
  return direction === '' ? base : `${base} (${direction})`;
}
