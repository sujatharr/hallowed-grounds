// Preservation (plan-visuals-polish task 2). PASSES on unfixed code.
// Validates: Requirements 3.9
// Colours, font families, font sizes and spacing are defined only in theme.css. Every other
// stylesheet uses var(--name).
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const SRC = resolve(__dirname, '..');

function cssFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? cssFiles(p) : p.endsWith('.css') ? [p] : [];
  });
}

const COLOUR_PROPS = [
  'color', 'background', 'background-color', 'border', 'border-color', 'border-top', 'border-right',
  'border-bottom', 'border-left', 'fill', 'stroke', 'outline', 'outline-color', 'accent-color', 'caret-color',
];
const FONT_PROPS = ['font', 'font-family', 'font-size'];
const SPACING_PROPS = [
  'margin', 'padding', 'gap', 'row-gap', 'column-gap',
  ...['margin', 'padding'].flatMap((p) => ['top', 'right', 'bottom', 'left'].map((s) => `${p}-${s}`)),
];
const COLOUR_LITERAL = /#[0-9a-f]{3,8}\b|\b(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color-mix)\(/i;
const NAMED = /\b(?:red|green|blue|black|white|gray|grey|orange|yellow|purple|pink|brown|gold|silver|teal|navy|tomato|crimson)\b/i;
const LENGTH = /(?:^|[\s,/(])[-+]?(?:\d+\.?\d*|\.\d+)(?:px|rem|em|pt|vh|vw|ch|ex|%)(?![\w-])/i;

function declarations(css: string): Array<{ prop: string; value: string }> {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: Array<{ prop: string; value: string }> = [];
  const re = /([a-z-]+)\s*:\s*([^;{}]+)(?=[;}])/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(clean)) !== null) out.push({ prop: m[1].toLowerCase(), value: m[2].trim() });
  return out;
}

const withoutVars = (v: string) => v.replace(/var\(\s*--[\w-]+\s*(?:,[^)]*)?\)/g, ' ');

function offenders(css: string): string[] {
  const bad: string[] = [];
  for (const { prop, value } of declarations(css)) {
    if (prop.startsWith('--')) continue;
    const rest = withoutVars(value);
    if (COLOUR_PROPS.includes(prop) && (COLOUR_LITERAL.test(rest) || NAMED.test(rest))) bad.push(`${prop}: ${value}`);
    if (FONT_PROPS.includes(prop) && !/^\s*(?:inherit|initial|unset|revert)?\s*$/i.test(rest)) bad.push(`${prop}: ${value}`);
    if (SPACING_PROPS.includes(prop) && LENGTH.test(rest)) bad.push(`${prop}: ${value}`);
  }
  return bad;
}

describe('theme-only values', () => {
  const files = cssFiles(SRC);
  const others = files.filter((f) => !f.endsWith('theme.css'));

  it('finds theme.css and other stylesheets', () => {
    expect(files.some((f) => f.endsWith('theme.css'))).toBe(true);
    expect(others.length).toBeGreaterThan(5);
  });

  it.each(others.map((f) => [relative(SRC, f).replace(/\\/g, '/'), f]))(
    '%s defines no colour, font or spacing literal',
    (_name, file) => {
      expect(offenders(readFileSync(file, 'utf8'))).toEqual([]);
    },
  );

  it('detector flags literals and accepts var(--name)', () => {
    expect(offenders('a{fill:#fff}')).not.toEqual([]);
    expect(offenders('a{font-size:14px}')).not.toEqual([]);
    expect(offenders('a{padding:0 8px}')).not.toEqual([]);
    expect(offenders('a{fill:var(--x);padding:0 var(--space-2);font-family:var(--f)}')).toEqual([]);
  });
});
