// Thin Three.js layer: turns a SceneSpec into a three.js scene. It reads only the SceneSpec and the
// RendererPalette, never the Design or Check_Result (Req 3.8). Every colour comes from a SceneObject's
// `colour` or from the palette, so this file contains no colour literals (Req 9.1).
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { PRESET_VERTICAL_FOV_DEG } from './cameraPresets';
import type { CameraPose } from './cameraPresets';
import type { RendererPalette } from './sceneColours';
import { pageAngleToSceneDirection } from './sceneMapping';
import type { LotBoundingBox, SceneObject, SceneSpec } from './sceneTypes';

export interface ThreeRendererProps {
  scene: SceneSpec;
  palette: RendererPalette;
  cameraPose: CameraPose;
  /** The camera jumps to `cameraPose` whenever this changes (Req 3.7). */
  designId: string;
  reducedMotion: boolean;
  onHover: (object: SceneObject | null) => void;
  onCameraChange?: (pose: CameraPose) => void;
  onWebGLUnavailable?: () => void;
}

// ---------------------------------------------------------------------------------------------
// Disposal helpers (exported so tests can exercise them with `three` mocked)
// ---------------------------------------------------------------------------------------------

interface Disposable {
  dispose?: () => void;
}

function disposeMaterial(material: unknown): void {
  if (!material || typeof material !== 'object') return;
  for (const value of Object.values(material as Record<string, unknown>)) {
    if (value && typeof value === 'object' && (value as { isTexture?: boolean }).isTexture === true) {
      (value as Disposable).dispose?.();
    }
  }
  (material as Disposable).dispose?.();
}

/** Disposes every geometry, material and texture under `root` (including `root` itself). */
export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((node) => {
    const mesh = node as unknown as { geometry?: Disposable; material?: unknown };
    mesh.geometry?.dispose?.();
    if (Array.isArray(mesh.material)) mesh.material.forEach(disposeMaterial);
    else disposeMaterial(mesh.material);
  });
}

/** The one place the scene group is swapped: removes and disposes the old group, then adds the new one. */
export function swapSceneGroup(
  parent: THREE.Object3D,
  previous: THREE.Object3D | null,
  next: THREE.Object3D,
): void {
  if (previous) {
    parent.remove(previous);
    disposeObject3D(previous);
  }
  parent.add(next);
}

// ---------------------------------------------------------------------------------------------
// Geometry and material switches
// ---------------------------------------------------------------------------------------------

interface Part {
  geometry: THREE.BufferGeometry;
  x: number;
  y: number;
  z: number;
  rotY?: number;
  rotZ?: number;
  /** Trunks and similar: the object's colour, darkened. */
  dark?: boolean;
  /** Overrides the default wireframe flag of the object. */
  wireframe?: boolean;
}

const DEFAULT_RAILING_HEIGHT_M = 1.2;
const DEFAULT_SIZE_M = 1;
const FLAT_THICKNESS_M = 0.02;
const SLAT_DEPTH_M = 0.15;
const SLAT_THICKNESS_M = 0.05;
const SLAT_PITCH_M = 0.25;
const RAIL_THICKNESS_M = 0.04;
const GATE_GAP_M = 0.5;
const TRUNK_RADIUS_M = 0.08;
const DARK_TONE = 0.55;
const BLADE_COUNT = 7;
const FROND_COUNT = 6;

function box(w: number, h: number, d: number): THREE.BufferGeometry {
  return new THREE.BoxGeometry(w, h, d);
}

function footprintShape(object: SceneObject): THREE.Shape | null {
  const fp = object.footprint;
  if (!fp || fp.length < 3) return null;
  const pts = fp.map((p) => new THREE.Vector2(p.x - object.position.x, -(p.z - object.position.z)));
  return new THREE.Shape(pts);
}

/** Extrudes the footprint upward from y = 0 (the object's own origin), `depth` metres tall. */
function extrudeFootprint(object: SceneObject, depth: number): THREE.BufferGeometry | null {
  const shape = footprintShape(object);
  if (!shape) return null;
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  return g;
}

function distanceToSegment(p: { x: number; z: number }, a: { x: number; z: number }, b: { x: number; z: number }): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len2 = dx * dx + dz * dz;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.z - (a.z + t * dz));
}

