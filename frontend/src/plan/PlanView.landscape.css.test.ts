// Task 13.1 (failing first): the stylesheet rules for the new drawings reference colours only
// through var(--name), and every token they use is defined in theme.css.
// Validates: Requirements 16.14, 21.9
// Expected to fail until tasks 13.2 to 13.4 add the rules and tokens.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const planCss = strip(readFileSync(resolve(__dirname, 'PlanView.css'), 'utf8'));
const themeCss = strip(readFileSync(resolve(__dirname, '../styles/theme.css'), 'utf8'));

/** Classes the new drawings use (see landscapeTestKit.ts for the hook contract). */
const NEW_CLASSES = [
  'plan-view__structure--pool',
  'plan-view__structure--pool_fence',
  'plan-view__structure--garage',
  'plan-view__structure--deck',
  'plan-view__structure--gazebo',
  'plan-view__structure--louvred_roof',
  'plan-view__structure--lawn',
  'plan-view__pool-coping',
  'plan-view__pool-ripple',
  'plan-view__railing',
  'plan-view__gate',
  'plan-view__gazebo-post',
  'plan-view__louvre-slat',
  'plan-view__path-stone',
  'plan-view__path-joint',
  'plan-view__texture-timber-line',
  'plan-view__texture-gravel-dot',
  'plan-view__bed-edging--steel',
  'plan-view__bed-edging--brick',
  'plan-view__bed-edging--timber',
  'plan-view__bed-edging--stone',
  'plan-view__tree-shadow',
  'plan-view__tree-outline',
  'plan-view__tree-canopy',
  'plan-view__tree-sunlit',
  'plan-view__tree-branches',
  'plan-view__tree-highlights',
  'plan-view__keep-marker',
  'plan-view__area',
  'plan-view__area-name',
  'plan-view__window-mark',
];

const COLOUR_PROPS = ['fill', 'stroke', 'color', 'background', 'background-color', 'border-color', 'stop-color'];

interface Block {
  selector: string;
  decls: Array<{ prop: string; value: string }>;
}

function blocks(): Block[] {
  const out: Block[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(planCss)) !== null) {
    const decls = m[2]
      .split(';')
      .map((d) => d.trim())
      .filter(Boolean)
      .map((d) => {
        const i = d.indexOf(':');
        return { prop: d.slice(0, i).trim().toLowerCase(), value: d.slice(i + 1).trim() };
      });
    out.push({ selector: m[1].trim(), decls });
  }
  return out;
}

const blocksFor = (cls: string): Block[] =>
  blocks().filter((b) => new RegExp(`\\.${cls}(?![\\w-])`).test(b.selector));

describe('PlanView.css rules for the landscape drawings', () => {
  it.each(NEW_CLASSES)('has a rule for .%s', (cls) => {
    expect(blocksFor(cls).length).toBeGreaterThan(0);
  });

  it.each(NEW_CLASSES)('.%s sets colours only through var(--name)', (cls) => {
    const colourDecls = blocksFor(cls).flatMap((b) => b.decls.filter((d) => COLOUR_PROPS.includes(d.prop)));
    expect(colourDecls.length).toBeGreaterThan(0);
    for (const d of colourDecls) {
      expect(d.value === 'none' || /^var\(\s*--[\w-]+\s*(?:,[^)]*)?\)$/.test(d.value), `${d.prop}: ${d.value}`).toBe(true);
    }
  });

  it('defines every token those rules use in theme.css', () => {
    const used = new Set<string>();
    for (const cls of NEW_CLASSES) {
      for (const b of blocksFor(cls)) {
        for (const d of b.decls) {
          for (const m of d.value.matchAll(/var\(\s*(--[\w-]+)/g)) used.add(m[1]);
        }
      }
    }
    expect(used.size).toBeGreaterThan(0);
    const missing = Array.from(used).filter((name) => !new RegExp(`${name}\\s*:`).test(themeCss));
    expect(missing).toEqual([]);
  });
});
