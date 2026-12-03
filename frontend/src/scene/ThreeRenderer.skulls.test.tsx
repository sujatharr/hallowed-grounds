// Pet-toxic plants show the 2D plan's skull icon in the 3D label overlay, not a white blob in the scene.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import type { CheckResult, Design, Warning } from '../api/types';
import { heroView } from './cameraPresets';
import { buildScene } from './sceneBuilder';
import type { RendererPalette } from './sceneColours';
import type { SceneObject, SceneSpec } from './sceneTypes';

vi.mock('three', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('three');
  function FakeWebGLRenderer(this: Record<string, unknown>): void {
    this.domElement = document.createElement('canvas');
    this.shadowMap = { enabled: false, type: 0 };
    this.setSize = () => undefined;
    this.setPixelRatio = () => undefined;
    this.dispose = vi.fn();
    this.render = () => undefined;
  }
  return { ...actual, WebGLRenderer: FakeWebGLRenderer };
});

vi.mock('three/examples/jsm/controls/OrbitControls.js', () => {
  function FakeOrbitControls(this: Record<string, unknown>, camera: { lookAt: (x: number, y: number, z: number) => void }): void {
    const target = {
      x: 0,
      y: 0,
      z: 0,
      set(x: number, y: number, z: number) {
        target.x = x;
        target.y = y;
        target.z = z;
      },
    };
    this.target = target;
    this.addEventListener = vi.fn();
    this.removeEventListener = vi.fn();
    this.update = () => camera.lookAt(target.x, target.y, target.z);
    this.dispose = vi.fn();
  }
  return { OrbitControls: FakeOrbitControls };
});

import { ThreeRenderer } from './ThreeRenderer';

const palette: RendererPalette = {
  background: '#101010',
  fogColour: '#202020',
  fogNearFactor: 3,
  fogFarFactor: 8,
  ambientColour: '#303030',
  sunColour: '#ffeecc',
};
const BOX = { minX: 0, minY: 0, maxX: 20, maxY: 20 };
const pose = heroView(BOX, 0, 800 / 600);

const baseSpec: SceneSpec = {
  objects: [],
  labels: [],
  sun: { available: false, sunUp: false },
  fog: { near: 10, far: 50 },
  lotBoundingBox: BOX,
  northPageAngleDeg: 0,
  warnings: [],
};

const draw = (scene: SceneSpec) =>
  render(<ThreeRenderer scene={scene} palette={palette} cameraPose={pose} designId="d" reducedMotion onHover={() => {}} />);

const skullsIn = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLElement>('.scene-labels .scene-skull'));

describe('3D skull overlay', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
  });
  afterEach(() => vi.restoreAllMocks());

  it('draws the plan SkullMark icon in the label layer, at a screen position', () => {
    const { container } = draw({ ...baseSpec, skulls: [{ id: 'skull:a', anchor: { x: 0, y: 0.6, z: 0 } }] });
    const [skull] = skullsIn(container);
    expect(skull).toBeDefined();
    expect(skull!.querySelector('svg.skull-mark[aria-label="toxic to pets"]')).not.toBeNull();
    expect(skull!.style.display).toBe('');
    expect(skull!.style.transform).toMatch(/translate\(-?[\d.]+px, -?[\d.]+px\)/);
  });

  it('draws no skull for a scene without skulls', () => {
    expect(skullsIn(draw(baseSpec).container)).toHaveLength(0);
  });

  it('hides a skull whose plant is behind a building, like other labels', () => {
    const house: SceneObject = {
      id: 'house',
      kind: 'structure',
      shape: 'polygon_extrusion',
      position: { x: 0, y: 0, z: 0 },
      footprint: [
        { x: -10, z: -10 },
        { x: 10, z: -10 },
        { x: 10, z: 10 },
        { x: -10, z: 10 },
      ],
      dimensions: { width: 20, depth: 20, height: 50 },
      colour: '#888888',
      castsShadow: false,
      receivesShadow: false,
      effects: [],
      sourceId: 'house',
      label: { name: 'House' },
      structureType: 'house',
    };
    const skulls = [{ id: 'skull:a', anchor: { x: 0, y: 2, z: 0 } }];
    const hidden = draw({ ...baseSpec, objects: [house], skulls });
    expect(skullsIn(hidden.container)[0]!.style.display).toBe('none');
    hidden.unmount();
    const shown = draw({ ...baseSpec, skulls });
    expect(skullsIn(shown.container)[0]!.style.display).toBe('');
  });

  it('hides a skull whose anchor is behind the camera', () => {
    const behind = {
      x: pose.position.x + (pose.position.x - pose.target.x),
      y: pose.position.y + (pose.position.y - pose.target.y),
      z: pose.position.z + (pose.position.z - pose.target.z),
    };
    const { container } = draw({ ...baseSpec, skulls: [{ id: 'skull:a', anchor: behind }] });
    expect(skullsIn(container)[0]!.style.display).toBe('none');
  });

  it('replaces skulls when the scene changes and removes them on unmount', () => {
    const { container, rerender, unmount } = draw({ ...baseSpec, skulls: [{ id: 'skull:a', anchor: { x: 0, y: 1, z: 0 } }] });
    rerender(
      <ThreeRenderer scene={baseSpec} palette={palette} cameraPose={pose} designId="d" reducedMotion onHover={() => {}} />,
    );
    expect(skullsIn(container)).toHaveLength(0);
    unmount();
    expect(document.querySelectorAll('.scene-skull')).toHaveLength(0);
  });
});

