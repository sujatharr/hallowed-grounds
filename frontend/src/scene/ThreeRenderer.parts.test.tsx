// Feature: designer-polish (task 20.5). The Three_Layer draws the parts of a plant, keeps the fill and the
// source id on every mesh, and falls back to the old geometry when there are no parts.
// **Validates: Requirements 11.11, 11.12, 11.13**
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import type * as THREE from 'three';
import type { CameraPose } from './cameraPresets';
import { plantParts } from './plantParts';
import type { RendererPalette } from './sceneColours';
import type { SceneObject, SceneSpec } from './sceneTypes';

const hoisted = vi.hoisted(() => ({ current: null as unknown }));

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
  ambientIntensity: 0.6,
  hemisphereIntensity: 0.25,
};
const pose: CameraPose = { position: { x: 5, y: 5, z: 5 }, target: { x: 0, y: 0, z: 0 } };

function plant(form: Parameters<typeof plantParts>[0], over: Partial<SceneObject> = {}): SceneObject {
  return {
    id: `p-${form}`,
    kind: 'plant',
    shape: 'canopy_on_trunk',
    position: { x: 0, y: 0.2, z: 0 },
    dimensions: { diameter: 1.4, height: 1.2 },
    colour: '#336633',
    castsShadow: true,
    receivesShadow: false,
    effects: [],
    fill: 'normal',
    sourceId: `p-${form}`,
    label: { name: form },
    parts: plantParts(form, 1.4, 1.2, 7),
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

function meshesOf(id: string): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  (hoisted.current as THREE.Scene).traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (mesh.isMesh && (mesh.userData as { sceneObject?: SceneObject }).sceneObject?.id === id) out.push(mesh);
  });
  return out;
}

function draw(objects: SceneObject[]) {
  render(
    <ThreeRenderer scene={spec(objects)} palette={palette} cameraPose={pose} designId="d" reducedMotion onHover={() => {}} />,
  );
}

describe('ThreeRenderer draws plant parts', () => {
  beforeEach(() => {
    hoisted.current = null;
  });

  it('makes one mesh per part, and two per frond (an arch), for every form', () => {
    for (const form of ['canopy', 'flowering', 'herb', 'strappy', 'groundcover', 'fern'] as const) {
      const p = plant(form);
      draw([p]);
      const fronds = p.parts!.filter((x) => x.kind === 'frond').length;
      expect(meshesOf(p.id).length, form).toBe(p.parts!.length + fronds);
    }
  });

  it('keeps the source object on every mesh, so hover and selection find the plant', () => {
    const p = plant('flowering');
    draw([p]);
    for (const mesh of meshesOf(p.id)) expect((mesh.userData as { sceneObject: SceneObject }).sceneObject.sourceId).toBe(p.sourceId);
  });

  it('colours flower dots with their own colour and everything else with the object colour', () => {
    const parts = plantParts('flowering', 1.4, 1.2, 7).map((x) => (x.kind === 'dot' ? { ...x, colour: '#ff00ff' } : x));
    const p = plant('flowering', { parts });
    draw([p]);
    const colours = meshesOf(p.id).map((m) => (m.material as THREE.MeshStandardMaterial).color.getHexString());
    expect(colours.filter((c) => c === 'ff00ff')).toHaveLength(parts.filter((x) => x.kind === 'dot').length);
    expect(colours.filter((c) => c === '336633').length).toBe(parts.filter((x) => x.kind === 'ellipsoid').length);
  });

  it('applies the ghost opacity to every part of a ghost plant', () => {
    const p = plant('herb', { fill: 'ghost', opacity: 0.35 });
    draw([p]);
    for (const mesh of meshesOf(p.id)) {
      const m = mesh.material as THREE.MeshStandardMaterial;
      expect(m.transparent).toBe(true);
      expect(m.opacity).toBeCloseTo(0.35, 9);
    }
  });

  it('draws a droop on the whole group of a wilting plant', () => {
    const p = plant('canopy', { fill: 'brown', drooping: true });
    draw([p]);
    const mesh = meshesOf(p.id)[0]!;
    expect(mesh.parent!.scale.y).toBeCloseTo(0.7, 9);
  });

  it('falls back to the old geometry for a plant with no parts, and for a tree', () => {
    const noParts = plant('canopy', { id: 'old', sourceId: 'old', parts: undefined, shape: 'mound' });
    const tree = plant('canopy', { id: 'tree', sourceId: 'tree', kind: 'tree', shape: 'canopy_on_trunk', parts: undefined });
    draw([noParts, tree]);
    expect(meshesOf('old').length).toBe(1); // the mound
    expect(meshesOf('tree').length).toBe(2); // trunk and crown
  });
});
