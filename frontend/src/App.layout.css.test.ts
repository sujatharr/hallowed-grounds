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

// Collapsed Chat_Panel (CSS text checks; jsdom does no layout, so widths are worked out from the rules).
// Validates: Requirements 12.16, 13.4, 16.1, 16.2, 16.3, 16.4

/** Top-level @media blocks as { query, body }, found by matching braces. */
function mediaBlocks(css: string): Array<{ query: string; body: string }> {
  const out: Array<{ query: string; body: string }> = [];
  const re = /@media([^{]*)\{/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(css)) !== null) {
    let depth = 1;
    let i = re.lastIndex;
    while (i < css.length && depth > 0) {
      if (css[i] === '{') depth++;
      else if (css[i] === '}') depth--;
      i++;
    }
    out.push({ query: m[1].trim(), body: css.slice(re.lastIndex, i - 1) });
  }
  return out;
}

/** CSS with every @media block removed: the stacked (default) rules. */
function withoutMedia(css: string): string {
  let out = '';
  let i = 0;
  while (i < css.length) {
    const at = css.indexOf('@media', i);
    if (at < 0) break;
    out += css.slice(i, at);
    let j = css.indexOf('{', at) + 1;
    let depth = 1;
    while (j < css.length && depth > 0) {
      if (css[j] === '{') depth++;
      else if (css[j] === '}') depth--;
      j++;
    }
    i = j;
  }
  return out + css.slice(i);
}

const WIDE = mediaBlocks(appCss)
  .filter((b) => /^\(min-width:\s*800px\)$/.test(b.query))
  .map((b) => b.body)
  .join('\n');

const COLLAPSED = '.app-layout--chat-collapsed';