describe('3D skull and text label overlap', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
  });
  afterEach(() => vi.restoreAllMocks());

  const lot = [
    { x: -10, z: -10 },
    { x: 10, z: -10 },
    { x: 10, z: 10 },
    { x: -10, z: 10 },
  ];
  const bedLabel = (anchor: { x: number; y: number; z: number }) => ({
    id: 'bed:b',
    kind: 'bed' as const,
    text: 'Herb bed',
    anchor,
    footprint: lot,
  });
  const labelEl = (c: HTMLElement) => c.querySelector<HTMLElement>('[data-label-id="bed:b"]')!;

  it('skips a skull that would overlap a visible text label, and keeps the label', () => {
    const anchor = { x: 0, y: 0.6, z: 0 };
    const { container } = draw({ ...baseSpec, labels: [bedLabel(anchor)], skulls: [{ id: 'skull:a', anchor }] });
    expect(labelEl(container).style.display).toBe('');
    expect(skullsIn(container)[0]!.style.display).toBe('none');
  });

  it('skips a skull that only partly overlaps a label', () => {
    const { container } = draw({
      ...baseSpec,
      labels: [bedLabel({ x: 0, y: 0.6, z: 0 })],
      skulls: [{ id: 'skull:a', anchor: { x: 0.2, y: 0.6, z: 0 } }],
    });
    expect(labelEl(container).style.display).toBe('');
    expect(skullsIn(container)[0]!.style.display).toBe('none');
  });

  it('shows a skull that is clear of every label', () => {
    const { container } = draw({
      ...baseSpec,
      labels: [bedLabel({ x: -8, y: 0.6, z: 0 })],
      skulls: [{ id: 'skull:a', anchor: { x: 8, y: 0.6, z: 0 } }],
    });
    expect(labelEl(container).style.display).toBe('');
    expect(skullsIn(container)[0]!.style.display).toBe('');
  });

  it('does not skip a skull for a label that is itself hidden', () => {
    const anchor = { x: 0, y: 0.6, z: 0 };
    const tiny = [
      { x: -0.1, z: -0.1 },
      { x: 0.1, z: -0.1 },
      { x: 0.1, z: 0.1 },
      { x: -0.1, z: 0.1 },
    ];
    const { container } = draw({
      ...baseSpec,
      labels: [{ ...bedLabel(anchor), footprint: tiny }],
      skulls: [{ id: 'skull:a', anchor }],
    });
    expect(labelEl(container).style.display).toBe('none');
    expect(skullsIn(container)[0]!.style.display).toBe('');
  });

  it('draws skulls underneath the text labels', () => {
    const css = readFileSync(resolve(__dirname, 'SceneLabels.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const z = (selector: RegExp): number => Number(selector.exec(css)?.[1]);
    const skull = z(/\.scene-skull\s*\{[^}]*z-index:\s*(-?\d+)/);
    const text = z(/\.scene-label\s*\{[^}]*z-index:\s*(-?\d+)/);
    expect(Number.isFinite(skull)).toBe(true);
    expect(Number.isFinite(text)).toBe(true);
    expect(text).toBeGreaterThan(skull);
  });
});

describe('3D skull overlay from a built scene', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
  });
  afterEach(() => vi.restoreAllMocks());

  const design = (hasPets: boolean): Design => ({
    id: 'd1',
    name: 'D',
    postcode: '2000',
    northAngle: 0,
    lotBoundary: [[0, 0], [20, 0], [20, 20], [0, 20]],
    structures: [],
    beds: [{ id: 'b1', name: 'B', polygon: [[1, 1], [9, 1], [9, 9], [1, 9]], surface: 'mulch' }],
    plantPlacements: [
      { id: 'toxic', plantId: 'p1', bedId: 'b1', position: [10, 10], spread: 1 },
      { id: 'safe', plantId: 'p2', bedId: 'b1', position: [12, 10], spread: 1 },
    ],
    hasPets,
  });
  const warning: Warning = { plantId: 'p1', kind: 'pet_toxic', message: 'toxic', placementId: 'toxic', bedId: 'b1' };
  const result = { beds: [], warnings: [warning], unknownPlantIds: [], plants: {} } as unknown as CheckResult;

  it('with Pets on, the toxic plant gets a skull overlay element and the other plant does not', () => {
    const { container } = draw(buildScene(design(true), result, 'summer', {}));
    const skulls = skullsIn(container);
    expect(skulls).toHaveLength(1);
    expect(skulls[0]!.dataset.skullId).toBe('skull:toxic');
  });

  it('with Pets off, there are no skull overlay elements', () => {
    const { container } = draw(buildScene(design(false), result, 'summer', {}));
    expect(skullsIn(container)).toHaveLength(0);
  });
});

describe('SceneLabels.css skull rules', () => {
  const css = readFileSync(resolve(__dirname, 'SceneLabels.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

  it('takes no pointer events, uses tokens only and has no colour literal', () => {
    expect(css).toMatch(/\.scene-skull\s*\{[^}]*pointer-events:\s*none/);
    expect(css).toMatch(/\.scene-skull[^{]*\{[^}]*var\(--font-size-xs\)/);
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(css).not.toMatch(/rgba?\(/);
  });
});
