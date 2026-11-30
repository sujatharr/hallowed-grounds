// Pure parser for assistant chat messages. No React and no HTML: it only builds a small tree of
// text, bold and italic nodes, paragraphs and bullet lists. The component turns that tree into React
// elements, so a message can never put markup into the page.

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'bold'; children: Inline[] }
  | { type: 'italic'; children: Inline[] };

export type Block =
  | { type: 'paragraph'; lines: Inline[][] }
  | { type: 'list'; items: Inline[][] };

const isSpace = (c: string | undefined): boolean => c === undefined || /\s/.test(c);

/** Index of the `**` that closes a bold mark opened at `open`, or -1. */
function findBoldClose(src: string, open: number): number {
  if (isSpace(src[open + 2])) return -1;
  for (let j = open + 3; j < src.length - 1; j++) {
    if (src[j] === '*' && src[j + 1] === '*' && !isSpace(src[j - 1])) return j;
  }
  return -1;
}

/** Index of the `*` that closes an italic mark opened at `open`, or -1. */
function findItalicClose(src: string, open: number): number {
  const next = src[open + 1];
  if (next === undefined || isSpace(next) || next === '*') return -1;
  const before = src[open - 1];
  if (before !== undefined && /\w/.test(before)) return -1; // 2*3*4 is not italic
  for (let j = open + 2; j < src.length; j++) {
    if (src[j] === '*' && !isSpace(src[j - 1]) && src[j - 1] !== '*' && src[j + 1] !== '*') return j;
  }
  return -1;
}

/** Marks are read left to right. Anything that does not form a complete mark stays as text. */
function parseInline(src: string, allowBold: boolean): Inline[] {
  const out: Inline[] = [];
  let buffer = '';
  const flush = (): void => {
    if (buffer !== '') {
      out.push({ type: 'text', text: buffer });
      buffer = '';
    }
  };
  let i = 0;
  while (i < src.length) {
    const ch = src[i]!;
    if (ch === '*') {
      if (src[i + 1] === '*') {
        if (allowBold) {
          const close = findBoldClose(src, i);
          if (close !== -1) {
            flush();
            out.push({ type: 'bold', children: parseInline(src.slice(i + 2, close), false) });
            i = close + 2;
            continue;
          }
          buffer += '**';
          i += 2;
          continue;
        }
      } else {
        const close = findItalicClose(src, i);
        if (close !== -1) {
          flush();
          out.push({ type: 'italic', children: [{ type: 'text', text: src.slice(i + 1, close) }] });
          i = close + 1;
          continue;
        }
      }
    }
    buffer += ch;
    i += 1;
  }
  flush();
  return out;
}

/**
 * Splits a message into paragraphs and bullet lists. A line starting with "- " or "* " is a list
 * item. A blank line ends the block. A single line break stays inside its paragraph.
 */
export function parseMessage(text: string): Block[] {
  const blocks: Block[] = [];
  let current: Block | null = null;
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (raw.trim() === '') {
      current = null;
      continue;
    }
    const bullet = /^(?:- |\* )(.*)$/.exec(raw);
    if (bullet && bullet[1]!.trim() !== '') {
      const item = parseInline(bullet[1]!, true);
      if (current?.type === 'list') {
        current.items.push(item);
      } else {
        current = { type: 'list', items: [item] };
        blocks.push(current);
      }
      continue;
    }
    const line = parseInline(raw, true);
    if (current?.type === 'paragraph') {
      current.lines.push(line);
    } else {
      current = { type: 'paragraph', lines: [line] };
      blocks.push(current);
    }
  }
  return blocks;
}
