// Feature: plan-3d-view, Property 17: Pure scene files import neither Three.js nor React
// **Validates: Requirements 4.1, 5.1, 5.2, 14.4, 15.2**
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const PURE_FILES = [
  'sceneMapping.ts',
  'surfaceLifts.ts',
  'sceneTypes.ts',
  'sceneBuilder.ts',
  'cameraPresets.ts',
  'sceneSummary.ts',
];

const here = dirname(fileURLToPath(import.meta.url));

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
}

/** Every static import, `import type`, re-export, side-effect import and dynamic import() specifier. */
export function extractSpecifiers(source: string): string[] {
  const src = stripComments(source);
  const found: string[] = [];
  const patterns = [
    // import ... from 'x', import type ... from 'x', export ... from 'x' (multi-line safe)
    /\b(?:import|export)\s+(?:type\s+)?[^;'"`]*?\bfrom\s*['"`]([^'"`]+)['"`]/g,
    // import 'x'
    /\bimport\s*['"`]([^'"`]+)['"`]/g,
    // import('x')
    /\bimport\s*\(\s*['"`]([^'"`]+)['"`]\s*\)/g,
  ];
  for (const re of patterns) {
    for (const m of src.matchAll(re)) found.push(m[1]);
  }
  return found;
}

export function isForbidden(spec: string): boolean {
  return (
    spec === 'three' ||
    spec.startsWith('three/') ||
    spec === 'react' ||
    spec.startsWith('react/') ||
    spec === 'react-dom' ||
    spec.startsWith('react-dom/')
  );
}

describe('Property 17: pure scene files import neither Three.js nor React', () => {
  it('extraction flags forbidden specifiers in sample sources (self-check)', () => {
    const samples = [
      `import * as THREE from 'three';`,
      `import type { Vector3 } from "three";`,
      `import 'three';`,
      `import React from 'react';`,
      `import { useState } from 'react';`,
      `import {\n  a,\n  b,\n} from 'three/examples/jsm/controls/OrbitControls';`,
      `export * from 'react';`,
      `export type { X } from 'react/jsx-runtime';`,
      `const m = await import('three');`,
      `import { createRoot } from 'react-dom/client';`,
      `import 'react-dom';`,
    ];
    for (const s of samples) {
      const specs = extractSpecifiers(s);
      expect(specs.length, s).toBeGreaterThan(0);
      expect(specs.some(isForbidden), s).toBe(true);
    }
    const clean = `import { a } from './x';\nexport { b } from "../y";\n// import 'three'\nconst t = 'three';`;
    expect(extractSpecifiers(clean)).toEqual(['./x', '../y']);
    expect(extractSpecifiers(clean).some(isForbidden)).toBe(false);
  });

  for (const name of PURE_FILES) {
    it(`${name} exists and imports neither three nor react`, () => {
      const path = join(here, name);
      expect(existsSync(path), `${name} is missing`).toBe(true);
      const specs = extractSpecifiers(readFileSync(path, 'utf8'));
      expect(specs.filter(isForbidden)).toEqual([]);
    });
  }
});