describe('App layout CSS with the Chat_Panel collapsed', () => {
  it('collapsed rule narrows the chat column with var(--chat-collapsed-width), only at min-width: 800px', () => {
    const wide = declarationsFor(WIDE, COLLAPSED);
    expect(/grid-template-columns\s*:\s*1fr\s+var\(--chat-collapsed-width\)/.test(wide)).toBe(true);
    // No width literal in the collapsed rules, and none outside the 800px block.
    const everyCollapsedDecl = [
      declarationsFor(WIDE, COLLAPSED),
      declarationsFor(WIDE, `${COLLAPSED} .app-layout__chat`),
      declarationsFor(appCss, COLLAPSED),
      declarationsFor(appCss, `${COLLAPSED} .app-layout__chat`),
    ].join(';');
    expect(/\bwidth\s*:\s*[^;]*\d/.test(everyCollapsedDecl)).toBe(false);
    expect(/grid-template-columns\s*:[^;]*\d+(px|rem|em)/.test(everyCollapsedDecl)).toBe(false);
    expect(/grid-template-columns/.test(declarationsFor(withoutMedia(appCss), COLLAPSED))).toBe(false);
  });

  it('keeps the expanded 2fr 1fr split unchanged', () => {
    expect(/grid-template-columns\s*:\s*2fr\s+1fr/.test(declarationsFor(WIDE, '.app-layout'))).toBe(true);
  });

  it('makes the collapsed aside narrower and the plan wider than in the expanded state', () => {
    const rem = /--chat-collapsed-width\s*:\s*([\d.]+)rem\s*;/.exec(themeCss);
    const px = /--chat-collapsed-width\s*:\s*([\d.]+)px\s*;/.exec(themeCss);
    expect(rem ?? px).not.toBeNull();
    const collapsedPx = rem ? parseFloat(rem[1]) * 16 : parseFloat((px as RegExpExecArray)[1]);
    expect(collapsedPx).toBeGreaterThan(0);
    for (const total of [801, 1000, 1280, 1920]) {
      const expandedChat = total / 3; // 2fr 1fr
      const expandedPlan = (total * 2) / 3;
      const collapsedPlan = total - collapsedPx; // 1fr var(--chat-collapsed-width)
      expect(collapsedPx).toBeLessThan(expandedChat);
      expect(collapsedPlan).toBeGreaterThan(expandedPlan);
      expect(collapsedPlan + collapsedPx).toBeCloseTo(total, 5); // the two columns fill the row, no overlap
    }
  });

  it('adds no placement that could make regions overlap, and keeps rows and spans', () => {
    const rules = [
      declarationsFor(appCss, COLLAPSED),
      declarationsFor(appCss, `${COLLAPSED} .app-layout__chat`),
      declarationsFor(WIDE, COLLAPSED),
      declarationsFor(WIDE, `${COLLAPSED} .app-layout__chat`),
    ].join(';');
    expect(/position\s*:\s*(absolute|fixed)/.test(rules)).toBe(false);
    expect(/grid-(column|row|area)\s*:/.test(rules)).toBe(false);
    // plan-visuals-polish: the collapsed chat gets exactly one rows rule, inside the 800 px block.
    const wideCollapsed = [
      declarationsFor(WIDE, COLLAPSED),
      declarationsFor(WIDE, `${COLLAPSED} .app-layout__chat`),
    ].join(';');
    const rowDecls = wideCollapsed.match(/grid-template-rows\s*:[^;]*/g) ?? [];
    expect(rowDecls).toHaveLength(1);
    expect((rowDecls[0] ?? '').replace(/\s+/g, ' ')).toBe('grid-template-rows: auto var(--collapsed-top-row-height) auto');
    const stackedCollapsed = [
      declarationsFor(withoutMedia(appCss), COLLAPSED),
      declarationsFor(withoutMedia(appCss), `${COLLAPSED} .app-layout__chat`),
    ].join(';');
    expect(/grid-template-rows/.test(stackedCollapsed)).toBe(false);
    expect(/\b(margin|top|left|right|bottom|transform)\s*:/.test(rules)).toBe(false);
    // Header and plants rows still span both columns, so they cannot overlap the narrower chat column.
    expect(/grid-column\s*:\s*1\s*\/\s*-1/.test(declarationsFor(WIDE, '.app-layout__header'))).toBe(true);
    expect(/grid-column\s*:\s*1\s*\/\s*-1/.test(declarationsFor(WIDE, '.app-layout__plants'))).toBe(true);
  });

  it('keeps the 800 px stacking in both states: stacked is a flex column, the collapsed aside is auto height', () => {
    const stacked = withoutMedia(appCss);
    const root = declarationsFor(stacked, '.app-layout');
    expect(/display\s*:\s*flex/.test(root)).toBe(true);
    expect(/flex-direction\s*:\s*column/.test(root)).toBe(true);
    expect(/height\s*:\s*auto/.test(declarationsFor(stacked, `${COLLAPSED} .app-layout__chat`))).toBe(true);
    expect(/display\s*:\s*grid/.test(declarationsFor(stacked, COLLAPSED))).toBe(false);
  });

  it('uses 800px as the only literal in the media queries of App.css', () => {
    for (const { query } of mediaBlocks(appCss)) {
      expect(/\d/.test(query.replace(/\(min-width:\s*800px\)/g, ''))).toBe(false);
    }
  });

  it('defines the collapsed-chat and panel tokens only in theme.css', () => {
    const files = ['App.css', 'chat/ChatPanel.css', 'plan/PlanView.css', 'plants/WarningsPanel.css',
      'plants/ShoppingListPanel.css', 'components/PanelHeader.css'];
    const tokens = ['--chat-collapsed-width', '--panel-transition-duration', '--panel-toggle-size'];
    for (const t of tokens) {
      expect(new RegExp(`${t}\\s*:`).test(themeCss)).toBe(true);
      for (const f of files) expect(new RegExp(`${t}\\s*:`).test(read(f))).toBe(false);
    }
  });
});

