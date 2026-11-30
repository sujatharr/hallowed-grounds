// Rebuild disposal: when the SceneSpec changes, every geometry and material of the previous build is
// disposed exactly once and none of the new build's are (Req 3.4). Only WebGLRenderer and OrbitControls
// are faked; real three geometries and materials are used, with `dispose` spied on the prototypes.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import type * as THREE from 'three';
import type { CameraPose } from './cameraPresets';
import type { RendererPalette } from './sceneColours';
import type { SceneObject, SceneSpec } from './sceneTypes';

// The last scene passed to the fake renderer's render(), shared with the hoisted mock factory.
const hoisted = vi.hoisted(() => ({
  current: null as unknown,
  renderers: [] as Array<{ domElement: HTMLCanvasElement; dispose: () => void }>,
  controls: [] as Array<{ dispose: () => void; addEventListener: () => void; removeEventListener: () => void }>,
}));

vi.mock('three', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('three');
  function FakeWebGLRenderer(this: Record<string, unknown>): void {
    this.domElement = document.createElement('canvas');
    this.shadowMap = { enabled: false, type: 0 };
    this.setSize = () => undefined;
    this.setPixelRatio = () => undefined;
    this.dispose = vi.fn();
    this.render = (scene: unknown) => {
      hoisted.current = scene;
    };
    hoisted.renderers.push(this as never);
  }
  return { ...actual, WebGLRenderer: FakeWebGLRenderer };
});

vi.mock('three/examples/jsm/controls/OrbitControls.js', () => {
  function FakeOrbitControls(this: Record<string, unknown>): void {
    this.target = { x: 0, y: 0, z: 0, set: () => undefined };
    this.addEventListener = vi.fn();
    this.removeEventListener = vi.fn();
    this.update = () => undefined;
    this.dispose = vi.fn();
    hoisted.controls.push(this as never);
  }
  return { OrbitControls: FakeOrbitControls };
});

const palette: RendererPalette = {
  background: '#101010',
  fogColour: '#202020',
  fogNearFactor: 3,
  fogFarFactor: 8,
  ambientColour: '#303030',
  sunColour: '#ffeecc',
};
const pose: CameraPose = { position: { x: 5, y: 5, z: 5 }, target: { x: 0, y: 0, z: 0 } };

function base(over: Partial<SceneObject> & Pick<SceneObject, 'id' | 'kind' | 'shape'>): SceneObject {
  return {
    position: { x: 0, y: 0, z: 0 },
    dimensions: {},
    colour: '#336633',
    castsShadow: true,
    receivesShadow: false,
    effects: [],
    sourceId: over.id,
    label: { name: over.id },
    ...over,
  };
}

function spec(objects: SceneObject[]): SceneSpec {
  return {
    objects,
    sun: { available: false, sunUp: false },
    fog: { near: 10, far: 50 },
    lotBoundingBox: { minX: 0, minY: 0, maxX: 10, maxY: 10 },
    northPageAngleDeg: 0,
    warnings: [],
  };
}

const square = [
  { x: -2, z: -2 },
  { x: 2, z: -2 },
  { x: 2, z: 2 },
  { x: -2, z: 2 },
];

const first = spec([
  base({ id: 'tree1', kind: 'tree', shape: 'canopy_on_trunk', dimensions: { height: 4, diameter: 2 } }),
  base({ id: 'fence1', kind: 'structure', shape: 'railing', footprint: square, dimensions: { height: 1.2 } }),
  base({ id: 'lawn', kind: 'ground', shape: 'polygon_flat', footprint: square }),
]);
const second = spec([
  base({ id: 'tree2', kind: 'tree', shape: 'cone_layers', dimensions: { height: 3, diameter: 1.5 } }),
  base({ id: 'bed1', kind: 'bed', shape: 'polygon_extrusion', footprint: square, dimensions: { height: 0.2 } }),
]);

function collect(): { geometries: Set<THREE.BufferGeometry>; materials: Set<THREE.Material> } {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  (hoisted.current as THREE.Scene).traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    geometries.add(mesh.geometry);
    const m = mesh.material;
    (Array.isArray(m) ? m : [m]).forEach((x) => materials.add(x));
  });
  return { geometries, materials };
}

