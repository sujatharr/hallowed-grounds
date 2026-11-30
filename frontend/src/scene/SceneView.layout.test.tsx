// Feature: designer-polish (task 18.6). The canvas fills the plan area under the pill row, and the hover
// label sits at the right end of the pill row on one line.
// **Validates: Requirements 7.6 to 7.10**
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./ThreeRenderer', () => ({
  ThreeRenderer: () => <div data-testid="three-stub" />,
  default: () => <div data-testid="three-stub" />,
}));

import { SceneView } from './SceneView';
import { MY_YARD_LITE, MY_YARD_LITE_CHECK } from './myYardLite.testData';

const css = readFileSync(resolve(__dirname, 'SceneView.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The declaration block of the first rule whose selector list contains exactly `selector`. */
function rule(selector: string): string {
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(css)) !== null) {
    const selectors = m[1]!.split(',').map((s) => s.trim());
    if (selectors.includes(selector)) return m[2]!;
  }
  throw new Error(`no rule for ${selector}`);
}

function renderView() {
  return render(
    <SceneView
      design={MY_YARD_LITE}
      checkResult={MY_YARD_LITE_CHECK}
      season="winter"
      onSeasonChange={() => {}}
      reducedMotion
    />,
  );
}

describe('SceneView layout', () => {
  it('has the pill row first and the canvas second, with nothing between them', () => {
    const { container } = renderView();
    const root = container.querySelector('.scene-view')!;
    const kids = Array.from(root.children);
    expect(kids[0]?.classList.contains('scene-view__pills')).toBe(true);
    expect(kids[1]?.classList.contains('scene-view__canvas')).toBe(true);
  });

  it('puts the hover label inside the pill row, as its last item', () => {
    const { container } = renderView();
    const pills = container.querySelector('.scene-view__pills')!;
    const label = container.querySelector('[data-testid="scene-hover-label"]')!;
    expect(pills.contains(label)).toBe(true);
    expect(pills.lastElementChild).toBe(label);
  });

  it('puts no control inside the canvas', () => {
    const { container } = renderView();
    const canvas = container.querySelector('.scene-view__canvas')!;
    expect(canvas.querySelectorAll('button, select, input')).toHaveLength(0);
    expect(canvas.querySelector('[data-testid="scene-hover-label"]')).toBeNull();
  });
});

describe('SceneView.css', () => {
  it('keeps the hover label on one line, cut with an ellipsis, at the right end of the row', () => {
    const body = rule('.scene-view__hover-label');
    expect(body).toMatch(/white-space:\s*nowrap/);
    expect(body).toMatch(/overflow:\s*hidden/);
    expect(body).toMatch(/text-overflow:\s*ellipsis/);
    expect(body).toMatch(/margin-left:\s*auto/);
    expect(body).toMatch(/min-width:\s*0/);
  });

  it('leaves no empty band: the label has no minimum height', () => {
    expect(rule('.scene-view__hover-label')).not.toMatch(/min-height/);
  });

  it('lets the canvas fill the space under the pill row', () => {
    const body = rule('.scene-view__canvas');
    expect(body).toMatch(/flex:\s*1/);
    expect(body).toMatch(/min-height:\s*0/);
    expect(body).toMatch(/width:\s*100%/);
  });

  it('floats nothing over the drawing: only the visually hidden summary is absolutely positioned', () => {
    const re = /([^{}]+)\{([^{}]*)\}/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(css)) !== null) {
      if (/position:\s*absolute/.test(m[2]!)) {
        expect(m[1]!.trim(), 'absolutely positioned rule').toBe('.scene-view__summary');
      }
    }
  });
});
