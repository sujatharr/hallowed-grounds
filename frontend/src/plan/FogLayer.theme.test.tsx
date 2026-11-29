import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { PlanView } from './PlanView';
import { FogLayer } from './FogLayer';
import type { Design } from '../api/types';

// Validates: Requirements 1.6, 2.1, 2.2, 2.3, 3.1, 3.3

const SRC = resolve(__dirname, '..');

function makeDesign(): Design {
  return {
    id: 'd1',
    name: 'Test yard',
    postcode: '2000',
    northAngle: 0,
    lotBoundary: [
      [0, 0],
      [20, 0],
      [20, 10],
      [0, 10],
    ],
    structures: [],
    beds: [],
    plantPlacements: [],
  };
}

function cssFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...cssFiles(full));
    else if (name.endsWith('.css')) out.push(full);
  }
  return out;
}

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

describe('fog layer in the Plan_View', () => {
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

  it('is the first child of the SVG, behind the lot', () => {
    const { container } = render(<PlanView design={makeDesign()} />);
    const svg = container.querySelector('svg.plan-view__svg') as SVGSVGElement;
    expect(svg).not.toBeNull();
    const fog = screen.getByTestId('fog-layer');
    expect(svg.firstElementChild).toBe(fog);
    const lot = svg.querySelector('.plan-view__lot') as Element;
    expect(lot).not.toBeNull();
    expect(fog.compareDocumentPosition(lot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('ignores pointer events and is hidden from assistive technology', () => {
    render(<PlanView design={makeDesign()} />);
    const fog = screen.getByTestId('fog-layer');
    expect(fog.getAttribute('aria-hidden')).toBe('true');
    expect(fog.getAttribute('pointer-events')).toBe('none');
  });

  it('reports reduced motion from matchMedia', () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes('reduce'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
      onchange: null,
    })) as unknown as typeof window.matchMedia;
    try {
      const { container } = render(
        <svg>
          <FogLayer width={100} height={100} />
        </svg>,
      );
      expect(container.querySelector('[data-testid="fog-layer"]')?.getAttribute('data-reduced-motion')).toBe('true');
    } finally {
      window.matchMedia = original;
    }
  });
});

describe('stylesheets', () => {
  const files = cssFiles(SRC);
  const themePath = resolve(SRC, 'styles', 'theme.css');
  const others = files.filter((f) => f !== themePath);

  it('finds the theme file and other stylesheets', () => {
    expect(files).toContain(themePath);
    expect(others.length).toBeGreaterThan(3);
  });

  it('use no literal colour outside theme.css', () => {
    const LITERAL = /#[0-9a-f]{3,8}\b|\b(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch)\(/i;
    const NAMED = /\b(?:red|green|blue|black|white|gray|grey|orange|yellow|purple|pink|brown|gold|silver|teal|navy|tomato|crimson)\b/i;
    const offenders: string[] = [];
    for (const file of others) {
      const css = strip(readFileSync(file, 'utf8'));
      const re = /([a-z-]+)\s*:\s*([^;{}]+)(?=[;}])/gi;
      let m: RegExpExecArray | null;
      while ((m = re.exec(css)) !== null) {
        const value = m[2].replace(/var\(\s*--[\w-]+\s*(?:,[^)]*)?\)/g, ' ');
        if (LITERAL.test(value) || NAMED.test(value)) {
          offenders.push(`${relative(SRC, file)}: ${m[1]}: ${m[2].trim()}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('keep every animation and transition under prefers-reduced-motion: no-preference', () => {
    const MOTION_PROP = /^(?:animation(?:-[a-z]+)?|transition(?:-[a-z]+)?)$/i;
    const offenders: string[] = [];
    let motionRules = 0;
    for (const file of files) {
      const css = strip(readFileSync(file, 'utf8'));
      // Walk the braces, tracking the at-rule preludes of each open block.
      const stack: string[] = [];
      let prelude = '';
      let body = '';
      for (const ch of css) {
        if (ch === '{') {
          stack.push(prelude.trim());
          prelude = '';
          body = '';
        } else if (ch === '}') {
          flush(body);
          stack.pop();
          prelude = '';
          body = '';
        } else if (ch === ';') {
          flush(body);
          body = '';
          prelude = '';
        } else {
          prelude += ch;
          body += ch;
        }
      }
      function flush(text: string) {
        const m = /^\s*([a-z-]+)\s*:/i.exec(text);
        if (!m || !MOTION_PROP.test(m[1]) || stack.length === 0) return;
        // Values inside @keyframes are not motion declarations in themselves.
        if (stack.some((s) => /^@keyframes/i.test(s))) return;
        // `transition: none` and `animation: none` do not move anything.
        if (/:\s*none\s*$/i.test(text)) return;
        motionRules += 1;
        const gated = stack.some((s) => /^@media[^{]*prefers-reduced-motion\s*:\s*no-preference/i.test(s));
        if (!gated) offenders.push(`${relative(SRC, file)}: ${text.trim()}`);
      }
    }
    expect(motionRules).toBeGreaterThan(0);
    expect(offenders).toEqual([]);
  });

  it('put the fog drift animation under no-preference', () => {
    const css = strip(readFileSync(resolve(SRC, 'plan', 'PlanView.css'), 'utf8'));
    const gated = /@media\s*\(prefers-reduced-motion:\s*no-preference\)\s*\{[^@]*?\.plan-view__fog-wisp\s*\{[^}]*animation:/.exec(css);
    expect(gated).not.toBeNull();
    // Outside the media block, the wisp rule carries no animation.
    const outside = css.replace(/@media[\s\S]*?\}\s*\}/, '');
    expect(/\.plan-view__fog-wisp\s*\{[^}]*animation/.test(outside)).toBe(false);
  });
});
