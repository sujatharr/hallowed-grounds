import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Validates: Requirements 14.8, 15.12

const COLOUR_PROPS = ['color', 'background', 'background-color', 'border', 'border-color', 'fill', 'stroke', 'outline'];
const LITERAL = /#[0-9a-f]{3,8}\b|\b(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color)\(/i;
const NAMED = /\b(?:red|green|blue|black|white|gray|grey|orange|yellow|purple|pink|brown|gold|silver|teal|navy|tomato|crimson)\b/i;

function declarations(css: string): Array<{ prop: string; value: string }> {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: Array<{ prop: string; value: string }> = [];
  const re = /([a-z-]+)\s*:\s*([^;{}]+)(?=[;}])/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(clean)) !== null) out.push({ prop: m[1].toLowerCase(), value: m[2].trim() });
  return out;
}

function offenders(decls: Array<{ prop: string; value: string }>): string[] {
  return decls
    .filter((d) => COLOUR_PROPS.includes(d.prop))
    .filter((d) => {
      const rest = d.value.replace(/var\(\s*--[\w-]+\s*(?:,[^)]*)?\)/g, ' ');
      return LITERAL.test(rest) || NAMED.test(rest);
    })
    .map((d) => `${d.prop}: ${d.value}`);
}

// Stricter check for the newer files: colours, fonts and spacing must all come from var(--name).
// Allowed literals: 0, unitless numbers (line-height, opacity), keywords, and the 800px breakpoint.
const STRICT_COLOUR_PROPS = [...COLOUR_PROPS, 'accent-color', 'caret-color'];
const FONT_PROPS = ['font', 'font-family', 'font-size'];
const SPACING_PROPS = [
  'margin', 'padding', 'gap', 'row-gap', 'column-gap', 'top', 'right', 'bottom', 'left',
  ...['margin', 'padding'].flatMap((p) => ['top', 'right', 'bottom', 'left', 'inline', 'block'].map((s) => `${p}-${s}`)),
];
const LENGTH = /(?:^|[\s,/(])[-+]?(?:\d+\.?\d*|\.\d+)(?:px|rem|em|pt|vh|vw|ch|ex|%)(?![\w-])/i;

function strictOffenders(decls: Array<{ prop: string; value: string }>): string[] {
  const bad = offenders(decls.filter((d) => STRICT_COLOUR_PROPS.includes(d.prop)).map((d) => d));
  const rest = (v: string) => v.replace(/var\(\s*--[\w-]+\s*(?:,[^)]*)?\)/g, ' ');
  const other = decls
    .filter((d) => FONT_PROPS.includes(d.prop) || SPACING_PROPS.includes(d.prop))
    .filter((d) => {
      const r = rest(d.value);
      if (FONT_PROPS.includes(d.prop)) {
        // Any non-var font value other than a global keyword or a bare number is a literal.
        return !/^\s*(?:inherit|initial|unset|revert)?\s*$/i.test(r);
      }
      return LENGTH.test(r);
    })
    .map((d) => `${d.prop}: ${d.value}`);
  return [...bad, ...other];
}

const read = (rel: string) => readFileSync(resolve(__dirname, rel), 'utf8');

describe('plant and panel stylesheets use colours only through var(--name)', () => {
  it('WarningsPanel.css', () => {
    const decls = declarations(read('WarningsPanel.css'));
    expect(decls.filter((d) => COLOUR_PROPS.includes(d.prop)).length).toBeGreaterThan(0);
    expect(offenders(decls)).toEqual([]);
  });

  it('ShoppingListPanel.css', () => {
    const decls = declarations(read('ShoppingListPanel.css'));
    expect(decls.filter((d) => COLOUR_PROPS.includes(d.prop)).length).toBeGreaterThan(0);
    expect(offenders(decls)).toEqual([]);
  });

  it('plan plant rules in PlanView.css', () => {
    const css = read('../plan/PlanView.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = css.match(/[^{}]*plan-view__plant[^{}]*\{[^}]*\}/g) ?? [];
    expect(rules.length).toBeGreaterThan(0);
    const decls = declarations(rules.join('\n'));
    expect(decls.filter((d) => COLOUR_PROPS.includes(d.prop)).length).toBeGreaterThan(0);
    expect(offenders(decls)).toEqual([]);
  });

  it('SkullMark.css, PetsToggle.css and the warnings detail rule use var(--name) for colours, fonts and spacing', () => {
    const detail = (read('WarningsPanel.css').replace(/\/\*[\s\S]*?\*\//g, '').match(/[^{}]*\.warnings-panel__detail[^{}]*\{[^}]*\}/g) ?? []).join('\n');
    expect(detail).not.toBe('');
    const files: Array<[string, string]> = [
      ['SkullMark.css', read('SkullMark.css')],
      ['PetsToggle.css', read('../header/PetsToggle.css')],
      ['.warnings-panel__detail', detail],
    ];
    for (const [name, css] of files) {
      const decls = declarations(css);
      expect(decls.length, name).toBeGreaterThan(0);
      expect(strictOffenders(decls), name).toEqual([]);
      // The 800 px breakpoint is the only media query allowed.
      for (const q of css.match(/@media[^{]*/g) ?? []) expect(q, name).toMatch(/800px/);
    }
  });

  it('strict detector flags literal fonts and spacing', () => {
    expect(strictOffenders([{ prop: 'font-family', value: 'Georgia, serif' }])).not.toEqual([]);
    expect(strictOffenders([{ prop: 'font-size', value: '14px' }])).not.toEqual([]);
    expect(strictOffenders([{ prop: 'padding', value: '0 8px' }])).not.toEqual([]);
    expect(strictOffenders([{ prop: 'gap', value: '0.5rem' }])).not.toEqual([]);
    expect(strictOffenders([{ prop: 'fill', value: '#fff' }])).not.toEqual([]);
    expect(strictOffenders([{ prop: 'padding', value: '0' }])).toEqual([]);
    expect(strictOffenders([{ prop: 'margin', value: 'var(--a) 0 0' }])).toEqual([]);
    expect(strictOffenders([{ prop: 'line-height', value: '1.4' }])).toEqual([]);
    expect(strictOffenders([{ prop: 'opacity', value: '0.5' }])).toEqual([]);
    expect(strictOffenders([{ prop: 'font-family', value: 'var(--f)' }])).toEqual([]);
  });

  it('detector flags literal colours', () => {
    expect(offenders([{ prop: 'fill', value: '#fff' }])).not.toEqual([]);
    expect(offenders([{ prop: 'border', value: '1px solid red' }])).not.toEqual([]);
    expect(offenders([{ prop: 'color', value: 'var(--x)' }])).toEqual([]);
  });
});
