// Preservation: colours, fonts and spacing are CSS variables defined only in theme.css.
// The CSS files touched by the panel layout fix must use var(--name) for them.
// Layout sizes (width, height, grid tracks) and the 800px breakpoint are not checked here.
// **Validates: Requirements 3.7**
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const SRC = __dirname;
const FILES = [
  'App.css',
  'chat/ChatPanel.css',
  'plan/PlanView.css',
  'plants/WarningsPanel.css',
  'plants/ShoppingListPanel.css',
];

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

/** Every `property: value` declaration inside a rule body. */
function declarations(css: string): Array<{ prop: string; value: string }> {
  const out: Array<{ prop: string; value: string }> = [];
  const body = /\{([^{}]*)\}/g;
  let b: RegExpExecArray | null;
  while ((b = body.exec(css)) !== null) {
    for (const d of b[1].split(';')) {
      const i = d.indexOf(':');
      if (i < 0) continue;
      out.push({ prop: d.slice(0, i).trim().toLowerCase(), value: d.slice(i + 1).trim() });
    }
  }
  return out;
}

const withoutVars = (v: string) => v.replace(/var\(\s*--[\w-]+\s*(?:,[^)]*)?\)/g, ' ');

const COLOUR_LITERAL = /#[0-9a-f]{3,8}\b|\b(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch)\(/i;
const NON_ZERO_LENGTH = /(^|[^\w.-])(?:0*[1-9]\d*|\d*\.\d*[1-9]\d*)(?:px|rem|em)\b/i;
const SPACING_PROPS =
  /^(?:padding|margin|gap|row-gap|column-gap|border-radius)(?:-(?:top|right|bottom|left))?$/;
const COLOUR_PROPS = new Set([
  'color', 'background', 'background-color', 'border-color', 'outline-color', 'fill', 'stroke',
]);

describe('CSS files touched by the panel layout fix use theme variables', () => {
  for (const file of FILES) {
    const decls = declarations(strip(readFileSync(resolve(SRC, file), 'utf8')));

    it(`${file}: has declarations to check`, () => {
      expect(decls.length).toBeGreaterThan(0);
    });

    it(`${file}: no literal colour values`, () => {
      const offenders = decls
        .filter((d) => COLOUR_LITERAL.test(withoutVars(d.value)))
        .map((d) => `${d.prop}: ${d.value}`);
      expect(offenders).toEqual([]);
    });

    it(`${file}: colour properties use var(--name) or a keyword`, () => {
      const offenders = decls
        .filter((d) => COLOUR_PROPS.has(d.prop))
        .filter((d) => !/var\(\s*--/.test(d.value) && !/^(none|inherit|currentcolor|transparent)$/i.test(d.value))
        .map((d) => `${d.prop}: ${d.value}`);
      expect(offenders).toEqual([]);
    });

    it(`${file}: no literal font families`, () => {
      const offenders = decls
        .filter((d) => d.prop === 'font-family' && !/^var\(\s*--[\w-]+\s*\)$/.test(d.value))
        .map((d) => `${d.prop}: ${d.value}`);
      expect(offenders).toEqual([]);
    });

    it(`${file}: no literal font sizes or spacing lengths`, () => {
      const offenders = decls
        .filter((d) => d.prop === 'font-size' || SPACING_PROPS.test(d.prop))
        .filter((d) => NON_ZERO_LENGTH.test(withoutVars(d.value)))
        .map((d) => `${d.prop}: ${d.value}`);
      expect(offenders).toEqual([]);
    });
  }

  it('the detectors flag literals (sanity check)', () => {
    expect(COLOUR_LITERAL.test('#fff')).toBe(true);
    expect(COLOUR_LITERAL.test(withoutVars('var(--color-panel)'))).toBe(false);
    expect(NON_ZERO_LENGTH.test('8px')).toBe(true);
    expect(NON_ZERO_LENGTH.test(withoutVars('calc(var(--space-2) * 2)'))).toBe(false);
    expect(NON_ZERO_LENGTH.test('0')).toBe(false);
  });
});
