import { z } from 'zod';
import { DESIGN_ID_PATTERN } from './ids.js';
import { MAX_STRUCTURE_HEIGHT, MIN_STRUCTURE_HEIGHT } from './structureHeight.js';

// z.number() rejects NaN and +/-Infinity, so points are pairs of finite numbers.
export const PointSchema = z.tuple([z.number(), z.number()]);

// At least 3 points; no upper limit so stored files stay readable if tool limits change.
export const PolygonSchema = z.array(PointSchema).min(3);

const IdSchema = z.string().min(1);

export const SurfaceSchema = z.enum(['mulch', 'gravel']);
export const ObstacleTypeSchema = z.enum([
  'house',
  'shed',
  'fence',
  'water_tank',
  'compost_bin',
  'patio',
  'path',
  'seating',
]);
export const EnclosureTypeSchema = z.enum(['netted_enclosure', 'shade_house', 'glasshouse']);
export const NewStructureTypeSchema = z.enum([
  'pool',
  'pool_fence',
  'garage',
  'deck',
  'gazebo',
  'louvred_roof',
  'lawn',
]);
export const StructureTypeSchema = z.union([
  ObstacleTypeSchema,
  EnclosureTypeSchema,
  NewStructureTypeSchema,
]);
export const PathMaterialSchema = z.enum(['pavers', 'gravel', 'stepping_stones', 'concrete']);
export const LouvreStateSchema = z.enum(['open', 'closed']);
export const BedEdgingSchema = z.enum(['none', 'steel', 'brick', 'timber', 'stone']);
export const TreeKindSchema = z.enum(['palm', 'broadleaf', 'conifer']);
export const FacingSchema = z.enum([
  'north',
  'north_east',
  'east',
  'south_east',
  'south',
  'south_west',
  'west',
  'north_west',
]);

export const BedSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  polygon: PolygonSchema,
  surface: SurfaceSchema,
  // Derived by withDerivedEnclosureIds on load; never validated against structures.
  enclosureId: z.string().min(1).optional(),
  edging: BedEdgingSchema.optional(),
  keep: z.boolean().optional(),
});

export const StructureSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  type: StructureTypeSchema,
  polygon: PolygonSchema,
  // z.number() rejects NaN and infinities.
  height: z.number().min(MIN_STRUCTURE_HEIGHT).max(MAX_STRUCTURE_HEIGHT).optional(),
  material: PathMaterialSchema.optional(),
  gate: PointSchema.optional(),
  louvreState: LouvreStateSchema.optional(),
  keep: z.boolean().optional(),
});

export const PlantPlacementSchema = z.object({
  id: IdSchema,
  plantId: z.string().min(1),
  bedId: z.string().min(1),
  position: PointSchema,
  spread: z.number().min(0.01).max(150),
  keep: z.boolean().optional(),
});

export const TreeSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  position: PointSchema,
  height: z.number().min(0.5).max(40),
  spread: z.number().min(0.5).max(30),
  kind: TreeKindSchema,
  castsShade: z.literal(true),
  keep: z.boolean().optional(),
});
export const AreaSchema = z.object({
  id: IdSchema,
  name: z.string().min(1).max(50),
  x: z.number(),
  y: z.number(),
  width: z.number().gt(0),
  depth: z.number().gt(0),
});
export const WindowSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  structureId: z.string().min(1),
  position: PointSchema,
  facing: FacingSchema,
});

export const StyleChoiceSchema = z.object({
  area: z.string().min(1).optional(),
  styleId: z.string().min(1),
});
export const BriefSchema = z.object({
  styles: z.array(StyleChoiceSchema).optional(),
  uses: z.array(z.string()).optional(),
  maintenance: z.enum(['low', 'medium', 'high']),
  fragrance: z.boolean().optional(),
  wishes: z.string().max(500).optional(),
  keepNotes: z.string().max(500).optional(),
});

export const DesignSchema = z
  .object({
    id: z.string().regex(DESIGN_ID_PATTERN),
    name: z.string().min(1),
    postcode: z.string().regex(/^[0-9]{4}$/),
    northAngle: z.number().min(0).max(359),
    lotBoundary: PolygonSchema,
    structures: z.array(StructureSchema),
    beds: z.array(BedSchema),
    plantPlacements: z.array(PlantPlacementSchema),
    hasPets: z.boolean().default(false),
    trees: z.array(TreeSchema).optional(),
    areas: z.array(AreaSchema).optional(),
    windows: z.array(WindowSchema).optional(),
    brief: BriefSchema.optional(),
    draftOf: z.string().min(1).optional(),
  })
  .superRefine((design, ctx) => {
    // Every placement must reference a bed in the same design.
    const bedIds = new Set(design.beds.map((b) => b.id));
    design.plantPlacements.forEach((p, i) => {
      if (!bedIds.has(p.bedId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['plantPlacements', i, 'bedId'],
          message: `bedId "${p.bedId}" does not reference a bed in this design`,
        });
      }
    });

    // Every window must sit on a house in the same design.
    const houseIds = new Set(design.structures.filter((s) => s.type === 'house').map((s) => s.id));
    (design.windows ?? []).forEach((w, i) => {
      if (!houseIds.has(w.structureId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['windows', i, 'structureId'],
          message: `structureId "${w.structureId}" does not reference a house in this design`,
        });
      }
    });

    // IDs must be unique across structures, beds, placements, trees, areas and windows.
    const seen = new Set<string>();
    const groups = [
      ['structures', design.structures],
      ['beds', design.beds],
      ['plantPlacements', design.plantPlacements],
      ['trees', design.trees ?? []],
      ['areas', design.areas ?? []],
      ['windows', design.windows ?? []],
    ] as const;
    for (const [key, items] of groups) {
      items.forEach((item, i) => {
        if (seen.has(item.id)) {
          ctx.addIssue({
            code: 'custom',
            path: [key, i, 'id'],
            message: `duplicate id "${item.id}"`,
          });
        }
        seen.add(item.id);
      });
    }
  });