function railingParts(object: SceneObject): Part[] {
  const fp = object.footprint;
  if (!fp || fp.length < 2) return [];
  const h = object.dimensions.height && object.dimensions.height > 0 ? object.dimensions.height : DEFAULT_RAILING_HEIGHT_M;
  const parts: Part[] = [];
  for (let i = 0; i < fp.length; i += 1) {
    const a = fp[i];
    const b = fp[(i + 1) % fp.length];
    if (!a || !b) continue;
    if (object.gate && distanceToSegment(object.gate, a, b) < GATE_GAP_M) continue;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len === 0) continue;
    const rotY = -Math.atan2(b.z - a.z, b.x - a.x);
    const mx = (a.x + b.x) / 2 - object.position.x;
    const mz = (a.z + b.z) / 2 - object.position.z;
    for (const level of [h, h / 2]) {
      parts.push({ geometry: box(len, RAIL_THICKNESS_M, RAIL_THICKNESS_M), x: mx, y: level, z: mz, rotY });
    }
  }
  return parts;
}

function roofSlabParts(object: SceneObject): Part[] {
  const w = object.dimensions.width ?? DEFAULT_SIZE_M;
  const d = object.dimensions.depth ?? DEFAULT_SIZE_M;
  const h = object.dimensions.height ?? 0;
  if (object.solid === false) {
    return [{ geometry: box(w, SLAT_THICKNESS_M, d), x: 0, y: h, z: 0 }];
  }
  const count = Math.max(3, Math.round(d / SLAT_PITCH_M));
  const parts: Part[] = [];
  for (let i = 0; i < count; i += 1) {
    const z = count === 1 ? 0 : -d / 2 + (d * i) / (count - 1);
    parts.push({ geometry: box(w, SLAT_THICKNESS_M, SLAT_DEPTH_M), x: 0, y: h, z });
  }
  return parts;
}

function trunk(h: number): Part {
  const g = new THREE.CylinderGeometry(TRUNK_RADIUS_M, TRUNK_RADIUS_M * 1.4, h, 8);
  g.translate(0, h / 2, 0);
  return { geometry: g, x: 0, y: 0, z: 0, dark: true };
}

function plantParts(object: SceneObject): Part[] {
  const h = object.dimensions.height ?? DEFAULT_SIZE_M;
  const r = (object.dimensions.diameter ?? DEFAULT_SIZE_M) / 2;
  switch (object.shape) {
    case 'canopy_on_trunk': {
      const trunkH = h * 0.45;
      const canopyR = Math.max(r, 0.1);
      const ball = new THREE.SphereGeometry(canopyR, 14, 10);
      ball.scale(1, Math.max((h - trunkH) / 2 / canopyR, 0.2), 1);
      return [trunk(trunkH), { geometry: ball, x: 0, y: trunkH + (h - trunkH) / 2, z: 0 }];
    }
    case 'mound': {
      const g = new THREE.SphereGeometry(Math.max(r, 0.1), 12, 8, 0, Math.PI * 2, 0, Math.PI / 2);
      g.scale(1, h / Math.max(r, 0.1), 1);
      return [{ geometry: g, x: 0, y: 0, z: 0 }];
    }
    case 'blade_fan': {
      const parts: Part[] = [];
      for (let i = 0; i < BLADE_COUNT; i += 1) {
        const g = box(0.04, h, 0.01);
        g.translate(0, h / 2, 0);
        parts.push({ geometry: g, x: 0, y: 0, z: 0, rotY: (i / BLADE_COUNT) * Math.PI * 2, rotZ: 0.25 });
      }
      return parts;
    }
    case 'disc':
      return [{ geometry: new THREE.CylinderGeometry(Math.max(r, 0.1), Math.max(r, 0.1), 0.06, 16), x: 0, y: 0.03, z: 0 }];
    case 'frond_set': {
      const isTree = object.kind === 'tree';
      const trunkH = isTree ? h * 0.85 : 0;
      const len = Math.max(r, 0.15);
      const parts: Part[] = isTree ? [trunk(trunkH)] : [];
      const crownY = isTree ? trunkH : h * 0.6;
      for (let i = 0; i < FROND_COUNT; i += 1) {
        const g = box(len, 0.02, 0.12);
        g.translate(len / 2, 0, 0);
        parts.push({ geometry: g, x: 0, y: crownY, z: 0, rotY: (i / FROND_COUNT) * Math.PI * 2, rotZ: -0.3 });
      }
      return parts;
    }
    case 'cone_layers': {
      const trunkH = h * 0.15;
      const parts: Part[] = [trunk(trunkH)];
      const layers = 3;
      const layerH = (h - trunkH) / layers;
      for (let i = 0; i < layers; i += 1) {
        const radius = Math.max(r, 0.1) * (1 - i * 0.3);
        parts.push({
          geometry: new THREE.ConeGeometry(radius, layerH * 1.4, 12),
          x: 0,
          y: trunkH + layerH * i + layerH * 0.7,
          z: 0,
        });
      }
      return parts;
    }
    default:
      return [];
  }
}

