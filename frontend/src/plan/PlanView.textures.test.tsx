import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { PlanView } from './PlanView';
import type { Bed, Design, Structure } from '../api/types';

const poly = (x: number, y: number): [number, number][] => [
  [x, y],
  [x + 2, y],
  [x + 2, y + 2],
  [x, y + 2],
];

function makeDesign(overrides: Partial<Design> = {}): Design {
  return {
    id: 'd1',
    name: 'Back Yard',
    postcode: '2000',
    northAngle: 90,
    lotBoundary: [
      [0, 0],
      [20, 0],
      [20, 10],
      [0, 10],
    ],
    structures: [],
    beds: [],
    plantPlacements: [],
    ...overrides,
  };
}

const structure = (id: string, type: Structure['type'], x: number): Structure => ({
  id,
  name: `S ${id}`,
  type,
  polygon: poly(x, 1),
});

const mulchBed: Bed = { id: 'b1', name: 'Mulch Bed', surface: 'mulch', polygon: poly(1, 5) };
const gravelBed: Bed = { id: 'b2', name: 'Gravel Bed', surface: 'gravel', polygon: poly(5, 5) };

const PATTERN_IDS = ['texture-lawn', 'texture-bed', 'texture-paving', 'texture-roof'];

describe('PlanView textures', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800,
      height: 600,
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: 800,
      bottom: 600,
      toJSON: () => ({}),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('defines the four texture patterns once each in <defs>, with unique ids', () => {
    const { container } = render(<PlanView design={makeDesign()} />);
    // Other layers (the fog) have their own <defs>; use the one that holds the textures.
    const defs = container.querySelector('defs:has(pattern#texture-lawn)');
    expect(defs).not.toBeNull();
    const ids = Array.from(container.querySelectorAll('pattern')).map((p) => p.getAttribute('id'));
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of PATTERN_IDS) {
      expect(defs!.querySelectorAll(`pattern[id="${id}"]`)).toHaveLength(1);
    }
    // Screen-pixel patterns, so the cell size does not change with zoom.
    for (const id of PATTERN_IDS) {
      expect(defs!.querySelector(`pattern[id="${id}"]`)!.getAttribute('patternUnits')).toBe('userSpaceOnUse');
    }
  });

  it('fills the lot with the lawn texture', () => {
    const { container } = render(<PlanView design={makeDesign()} />);
    expect(container.querySelector('.plan-view__lot')).not.toBeNull();
    expect(screen.getByTestId('texture-lawn').getAttribute('fill')).toBe('url(#texture-lawn)');
  });

  it('textures mulch beds only, leaving gravel beds without a texture', () => {
    render(<PlanView design={makeDesign({ beds: [mulchBed, gravelBed] })} />);
    const beds = screen.getAllByTestId('bed');
    expect(beds).toHaveLength(2);
    const [mulch, gravel] = beds;
    const tex = within(mulch).getByTestId('texture-bed');
    expect(tex.getAttribute('fill')).toBe('url(#texture-bed)');
    expect(within(gravel).queryByTestId('texture-bed')).toBeNull();
    expect(gravel.innerHTML).not.toContain('url(#');
  });

  it('textures patio, path and house structures and leaves other types alone', () => {
    const design = makeDesign({
      structures: [
        structure('s1', 'patio', 1),
        structure('s2', 'path', 4),
        structure('s3', 'house', 7),
        structure('s4', 'fence', 10),
        structure('s5', 'shed', 13),
        structure('s6', 'glasshouse', 16),
      ],
    });
    render(<PlanView design={design} />);
    const els = screen.getAllByTestId('structure');
    expect(els).toHaveLength(6);
    const fillOf = (i: number) =>
      within(els[i]).queryByTestId('structure-texture')?.getAttribute('fill') ?? null;
    expect(fillOf(0)).toBe('url(#texture-paving)');
    expect(fillOf(1)).toBe('url(#texture-paving)');
    expect(fillOf(2)).toBe('url(#texture-roof)');
    expect(fillOf(3)).toBeNull();
    expect(fillOf(4)).toBeNull();
    expect(fillOf(5)).toBeNull();
    // The enclosure keeps its mesh fill.
    expect(els[5].innerHTML).toContain('url(#enclosure-mesh)');
    expect(els[5].innerHTML).not.toContain('url(#texture-');
    // Structure textures are not hit targets.
    expect(within(els[0]).getByTestId('structure-texture').getAttribute('pointer-events')).toBe('none');
  });

  it('draws legend swatches with the same texture fill as the plan', () => {
    const design = makeDesign({
      structures: [
        structure('s1', 'house', 1),
        structure('s2', 'patio', 4),
        structure('s3', 'path', 7),
        structure('s4', 'shed', 10),
      ],
    });
    const { container } = render(<PlanView design={design} />);
    const planFill: Record<string, string | null> = {};
    for (const el of screen.getAllByTestId('structure')) {
      const type = Array.from(el.querySelectorAll('polygon'))[0].getAttribute('class')!.match(/structure--(\w+)/)![1];
      planFill[type] = el.querySelector('[data-testid="structure-texture"]')?.getAttribute('fill') ?? null;
    }
    const items = Array.from(container.querySelectorAll('.plan-view__legend-item'));
    const swatchFill = (label: string) => {
      const item = items.find((i) => i.textContent === label);
      expect(item, label).toBeDefined();
      return item!.querySelector('rect.plan-view__texture')?.getAttribute('fill') ?? null;
    };
    for (const type of ['house', 'patio', 'path'] as const) {
      expect(planFill[type]).not.toBeNull();
      expect(swatchFill(type)).toBe(planFill[type]);
    }
    expect(swatchFill('shed')).toBeNull();
    expect(planFill.shed).toBeNull();
  });

  it('uses no colour literal in the texture code of PlanView.tsx or PlanView.css', () => {
    const dir = resolve(__dirname);
    const literal = /#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla)\(/;
    const tsx = readFileSync(resolve(dir, 'PlanView.tsx'), 'utf8');
    const css = readFileSync(resolve(dir, 'PlanView.css'), 'utf8');

    const defsBlock = tsx.slice(tsx.indexOf('id="texture-lawn"'), tsx.indexOf('</defs>'));
    expect(defsBlock.length).toBeGreaterThan(0);
    expect(defsBlock).not.toMatch(literal);

    const textureLines = (src: string) => src.split('\n').filter((l) => /texture/i.test(l));
    expect(textureLines(tsx).length).toBeGreaterThan(0);
    for (const line of [...textureLines(tsx), ...textureLines(css)]) {
      expect(line, line).not.toMatch(literal);
    }
    // Texture rules in the stylesheet take colours from theme variables.
    const cssRules = textureLines(css).filter((l) => /stroke:|fill:/.test(l));
    expect(cssRules.length).toBeGreaterThan(0);
    for (const line of cssRules) {
      if (/fill:\s*none|stroke:\s*none/.test(line) && !/var\(--texture-/.test(line)) continue;
      expect(line, line).toMatch(/var\(--texture-[a-z-]+-color\)/);
    }
  });
});