// plan-visuals-polish task 1: bug condition exploration. These FAIL on unfixed code.
// Validates: Requirements 1.6, 1.6a, 1.7, 1.8, 2.6, 2.6a, 2.7, 2.8, 3.9
describe('first panel row starts directly below the header', () => {
  const wideRoot = declarationsFor(WIDE, '.app-layout');

  it('sets align-content: start on the wide grid, and none of the forbidden values', () => {
    expect(/display\s*:\s*grid/.test(wideRoot)).toBe(true);
    expect(/align-content\s*:\s*start/.test(wideRoot)).toBe(true);
    expect(/align-content\s*:\s*(stretch|space-between|space-around|space-evenly|center|end|normal)/.test(wideRoot)).toBe(false);
  });

  it('has three row tracks, with no 1fr or minmax spacer row', () => {
    const rowDecls = [
      ...(wideRoot.match(/grid-template-rows\s*:[^;]*/g) ?? []),
      ...(declarationsFor(WIDE, COLLAPSED).match(/grid-template-rows\s*:[^;]*/g) ?? []),
    ];
    expect(rowDecls.length).toBeGreaterThan(0);
    for (const decl of rowDecls) {
      const value = decl.replace(/grid-template-rows\s*:/, '').trim();
      expect(value.split(/\s+(?![^(]*\))/)).toHaveLength(3);
      expect(/\b1fr\b|minmax\(/.test(value)).toBe(false);
    }
  });

  it('adds no margin, padding-top, top, min-height or align-self to the header, plan and chat items', () => {
    for (const sel of ['.app-layout__header', '.app-layout__plan', '.app-layout__chat']) {
      const decl = [declarationsFor(appCss, sel), declarationsFor(WIDE, sel)].join(';');
      expect(/(^|[;\s])(margin|padding-top|top|align-self)\s*:/.test(decl), sel).toBe(false);
      // min-height: 0 on the panels is the existing reset; any other value would be a spacer.
      for (const m of decl.matchAll(/min-height\s*:\s*([^;]*)/g)) expect(m[1].trim(), sel).toBe('0');
    }
    const header = strip(readFileSync(resolve(SRC, 'header', 'Header.css'), 'utf8'));
    expect(/(^|[;\s{])margin\s*:/.test(declarationsFor(header, '.header'))).toBe(false);
  });

  it('keeps the sr-only status div position: absolute', () => {
    expect(/position\s*:\s*absolute/.test(declarationsFor(appCss, '.app-layout__sr-only'))).toBe(true);
  });
});

describe('collapsed rows and theme tokens (plan-visuals-polish)', () => {
  it('collapses Warnings and Shopping panels to align-self: flex-start', () => {
    const decl = declarationsFor(appCss, '.warnings-panel--collapsed');
    expect(/align-self\s*:\s*flex-start/.test(decl)).toBe(true);
    expect(/align-self\s*:\s*flex-start/.test(declarationsFor(appCss, '.shopping-panel--collapsed'))).toBe(true);
  });

  it('defines the new tokens only in theme.css', () => {
    const files = ['App.css', 'chat/ChatPanel.css', 'plan/PlanView.css', 'plants/WarningsPanel.css',
      'plants/ShoppingListPanel.css', 'components/PanelHeader.css'];
    const forms = ['canopy', 'flowering', 'herb', 'strappy', 'groundcover', 'fern'];
    const tokens = [
      '--collapsed-top-row-height',
      '--header-allowance',
      '--color-plant-branch',
      '--color-plant-highlight',
      '--plant-branch-stroke-width',
      ...forms.flatMap((f) => ['outline', 'canopy', 'sunlit'].map((l) => `--color-plant-${f}-${l}`)),
    ];
    for (const t of tokens) {
      expect(new RegExp(`${t}\\s*:`).test(themeCss), `${t} in theme.css`).toBe(true);
      for (const f of files) expect(new RegExp(`${t}\\s*:`).test(read(f)), `${t} in ${f}`).toBe(false);
    }
  });

  it('draws the grid with lighter lines than 0.35', () => {
    const m = /--grid-opacity\s*:\s*([\d.]+)/.exec(themeCss);
    expect(m).not.toBeNull();
    expect(parseFloat(m![1])).toBeLessThan(0.35);
  });
});
