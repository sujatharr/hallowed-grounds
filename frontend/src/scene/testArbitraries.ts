import fc from 'fast-check';
import type {
  Bed,
  CheckResult,
  Design,
  Facing,
  PlantPlacement,
  Structure,
  StructureType,
  Tree,
  Warning,
  Window,
} from '../api/types';
import { WARNING_KINDS } from '../api/types';
import type { ColourMap } from './sceneTypes';

export const colours: ColourMap = {
  'color-bg': 'c-bg',
  'color-lawn': 'c-lawn',
  'color-structure-fallback': 'c-fallback',
  'color-tree-canopy': 'c-tree',
  'color-window-mark': 'c-window',
  'color-plant-wilt-fill': 'c-wilt',
  'color-plant-ghost-fill': 'c-ghost',
  'color-skull-fill': 'c-skull',
  'color-effect-glyph': 'c-glyph',
  'color-effect-eyes': 'c-eyes',
};

const STRUCTURE_TYPES: StructureType[] = [
  'house', 'shed', 'fence', 'water_tank', 'compost_bin', 'patio', 'path', 'seating',
  'netted_enclosure', 'shade_house', 'glasshouse', 'pool', 'pool_fence', 'garage',
  'deck', 'gazebo', 'louvred_roof', 'lawn',
];
const FACINGS: Facing[] = [
  'north', 'north_east', 'east', 'south_east', 'south', 'south_west', 'west', 'north_west',
];

const coord = fc.double({ min: 0, max: 40, noNaN: true });
const point = fc.tuple(coord, coord);
const polygon = fc.array(point, { minLength: 0, maxLength: 6 });

const bedArb = (id: string): fc.Arbitrary<Bed> =>
  fc.record({
    id: fc.constant(id),
    name: fc.constant(id),
    polygon,
    surface: fc.constantFrom('mulch' as const, 'gravel' as const),
    edging: fc.option(fc.constantFrom('none' as const, 'steel' as const, 'brick' as const, 'timber' as const, 'stone' as const), { nil: undefined }),
  });

const structureArb = (id: string): fc.Arbitrary<Structure> =>
  fc.record({
    id: fc.constant(id),
    name: fc.constant(id),
    type: fc.constantFrom(...STRUCTURE_TYPES),
    polygon,
    height: fc.option(fc.double({ min: 0, max: 30, noNaN: true }), { nil: undefined }),
    louvreState: fc.option(fc.constantFrom('open' as const, 'closed' as const), { nil: undefined }),
  });

const treeArb = (id: string): fc.Arbitrary<Tree> =>
  fc.record({
    id: fc.constant(id),
    name: fc.constant(id),
    position: point,
    height: fc.double({ min: 1, max: 20, noNaN: true }),
    spread: fc.double({ min: 0.5, max: 10, noNaN: true }),
    kind: fc.constantFrom('palm' as const, 'broadleaf' as const, 'conifer' as const),
    castsShade: fc.constant(true as const),
  });

const windowArb = (id: string, structureIds: string[]): fc.Arbitrary<Window> =>
  fc.record({
    id: fc.constant(id),
    name: fc.constant(id),
    // Sometimes links to a real structure, sometimes dangling.
    structureId: fc.oneof(
      fc.constant('missing-structure'),
      structureIds.length > 0 ? fc.constantFrom(...structureIds) : fc.constant('missing-structure'),
    ),
    position: point,
    facing: fc.constantFrom(...FACINGS),
  });

const placementArb = (id: string, bedIds: string[]): fc.Arbitrary<PlantPlacement> =>
  fc.record({
    id: fc.constant(id),
    plantId: fc.constantFrom('p1', 'p2', 'unknown'),
    bedId: bedIds.length > 0 ? fc.constantFrom(...bedIds) : fc.constant('no-bed'),
    position: point,
    spread: fc.double({ min: 0.01, max: 20, noNaN: true }),
  });

const ids = (prefix: string, n: number): string[] => Array.from({ length: n }, (_, i) => `${prefix}${i}`);