function effectParts(object: SceneObject): Part[] {
  const s = object.dimensions.width ?? 0.4;
  switch (object.shape) {
    case 'skull':
      return [{ geometry: new THREE.SphereGeometry(s / 2, 10, 8), x: 0, y: 0, z: 0 }];
    case 'bang':
      return [
        { geometry: new THREE.CylinderGeometry(s * 0.1, s * 0.15, s * 0.6, 8), x: 0, y: s * 0.15, z: 0 },
        { geometry: new THREE.SphereGeometry(s * 0.12, 8, 6), x: 0, y: -s * 0.3, z: 0 },
      ];
    case 'eyes':
      return [-1, 1].map((side) => ({
        geometry: new THREE.SphereGeometry(s * 0.12, 8, 6),
        x: side * s * 0.25,
        y: 0,
        z: 0,
      }));
    default:
      return [];
  }
}

/** The one place a SceneShape becomes geometry. Every member of the union is handled. */
function geometryFor(object: SceneObject): Part[] {
  const shape = object.shape;
  switch (shape) {
    case 'polygon_flat': {
      const g = extrudeFootprint(object, FLAT_THICKNESS_M);
      return g ? [{ geometry: g, x: 0, y: 0, z: 0 }] : [];
    }
    case 'polygon_extrusion': {
      if (object.zeroArea) return [];
      const g = extrudeFootprint(object, Math.max(object.dimensions.height ?? 0, FLAT_THICKNESS_M));
      return g ? [{ geometry: g, x: 0, y: 0, z: 0 }] : [];
    }
    case 'railing':
      return railingParts(object);
    case 'roof_slab':
      return roofSlabParts(object);
    case 'canopy_on_trunk':
    case 'mound':
    case 'blade_fan':
    case 'disc':
    case 'frond_set':
    case 'cone_layers':
      return plantParts(object);
    case 'panel': {
      const { width = 1, height = 1.2, depth = 0.05 } = object.dimensions;
      return [{ geometry: box(width, height, depth), x: 0, y: 0, z: 0 }];
    }
    case 'skull':
    case 'bang':
    case 'eyes':
      return effectParts(object);
    default: {
      const unreachable: never = shape;
      return unreachable;
    }
  }
}

function materialFor(object: SceneObject, part: Part): THREE.MeshStandardMaterial {
  const colour = new THREE.Color(object.colour);
  if (part.dark) colour.multiplyScalar(DARK_TONE);
  const opacity = object.opacity ?? 1;
  const isWater = object.material === 'water';
  const openRoof = object.shape === 'roof_slab' && object.solid === false;
  return new THREE.MeshStandardMaterial({
    color: colour,
    transparent: opacity < 1,
    opacity,
    depthWrite: opacity >= 1,
    wireframe: part.wireframe ?? (object.wireframe === true || openRoof),
    roughness: isWater ? 0.2 : 0.85,
    metalness: 0,
    side: object.shape === 'polygon_flat' || object.shape === 'panel' ? THREE.DoubleSide : THREE.FrontSide,
  });
}

