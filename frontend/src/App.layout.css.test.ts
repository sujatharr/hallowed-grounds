// Bug condition exploration for the panel layout overlap bug (CSS text checks).
// Validates: Requirements 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 2.4
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const SRC = __dirname;
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const read = (...p: string[]) => strip(readFileSync(resolve(SRC, ...p), 'utf8'));

const appCss = read('App.css');
const themeCss = read('styles', 'theme.css');
const planCss = read('plan', 'PlanView.css');

/** Declarations of every rule whose selector list contains exactly `selector`, joined. */
function declarationsFor(css: string, selector: string): string {
  const out: string[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(css)) !== null) {
    const selectors = m[1].split(',').map((s) => s.trim());
    if (selectors.includes(selector)) out.push(m[2]);
  }
  return out.join(';');
}

describe('App layout CSS', () => {
  it('has no fixed page height (height: 100vh)', () => {
    expect(/(^|[;{\s])height\s*:\s*100vh/.test(appCss)).toBe(false);
  });

  it('removes --plants-panel-height from App.css and theme.css', () => {
    expect(appCss).not.toContain('--plants-panel-height');
    expect(themeCss).not.toContain('--plants-panel-height');
  });

  it('uses var(--top-row-height) in App.css and defines it in theme.css', () => {
    expect(appCss).toContain('var(--top-row-height)');
    expect(/--top-row-height\s*:\s*max\(\s*60vh\s*,\s*480px\s*\)/.test(themeCss)).toBe(true);
  });

  it('has a min-width: 800px block with a two-column split', () => {
    const block = /@media\s*\(min-width:\s*800px\)\s*\{([\s\S]*?\})\s*\}/g;
    let found = false;
    let m: RegExpExecArray | null;
    while ((m = block.exec(appCss)) !== null) {
      if (/grid-template-columns\s*:\s*2fr\s+1fr/.test(m[1])) found = true;
    }
    expect(found).toBe(true);
  });

  it('contains the plan overlays: .app-layout__plan is position: relative and overflow: hidden', () => {
    const decl = declarationsFor(appCss, '.app-layout__plan');
    expect(/position\s*:\s*relative/.test(decl)).toBe(true);
    expect(/overflow\s*:\s*hidden/.test(decl)).toBe(true);
  });

  it('anchors the Legend: .plan-view__legend is position: absolute with max-height and overflow (guard)', () => {
    const decl = declarationsFor(planCss, '.plan-view__legend');
    expect(/position\s*:\s*absolute/.test(decl)).toBe(true);
    expect(/max-height\s*:/.test(decl)).toBe(true);
    expect(/overflow\s*:/.test(decl)).toBe(true);
  });
});
