// Feature: designer-polish (task 21.5). Labels are DOM elements in an overlay: shown only when the text fits the
// object's width on screen, hidden when it does not or when the anchor is behind the camera, and they take no
// pointer events.
// **Validates: Requirements 10.1, 10.4, 10.5, 10.6, 10.9, 10.10**
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { heroView } from './cameraPresets';
import type { RendererPalette } from './sceneColours';
import type { SceneLabel, SceneSpec } from './sceneTypes';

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
  // The fake keeps the target it is given and points the camera at it on update(), as the real controls do.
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

const lot = [
  { x: -10, z: -10 },
  { x: 10, z: -10 },
  { x: 10, z: 10 },
  { x: -10, z: 10 },
];
const tiny = [
  { x: -0.1, z: -0.1 },
  { x: 0.1, z: -0.1 },
  { x: 0.1, z: 0.1 },
  { x: -0.1, z: 0.1 },
];

function label(id: string, text: string, footprint: SceneLabel['footprint'], anchor = { x: 0, y: 0.6, z: 0 }): SceneLabel {
  return { id, kind: 'bed', text, anchor, footprint };
}

function spec(labels: SceneLabel[]): SceneSpec {
  return {
    objects: [],
    labels,
    sun: { available: false, sunUp: false },
    fog: { near: 10, far: 50 },
    lotBoundingBox: BOX,
    northPageAngleDeg: 0,
    warnings: [],
  };
}

const el = (c: HTMLElement, id: string) => c.querySelector<HTMLElement>(`[data-label-id="${id}"]`)!;

function draw(labels: SceneLabel[]) {
  return render(<ThreeRenderer scene={spec(labels)} palette={palette} cameraPose={pose} designId="d" reducedMotion onHover={() => {}} />);
}

describe('3D labels in the overlay', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
  });
  afterEach(() => vi.restoreAllMocks());

  it('makes one element per label, with its text, in an overlay hidden from assistive technology', () => {
    const { container } = draw([label('a', 'Front lawn', lot), label('b', 'Herb bed', lot)]);
    const overlay = container.querySelector('.scene-labels')!;
    expect(overlay.getAttribute('aria-hidden')).toBe('true');
    expect(overlay.querySelectorAll('.scene-label')).toHaveLength(2);
    expect(el(container, 'a').textContent).toBe('Front lawn');
    expect(el(container, 'b').textContent).toBe('Herb bed');
  });

  it('shows a label whose text fits the footprint on screen, at a screen position', () => {
    const { container } = draw([label('a', 'Lawn', lot)]);
    const e = el(container, 'a');
    expect(e.style.display).toBe('');
    expect(e.style.transform).toMatch(/translate\(-?[\d.]+px, -?[\d.]+px\)/);
  });

  it('hides a label that does not fit its footprint on screen', () => {
    const { container } = draw([label('a', 'A name far too long for a tiny object', tiny)]);
    expect(el(container, 'a').style.display).toBe('none');
  });

  it('hides a label whose anchor is behind the camera', () => {
    const behind = {
      x: pose.position.x + (pose.position.x - pose.target.x),
      y: pose.position.y + (pose.position.y - pose.target.y),
      z: pose.position.z + (pose.position.z - pose.target.z),
    };
    const { container } = draw([label('a', 'Lawn', lot, behind)]);
    expect(el(container, 'a').style.display).toBe('none');
  });

  it('replaces the labels when the scene changes, and removes them on unmount', () => {
    const { container, rerender, unmount } = draw([label('a', 'One', lot)]);
    rerender(<ThreeRenderer scene={spec([label('b', 'Two', lot), label('c', 'Three', lot)])} palette={palette} cameraPose={pose} designId="d" reducedMotion onHover={() => {}} />);
    expect(container.querySelector('[data-label-id="a"]')).toBeNull();
    expect(container.querySelectorAll('.scene-label')).toHaveLength(2);
    unmount();
    expect(document.querySelectorAll('.scene-label')).toHaveLength(0);
  });

  it('does not throw for a scene with no labels', () => {
    const { container } = draw([]);
    expect(container.querySelectorAll('.scene-label')).toHaveLength(0);
  });
});

describe('SceneLabels.css', () => {
  const css = readFileSync(resolve(__dirname, 'SceneLabels.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

  it('takes no pointer events, on the overlay and on each label', () => {
    expect(css).toMatch(/\.scene-labels\s*\{[^}]*pointer-events:\s*none/);
    expect(css).toMatch(/\.scene-label\s*\{[^}]*pointer-events:\s*none/);
  });

  it('uses the Theme_File label tokens and no colour literal', () => {
    expect(css).toMatch(/var\(--color-scene-label-text\)/);
    expect(css).toMatch(/var\(--color-scene-label-bg\)/);
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(css).not.toMatch(/rgba?\(/);
  });
});