export const designAndCheck = fc
  .record({
    nBeds: fc.integer({ min: 0, max: 4 }),
    nStructures: fc.integer({ min: 0, max: 6 }),
    nPlacements: fc.integer({ min: 0, max: 6 }),
    nTrees: fc.integer({ min: 0, max: 4 }),
    nWindows: fc.integer({ min: 0, max: 4 }),
    treesAbsent: fc.boolean(),
    areasAbsent: fc.boolean(),
    windowsAbsent: fc.boolean(),
  })
  .chain((n) => {
    const bedIds = ids('bed', n.nBeds);
    const structureIds = ids('str', n.nStructures);
    const placementIds = ids('pl', n.nPlacements);
    return fc.record({
      beds: fc.tuple(...bedIds.map(bedArb)),
      structures: fc.tuple(...structureIds.map(structureArb)),
      placements: fc.tuple(...placementIds.map((id) => placementArb(id, bedIds))),
      trees: fc.tuple(...ids('tree', n.nTrees).map(treeArb)),
      windows: fc.tuple(...ids('win', n.nWindows).map((id) => windowArb(id, structureIds))),
      warnings: fc.array(
        placementIds.length > 0
          ? fc.record({
              plantId: fc.constantFrom('p1', 'p2', 'unknown'),
              kind: fc.constantFrom(...WARNING_KINDS),
              message: fc.constant('msg'),
              placementId: fc.oneof(fc.constantFrom(...placementIds), fc.constant('no-such-placement')),
              bedId: fc.oneof(fc.constantFrom(...(bedIds.length > 0 ? bedIds : ['no-bed']))),
            })
          : fc.constant(null as unknown as Warning),
        { maxLength: 10 },
      ),
      useCheck: fc.boolean(),
      n: fc.constant(n),
    });
  })
  .map((g) => {
    const design: Design = {
      id: 'd',
      name: 'D',
      postcode: '2000',
      northAngle: 0,
      lotBoundary: [[0, 0], [40, 0], [40, 40], [0, 40]],
      structures: g.structures as Structure[],
      beds: g.beds as Bed[],
      plantPlacements: g.placements as PlantPlacement[],
    };
    if (!g.n.treesAbsent) design.trees = g.trees as Tree[];
    if (!g.n.areasAbsent) design.areas = [];
    if (!g.n.windowsAbsent) design.windows = g.windows as Window[];
    const warnings = g.warnings.filter((w): w is Warning => w !== null);
    const check = g.useCheck
      ? ({ beds: [], warnings, unknownPlantIds: [], plants: {} } as unknown as CheckResult)
      : null;
    return { design, check };
  });


const sunEntry = fc.record({
  altitudeDeg: fc.double({ min: 0, max: 90, noNaN: true }),
  pageAngleDeg: fc.double({ min: 0, max: 359, noNaN: true }),
  sunUp: fc.boolean(),
});

const FORMS = ['canopy', 'flowering', 'herb', 'strappy', 'groundcover', 'fern'] as const;

/** A CheckResult with every scene field filled in for the given design, or null. */
export const richCheckFor = (design: Design, warnings: Warning[]): fc.Arbitrary<CheckResult | null> =>
  fc.option(
    fc.record({
      structureHeights: fc.record(
        Object.fromEntries(design.structures.map((s) => [s.id, fc.double({ min: 0, max: 30, noNaN: true })])),
      ),
      sceneSun: fc.record({ summer: sunEntry, winter: sunEntry }),
      windowViews: fc.record(
        Object.fromEntries((design.windows ?? []).map((w) => [w.id, fc.double({ min: 0, max: 359, noNaN: true })])),
      ),
      plants: fc.record({
        p1: fc.record({
          commonName: fc.constant('P1'),
          botanicalName: fc.constant('P one'),
          form: fc.constantFrom(...FORMS),
          matureSpread: fc.double({ min: 0.1, max: 10, noNaN: true }),
          matureHeight: fc.double({ min: 0.1, max: 15, noNaN: true }),
        }),
        p2: fc.record({ commonName: fc.constant('P2'), botanicalName: fc.constant('P two') }),
      }),
    }).map(
      (r) =>
        ({
          beds: [],
          warnings,
          unknownPlantIds: [],
          location: { lat: -27.5, lon: 153, fallback: false },
          ...r,
        }) as unknown as CheckResult,
    ),
    { nil: null },
  );