describe('ThreeRenderer rebuild disposal', () => {
  const disposed = new Map<object, number>();

  beforeEach(async () => {
    const THREE = await import('three');
    disposed.clear();
    hoisted.current = null;
    vi.spyOn(THREE.BufferGeometry.prototype, 'dispose').mockImplementation(function (this: object) {
      disposed.set(this, (disposed.get(this) ?? 0) + 1);
    });
    vi.spyOn(THREE.Material.prototype, 'dispose').mockImplementation(function (this: object) {
      disposed.set(this, (disposed.get(this) ?? 0) + 1);
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('disposes each previous geometry and material once, and none of the new ones', async () => {
    const { default: ThreeRenderer } = await import('./ThreeRenderer');
    const props = { palette, cameraPose: pose, designId: 'd1', reducedMotion: true, onHover: vi.fn() };
    const { rerender } = render(<ThreeRenderer scene={first} {...props} />);
    const before = collect();
    expect(before.geometries.size).toBeGreaterThan(5);
    expect(before.materials.size).toBe(before.geometries.size);
    expect(disposed.size).toBe(0);

    rerender(<ThreeRenderer scene={second} {...props} />);
    const after = collect();

    for (const g of before.geometries) expect(disposed.get(g)).toBe(1);
    for (const m of before.materials) expect(disposed.get(m)).toBe(1);
    for (const g of after.geometries) expect(disposed.has(g)).toBe(false);
    for (const m of after.materials) expect(disposed.has(m)).toBe(false);
    for (const g of after.geometries) expect(before.geometries.has(g)).toBe(false);
  });
});

describe('ThreeRenderer unmount disposal', () => {
  const disposed = new Map<object, number>();

  beforeEach(async () => {
    const THREE = await import('three');
    disposed.clear();
    hoisted.current = null;
    hoisted.renderers.length = 0;
    hoisted.controls.length = 0;
    vi.spyOn(THREE.BufferGeometry.prototype, 'dispose').mockImplementation(function (this: object) {
      disposed.set(this, (disposed.get(this) ?? 0) + 1);
    });
    vi.spyOn(THREE.Material.prototype, 'dispose').mockImplementation(function (this: object) {
      disposed.set(this, (disposed.get(this) ?? 0) + 1);
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('disposes geometry, materials, renderer and controls and removes listeners and the animation frame', async () => {
    // Animation frame stubs: the callback is never run, only the ids are tracked.
    let lastId = 0;
    const raf = vi.fn(() => {
      lastId += 1;
      return lastId;
    });
    const caf = vi.fn();
    vi.stubGlobal('requestAnimationFrame', raf);
    vi.stubGlobal('cancelAnimationFrame', caf);

    const disconnect = vi.fn();
    function FakeResizeObserver(this: Record<string, unknown>): void {
      this.observe = () => undefined;
      this.unobserve = () => undefined;
      this.disconnect = disconnect;
    }
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);

    // Record every listener added and removed on the window and on any element.
    const added: Array<{ target: unknown; type: string; fn: unknown }> = [];
    const removed: Array<{ target: unknown; type: string; fn: unknown }> = [];
    const proto = EventTarget.prototype;
    const origAdd = proto.addEventListener;
    const origRemove = proto.removeEventListener;
    vi.spyOn(proto, 'addEventListener').mockImplementation(function (this: EventTarget, type: string, fn: never, o?: never) {
      added.push({ target: this, type, fn });
      return origAdd.call(this, type, fn, o);
    } as never);
    vi.spyOn(proto, 'removeEventListener').mockImplementation(function (this: EventTarget, type: string, fn: never, o?: never) {
      removed.push({ target: this, type, fn });
      return origRemove.call(this, type, fn, o);
    } as never);

    // jsdom's window has its own add/removeEventListener, so spy on it directly as well.
    const winAdd = window.addEventListener;
    const winRemove = window.removeEventListener;
    vi.spyOn(window, 'addEventListener').mockImplementation(function (this: Window, type: string, fn: never, o?: never) {
      added.push({ target: window, type, fn });
      return winAdd.call(this, type, fn, o);
    } as never);
    vi.spyOn(window, 'removeEventListener').mockImplementation(function (this: Window, type: string, fn: never, o?: never) {
      removed.push({ target: window, type, fn });
      return winRemove.call(this, type, fn, o);
    } as never);

    const { default: ThreeRenderer } = await import('./ThreeRenderer');
    const withEffect = spec([
      base({ id: 'tree1', kind: 'tree', shape: 'canopy_on_trunk', dimensions: { height: 4, diameter: 2 } }),
      base({ id: 'fence1', kind: 'structure', shape: 'railing', footprint: square, dimensions: { height: 1.2 } }),
      base({ id: 'lawn', kind: 'ground', shape: 'polygon_flat', footprint: square }),
      base({ id: 'skull1', kind: 'effect', shape: 'skull', dimensions: { width: 0.4 } }),
    ]);
    withEffect.sun = { available: true, sunUp: true, direction: { x: 0.3, y: 0.8, z: 0.5 } };
    const props = { palette, cameraPose: pose, designId: 'd1', reducedMotion: false, onHover: vi.fn() };
    const { unmount } = render(<ThreeRenderer scene={withEffect} {...props} />);

    expect(raf).toHaveBeenCalled();
    const renderer = hoisted.renderers[0]!;
    const controls = hoisted.controls[0]!;
    const canvas = renderer.domElement;
    const { geometries, materials } = collect();
    expect(geometries.size).toBeGreaterThan(5);
    expect(disposed.size).toBe(0);
    const lastRequested = lastId;

    unmount();

    // Animation frame
    expect(caf).toHaveBeenCalledWith(lastRequested);
    // Listeners: each one added on the window or the canvas is removed with the same function.
    const wanted: Array<[unknown, string]> = [
      [window, 'resize'],
      [canvas, 'pointermove'],
      [canvas, 'pointerleave'],
    ];
    for (const [target, type] of wanted) {
      const add = added.find((a) => a.target === target && a.type === type);
      expect(add, `${type} listener was added`).toBeDefined();
      expect(removed.some((r) => r.target === target && r.type === type && r.fn === add!.fn)).toBe(true);
    }
    // Controls and observer
    expect(controls.dispose).toHaveBeenCalledTimes(1);
    expect(controls.removeEventListener).toHaveBeenCalledTimes(1);
    expect(disconnect).toHaveBeenCalledTimes(1);
    // Renderer
    expect(renderer.dispose).toHaveBeenCalledTimes(1);
    // Every geometry and material, exactly once
    for (const g of geometries) expect(disposed.get(g)).toBe(1);
    for (const m of materials) expect(disposed.get(m)).toBe(1);
  });
});
