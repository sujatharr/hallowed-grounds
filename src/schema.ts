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
export const StructureTypeSchema = z.union([ObstacleTypeSchema, EnclosureTypeSchema]);

export const BedSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  polygon: PolygonSchema,
  surface: SurfaceSchema,
  // Derived by withDerivedEnclosureIds on load; never validated against structures.
  enclosureId: z.string().min(1).optional(),
});

export const StructureSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  type: StructureTypeSchema,
  polygon: PolygonSchema,
  // z.number() rejects NaN and infinities.
  height: z.number().min(MIN_STRUCTURE_HEIGHT).max(MAX_STRUCTURE_HEIGHT).optional(),
});

export const PlantPlacementSchema = z.object({
  id: IdSchema,
  plantId: z.string().min(1),
  bedId: z.string().min(1),
  position: PointSchema,
  spread: z.number().min(0.01).max(150),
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

    // IDs must be unique across structures, beds, and placements.
    const seen = new Set<string>();
    const groups = [
      ['structures', design.structures],
      ['beds', design.beds],
      ['plantPlacements', design.plantPlacements],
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