function buildObjectGroup(object: SceneObject): THREE.Group {
  const group = new THREE.Group();
  group.position.set(object.position.x, object.position.y, object.position.z);
  group.userData = { sceneObject: object };
  if (object.drooping) group.scale.y = 0.7;
  if (object.kind === 'window' && object.facingPageAngleDeg !== undefined) {
    const dir = pageAngleToSceneDirection(object.facingPageAngleDeg);
    group.rotation.y = Math.atan2(dir.x, dir.z);
  }
  const flat = object.kind === 'ground' || object.kind === 'bed' || object.receivesShadow;
  for (const part of geometryFor(object)) {
    const mesh = new THREE.Mesh(part.geometry, materialFor(object, part));
    mesh.position.set(part.x, part.y, part.z);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.set(0, part.rotY ?? 0, part.rotZ ?? 0);
    mesh.castShadow = object.castsShadow;
    mesh.receiveShadow = flat && object.receivesShadow;
    mesh.userData = { sceneObject: object };
    group.add(mesh);
  }
  return group;
}

/** Builds one group per SceneObject under one root group. Under `reducedMotion` every Effect stays a static object. */
function buildSceneGroup(spec: SceneSpec): THREE.Group {
  const root = new THREE.Group();
  for (const object of spec.objects) root.add(buildObjectGroup(object));
  return root;
}

// ---------------------------------------------------------------------------------------------
// Lights, fog, limits
// ---------------------------------------------------------------------------------------------

function lotDiagonal(box: LotBoundingBox): number {
  return Math.max(Math.hypot(box.maxX - box.minX, box.maxY - box.minY), 1);
}

const NIGHT_LIGHT_INTENSITY = 0.25;
const SUN_INTENSITY = 1.6;
const AMBIENT_INTENSITY = 0.6;

function buildLights(spec: SceneSpec, palette: RendererPalette): THREE.Group {
  const lights = new THREE.Group();
  const diag = lotDiagonal(spec.lotBoundingBox);
  lights.add(new THREE.AmbientLight(new THREE.Color(palette.ambientColour), AMBIENT_INTENSITY));
  const dir = spec.sun.direction;
  if (spec.sun.available && dir) {
    const sunUp = spec.sun.sunUp;
    const sun = new THREE.DirectionalLight(new THREE.Color(palette.sunColour), sunUp ? SUN_INTENSITY : NIGHT_LIGHT_INTENSITY);
    sun.position.set(dir.x * diag, Math.max(dir.y, 0.2) * diag, dir.z * diag);
    sun.target.position.set(0, 0, 0);
    sun.castShadow = sunUp;
    if (sunUp) {
      const half = diag / 2;
      const cam = sun.shadow.camera;
      cam.left = -half;
      cam.right = half;
      cam.top = half;
      cam.bottom = -half;
      cam.near = 0.1;
      cam.far = diag * 4;
      cam.updateProjectionMatrix();
      sun.shadow.mapSize.set(2048, 2048);
    }
    lights.add(sun);
    lights.add(sun.target);
  }
  return lights;
}

// ---------------------------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------------------------

interface Runtime {
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  scene: THREE.Scene;
  canvas: HTMLCanvasElement;
  raycaster: THREE.Raycaster;
  sceneGroup: THREE.Object3D | null;
  lightGroup: THREE.Object3D | null;
  frame: number | null;
  animated: THREE.Object3D[];
  render: () => void;
}

function poseOf(camera: THREE.Camera, controls: OrbitControls): CameraPose {
  return {
    position: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
    target: { x: controls.target.x, y: controls.target.y, z: controls.target.z },
  };
}

const BOB_AMPLITUDE_M = 0.05;
const BOB_SPEED = 0.002;

