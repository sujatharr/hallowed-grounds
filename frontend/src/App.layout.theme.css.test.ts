// Preservation: colours, fonts and spacing are CSS variables defined only in theme.css.
// The CSS files touched by the panel layout fix must use var(--name) for them.
// Layout sizes (width, height, grid tracks) and the 800px breakpoint are not checked here.
// **Validates: Requirements 3.7**
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const SRC = __dirname;
const FILES = [
  'App.css',
  'chat/ChatPanel.css',
  'plan/PlanView.css',
  'plants/WarningsPanel.css',
  'plants/ShoppingListPanel.css',
  'components/PanelHeader.css',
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

  // Collapsed Chat_Panel and panel controls. Validates: Requirements 12.1, 12.16, 16.1
  it('collapsed chat rules use var(--chat-collapsed-width) and no literal length', () => {
    const css = strip(readFileSync(resolve(SRC, 'App.css'), 'utf8'));
    expect(css).toMatch(/\.app-layout--chat-collapsed\s*\{[^}]*grid-template-columns\s*:\s*1fr\s+var\(--chat-collapsed-width\)/);
    const rules = /(\.app-layout--chat-collapsed[^{]*)\{([^{}]*)\}/g;
    let m: RegExpExecArray | null;
    let count = 0;
    while ((m = rules.exec(css)) !== null) {
      count++;
      expect(NON_ZERO_LENGTH.test(withoutVars(m[2]))).toBe(false);
    }
    expect(count).toBeGreaterThan(0);
  });

  it('the new panel, ruler and grid tokens are defined in theme.css and in no other stylesheet', () => {
    const tokens = [
      '--chat-collapsed-width', '--panel-transition-duration', '--panel-toggle-size',
      '--color-panel-toggle-bg', '--color-panel-toggle-focus', '--panel-header-gap',
      '--color-ruler', '--color-grid', '--grid-opacity', '--grid-stroke-width', '--ruler-stroke-width',
    ];
    const theme = strip(readFileSync(resolve(SRC, 'styles/theme.css'), 'utf8'));
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(resolve(dir, e.name)) : e.name.endsWith('.css') ? [resolve(dir, e.name)] : [],
      );
    const others = walk(SRC).filter((f) => !f.endsWith('theme.css'));
    expect(others.length).toBeGreaterThan(0);
    for (const t of tokens) {
      expect(new RegExp(`${t}\\s*:`).test(theme)).toBe(true);
      for (const f of others) {
        expect(new RegExp(`${t}\\s*:`).test(strip(readFileSync(f, 'utf8'))), `${t} in ${f}`).toBe(false);
      }
    }
  });

  it('the detectors flag literals (sanity check)', () => {
    expect(COLOUR_LITERAL.test('#fff')).toBe(true);
    expect(COLOUR_LITERAL.test(withoutVars('var(--color-panel)'))).toBe(false);
    expect(NON_ZERO_LENGTH.test('8px')).toBe(true);
    expect(NON_ZERO_LENGTH.test(withoutVars('calc(var(--space-2) * 2)'))).toBe(false);
    expect(NON_ZERO_LENGTH.test('0')).toBe(false);
  });
});
