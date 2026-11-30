// Test helper: reads the custom properties of the Night (:root) and Day (:root[data-theme='day'])
// blocks of theme.css as text, so tests can check the theme without a browser.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export type TokenMap = Record<string, string>;

const stripComments = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, '');

function blockAfter(css: string, selector: string): string {
  const start = css.indexOf(selector);
  if (start < 0) throw new Error(`theme.css has no ${selector} block`);
  const open = css.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth += 1;
    if (css[i] === '}') {
      depth -= 1;
      if (depth === 0) return css.slice(open + 1, i);
    }
  }
  throw new Error(`theme.css block ${selector} is not closed`);
}

function tokensOf(block: string): TokenMap {
  const out: TokenMap = {};
  for (const m of block.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) out[m[1]!] = m[2]!.trim();
  return out;
}

/** Night tokens. */
export function nightTokens(): TokenMap {
  const css = stripComments(readFileSync(resolve(__dirname, '../styles/theme.css'), 'utf8'));
  return tokensOf(blockAfter(css, ':root {'));
}

/** Day tokens as written in the Day block only (they override Night). */
export function dayOverrides(): TokenMap {
  const css = stripComments(readFileSync(resolve(__dirname, '../styles/theme.css'), 'utf8'));
  return tokensOf(blockAfter(css, ":root[data-theme='day'] {"));
}

/** Every token as the browser sees it in Day: Night values, with the Day block on top. */
export function dayTokens(): TokenMap {
  return { ...nightTokens(), ...dayOverrides() };
}