export function ThreeRenderer(props: ThreeRendererProps) {
  const { scene, palette, cameraPose, designId, reducedMotion } = props;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const runtimeRef = useRef<Runtime | null>(null);
  const callbacks = useRef(props);
  callbacks.current = props;
  const latestPose = useRef(cameraPose);
  latestPose.current = cameraPose;

  // Mount: renderer, camera, controls, listeners. Torn down on unmount (Req 3.5).
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      callbacks.current.onWebGLUnavailable?.();
      return undefined;
    }

    const canvas = renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(canvas);

    const threeScene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(PRESET_VERTICAL_FOV_DEG, 1, 0.1, 1000);
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = false;
    controls.autoRotate = false;
    controls.maxPolarAngle = Math.PI / 2;
    controls.minPolarAngle = 0;

    const rt: Runtime = {
      renderer,
      camera,
      controls,
      scene: threeScene,
      canvas,
      raycaster: new THREE.Raycaster(),
      sceneGroup: null,
      lightGroup: null,
      frame: null,
      animated: [],
      render: () => renderer.render(threeScene, camera),
    };
    runtimeRef.current = rt;

    const resize = (): void => {
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      renderer.setPixelRatio(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      rt.render();
    };

    const onControlsChange = (): void => {
      rt.render();
      callbacks.current.onCameraChange?.(poseOf(camera, controls));
    };
    controls.addEventListener('change', onControlsChange);

    const onPointerMove = (e: PointerEvent): void => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -(((e.clientY - rect.top) / rect.height) * 2 - 1),
      );
      rt.raycaster.setFromCamera(ndc, camera);
      const group = rt.sceneGroup;
      const hits = group ? rt.raycaster.intersectObjects(group.children, true) : [];
      const first = hits[0];
      const hit = first ? (first.object.userData as { sceneObject?: SceneObject }).sceneObject : undefined;
      callbacks.current.onHover(hit ?? null);
    };
    const onPointerLeave = (): void => callbacks.current.onHover(null);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerleave', onPointerLeave);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(resize);
      observer.observe(container);
    }
    window.addEventListener('resize', resize);
    resize();

    return () => {
      if (rt.frame !== null) cancelAnimationFrame(rt.frame);
      rt.frame = null;
      window.removeEventListener('resize', resize);
      observer?.disconnect();
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      controls.removeEventListener('change', onControlsChange);
      controls.dispose();
      if (rt.sceneGroup) disposeObject3D(rt.sceneGroup);
      if (rt.lightGroup) disposeObject3D(rt.lightGroup);
      rt.sceneGroup = null;
      rt.lightGroup = null;
      threeScene.clear();
      renderer.dispose();
      canvas.remove();
      runtimeRef.current = null;
    };
  }, []);

  // Rebuild: scene or palette changed. The camera is not touched here (Req 3.6).
  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt) return;
    const diag = lotDiagonal(scene.lotBoundingBox);
    const nextGroup = buildSceneGroup(scene);
    swapSceneGroup(rt.scene, rt.sceneGroup, nextGroup);
    rt.sceneGroup = nextGroup;
    const nextLights = buildLights(scene, palette);
    swapSceneGroup(rt.scene, rt.lightGroup, nextLights);
    rt.lightGroup = nextLights;

    rt.scene.background = new THREE.Color(palette.background);
    rt.scene.fog = new THREE.Fog(
      new THREE.Color(palette.fogColour),
      diag * palette.fogNearFactor,
      diag * palette.fogFarFactor,
    );
    rt.camera.far = diag * palette.fogFarFactor * 2;
    rt.camera.updateProjectionMatrix();
    rt.controls.minDistance = 0.5;
    rt.controls.maxDistance = diag * 3;

    // Effects bob gently unless reduced motion is on; then they are static and nothing loops (Req 8.11).
    if (rt.frame !== null) cancelAnimationFrame(rt.frame);
    rt.frame = null;
    rt.animated = reducedMotion
      ? []
      : nextGroup.children.filter((g) => (g.children[0]?.userData as { sceneObject?: SceneObject } | undefined)?.sceneObject?.kind === 'effect');
    const baseY = rt.animated.map((g) => g.position.y);
    const tick = (time: number): void => {
      rt.animated.forEach((g, i) => {
        g.position.y = (baseY[i] ?? 0) + Math.sin(time * BOB_SPEED) * BOB_AMPLITUDE_M;
      });
      rt.render();
      rt.frame = requestAnimationFrame(tick);
    };
    if (rt.animated.length > 0) rt.frame = requestAnimationFrame(tick);
    rt.render();
  }, [scene, palette, reducedMotion]);

  // Camera: applied on mount, when the pose values change (preset buttons) and when designId changes (Req 3.7).
  const poseKey = [
    cameraPose.position.x,
    cameraPose.position.y,
    cameraPose.position.z,
    cameraPose.target.x,
    cameraPose.target.y,
    cameraPose.target.z,
  ].join(',');
  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt) return;
    const pose = latestPose.current;
    rt.camera.position.set(pose.position.x, pose.position.y, pose.position.z);
    rt.controls.target.set(pose.target.x, pose.target.y, pose.target.z);
    rt.controls.update();
    rt.render();
  }, [poseKey, designId]);

  return <div ref={containerRef} style={{ width: '100%', height: '100%' }} data-testid="three-renderer" />;
}

export default ThreeRenderer;
