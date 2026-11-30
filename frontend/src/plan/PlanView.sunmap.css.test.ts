import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Validates: Requirements 2.8, 2.10, 9.10
// The new Sun map rules use var(--name) only; the sun colour tokens live in theme.css.

const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const planCss = stripComments(readFileSync(resolve(__dirname, 'PlanView.css'), 'utf8'));
const themeCss = stripComments(readFileSync(resolve(__dirname, '../styles/theme.css'), 'utf8'));

/** Rule blocks whose selector mentions sun-map. */
function sunMapRules(): Array<{ selector: string; body: string }> {
  const out: Array<{ selector: string; body: string }> = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(planCss)) !== null) {
    if (/sun-map/.test(m[1])) out.push({ selector: m[1].trim(), body: m[2] });
  }
  return out;
}

describe('Sun map styles', () => {
  it('defines the sun colour tokens in theme.css', () => {
    expect(themeCss).toMatch(/--color-sun-low\s*:/);
    expect(themeCss).toMatch(/--color-sun-high\s*:/);
  });

  it('has Sun map rules in PlanView.css that use var(--name) for every colour', () => {
    const rules = sunMapRules();
    expect(rules.length).toBeGreaterThan(0);
    for (const rule of rules) {
      for (const decl of rule.body.split(';')) {
        const [prop, ...rest] = decl.split(':');
        const value = rest.join(':').trim();
        if (!/^(fill|stroke|color|background|background-color|border|border-color|outline)$/.test(prop.trim())) continue;
        if (value === 'none' || value === 'transparent' || value === '') continue;
        expect(value, `${rule.selector} { ${prop}: ${value} }`).toMatch(/var\(--[\w-]+\)/);
        expect(value).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
      }
    }
  });
});
