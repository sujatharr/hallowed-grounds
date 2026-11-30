// Test data only. Copies the orientation facts of the server's "My yard" fixture
// (northAngle 90, Bedroom at x 6.9-11.5, y 22.9-24.3, south window on its left wall,
// west window on its top wall, pool and fence at y 25.3-29.5). The frontend never imports
// from outside frontend/, so it keeps its own small copy. The check values (270, 0 and 90
// degrees) are the literals proved by src/checkDesign.sceneView.anchored.test.ts.
import type { CheckResult, Design, Point } from '../api/types';

const box = (x0: number, x1: number, y0: number, y1: number): Point[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

export const MY_YARD_LITE: Design = {
  id: 'my-yard',
  name: 'My yard',
  postcode: '4000',
  northAngle: 90,
  lotBoundary: box(0, 20, 0, 32),
  structures: [
    { id: 'house', name: 'House', type: 'house', polygon: box(6.9, 17, 5.3, 22.9), keep: true },
    { id: 'room', name: 'New room', type: 'house', polygon: box(6.9, 11.5, 22.9, 24.3) },
    { id: 'pool', name: 'Pool', type: 'pool', polygon: box(7.3, 16.8, 25.4, 29.4), keep: true },
    { id: 'fence', name: 'Pool fence', type: 'pool_fence', polygon: box(7, 17, 25.3, 29.5), keep: true },
  ],
  beds: [],
  plantPlacements: [],
  windows: [
    { id: 'w-west', name: 'Room west window', structureId: 'room', position: [9.2, 24.3], facing: 'west' },
    { id: 'w-south', name: 'Room south window', structureId: 'room', position: [6.9, 23.6], facing: 'south' },
  ],
};

export const MY_YARD_LITE_CHECK: CheckResult = {
  beds: [],
  warnings: [],
  unknownPlantIds: [],
  plants: {},
  location: { lat: -27.47, lon: 153.02, fallback: false },
  structureHeights: { house: 5, room: 5, pool: 0, fence: 1.2 },
  sceneSun: {
    summer: { altitudeDeg: 85, pageAngleDeg: 270, sunUp: true },
    winter: { altitudeDeg: 40, pageAngleDeg: 90, sunUp: true },
  },
  windowViews: { 'w-west': 0, 'w-south': 270 },
};
