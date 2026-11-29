// Preservation (plan-visuals-polish task 2). PASSES on unfixed code.
// Validates: Requirements 3.6, 3.7
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { WarningsPanel } from './plants/WarningsPanel';
import { ShoppingListPanel } from './plants/ShoppingListPanel';
import type { CheckResult } from './api/types';

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const appCss = strip(readFileSync(resolve(__dirname, 'App.css'), 'utf8'));

/** Top-level @media blocks, found by matching braces. */
function mediaBodies(css: string, query: RegExp): string[] {
  const out: string[] = [];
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
    if (query.test(m[1].trim())) out.push(css.slice(re.lastIndex, i - 1));
  }
  return out;
}

function declarationsFor(css: string, selector: string): string {
  const out: string[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(css)) !== null) {
    if (m[1].split(',').map((s) => s.trim()).includes(selector)) out.push(m[2]);
  }
  return out.join(';');
}

const WIDE = mediaBodies(appCss, /^\(min-width:\s*800px\)$/).join('\n');

describe('expanded chat layout rules in App.css', () => {
  it('keeps the three rows auto, var(--top-row-height), auto and the 2fr 1fr columns', () => {
    const wide = declarationsFor(WIDE, '.app-layout').replace(/\s+/g, ' ');
    expect(wide).toMatch(/grid-template-rows\s*:\s*auto var\(--top-row-height\) auto/);
    expect(wide).toMatch(/grid-template-columns\s*:\s*2fr 1fr/);
    expect(wide).toMatch(/display\s*:\s*grid/);
  });

  it('keeps min-height: 100vh on the page container', () => {
    expect(/min-height\s*:\s*100vh/.test(declarationsFor(appCss, '.app-layout'))).toBe(true);
  });

  it('does not give the expanded layout a collapsed-chat rows rule', () => {
    // Any rows rule on .app-layout--chat-collapsed belongs to the collapsed state only.
    expect(/grid-template-rows/.test(declarationsFor(WIDE, '.app-layout'))).toBe(true);
    expect(/--collapsed-top-row-height/.test(declarationsFor(WIDE, '.app-layout'))).toBe(false);
  });
});

const checkResult = {
  beds: [{ id: 'b1', name: 'Herb Bed', summerHours: 8, winterHours: 3 }],
  warnings: [{ plantId: 'lav', bedId: 'b1', kind: 'scorch', message: 'Too hot here', placementId: 'p1' }],
  unknownPlantIds: [],
  plants: { lav: { commonName: 'Lavender', botanicalName: 'Lavandula' } },
  location: {},
} as unknown as CheckResult;

describe('expanded and collapsed panels', () => {
  afterEach(cleanup);

  it('shows the full Warnings contents when open', () => {
    const { container } = render(
      <WarningsPanel result={checkResult} loading={false} error={null} onRetry={() => {}} open />,
    );
    const body = container.querySelector('#warnings-panel-body') as HTMLElement;
    expect(body.hidden).toBe(false);
    expect(screen.getAllByText('Herb Bed', { selector: '.warnings-panel__bed-name' }).length).toBe(2);
    expect(screen.getByText('Too hot here')).toBeTruthy();
    expect(screen.getByText(/Sun hours are approximate/)).toBeTruthy();
  });

  it('shows the full Shopping contents when open', () => {
    const { container } = render(
      <ShoppingListPanel
        placements={[{ plantId: 'lav' }]}
        plants={{ lav: { commonName: 'Lavender', botanicalName: 'Lavandula' } }}
        postcode="2000"
        open
      />,
    );
    const body = container.querySelector('#shopping-panel-body') as HTMLElement;
    expect(body.hidden).toBe(false);
    expect(screen.getByText('Lavender')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Find nurseries near 2000' })).toBeTruthy();
  });

  it('hides the body of a collapsed panel and keeps the header toggle', () => {
    const { container } = render(
      <WarningsPanel result={checkResult} loading={false} error={null} onRetry={() => {}} open={false} />,
    );
    expect((container.querySelector('#warnings-panel-body') as HTMLElement).hidden).toBe(true);
    expect(screen.getByRole('button', { name: 'Toggle Warnings' })).toBeTruthy();
  });
});
