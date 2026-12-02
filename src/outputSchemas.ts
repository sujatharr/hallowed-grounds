import { z } from 'zod';
import { SITE_WARNING_KINDS, WARNING_KINDS } from './checkDesign.js';
import type { CheckResult, Warning } from './checkDesign.js';
import { CATEGORIES, FORMS, PET_STATUSES, SUN_CLASSES } from './plants/types.js';
import type { ToxicToPets } from './plants/types.js';
import { DesignSchema, EnclosureTypeSchema } from './schema.js';
import { StyleSchema } from './styles/schema.js';
import { REASON_CODES, SUN_FITS } from './suggestPlants.js';
import type { PlantSuggestion } from './suggestPlants.js';

// Output schemas for the MCP tools. Enum lists come from the same constants the code
// uses, and each schema is checked against the real TypeScript type, so a type change
// that is not mirrored here fails to compile.

export const ToxicToPetsSchema = z.object({
  status: z.enum(PET_STATUSES),
  note: z.string(),
  checkedAgainst: z.literal('ASPCA'),
  checkedOn: z.string(),
});

export const WarningSchema = z.object({
  plantId: z.string(),
  kind: z.enum(WARNING_KINDS),
  message: z.string(),
  placementId: z.string(),
  bedId: z.string(),
  detail: z.string().optional(),
});

const LocationSchema = z.object({ lat: z.number(), lon: z.number(), fallback: z.boolean() });

const BedCheckSchema = z.object({
  id: z.string(),
  name: z.string(),
  summerHours: z.number(),
  winterHours: z.number(),
  enclosureId: z.string().optional(),
  area: z.string().optional(),
  openSkySummerHours: z.number().optional(),
  openSkyWinterHours: z.number().optional(),
  enclosureType: EnclosureTypeSchema.optional(),
  transmission: z.number().min(0).max(1).optional(),
});

const StructureShadowSchema = z.object({
  structureId: z.string(),
  polygon: z.array(z.tuple([z.number(), z.number()])),
});

const SceneSunEntrySchema = z.object({ altitudeDeg: z.number(), pageAngleDeg: z.number(), sunUp: z.boolean() });

const CheckResultSchema = z.object({
  beds: z.array(BedCheckSchema),
  warnings: z.array(WarningSchema),
  unknownPlantIds: z.array(z.string()),
  plants: z.record(
    z.string(),
    z.object({
      commonName: z.string(),
      botanicalName: z.string(),
      category: z.enum(CATEGORIES),
      form: z.enum(FORMS),
      matureSpread: z.number().optional(),
      matureHeight: z.number().optional(),
    }),
  ),
  location: LocationSchema,
  structureHeights: z.record(z.string(), z.number()).optional(),
  sceneSun: z.object({ summer: SceneSunEntrySchema, winter: SceneSunEntrySchema }).optional(),
  windowViews: z.record(z.string(), z.number()).optional(),
  winterShadows: z.array(StructureShadowSchema),
  siteWarnings: z.array(
    z.object({
      kind: z.enum(SITE_WARNING_KINDS),
      message: z.string(),
      itemId: z.string(),
      itemType: z.enum(['structure', 'plant', 'tree']),
      effect: z.literal('wilt').optional(),
    }),
  ),
  keptItems: z.array(
    z.object({ id: z.string(), name: z.string(), kind: z.enum(['plant', 'tree', 'structure', 'bed']) }),
  ),
});

const PlantSuggestionSchema = z.object({
  id: z.string(),
  commonName: z.string(),
  botanicalName: z.string(),
  category: z.enum(CATEGORIES),
  sun: z.enum(SUN_CLASSES),
  matureSpread: z.number(),
  toxicToPets: ToxicToPetsSchema,
  possumFavourite: z.boolean(),
  verified: z.boolean(),
  score: z.number(),
  fit: z.object({ sunFit: z.enum(SUN_FITS), sizeFit: z.literal('fits') }),
  fits: z.boolean(),
  flowerColour: z.string().optional(),
  reasons: z.array(z.enum(REASON_CODES)).optional(),
  recommendedCount: z.number().int().min(1).optional(),
  brisbaneNotes: z.string().optional(),
});

// Compile-time drift guards: each schema must produce exactly the real type.
type Exact<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
const exact = <A, B>(_ok: Exact<A, B>): void => undefined;
exact<z.infer<typeof ToxicToPetsSchema>, ToxicToPets>(true);
exact<z.infer<typeof WarningSchema>, Warning>(true);
exact<z.infer<typeof CheckResultSchema>, CheckResult>(true);
exact<z.infer<typeof PlantSuggestionSchema>, PlantSuggestion>(true);

export const designOutput = DesignSchema.shape;
/** set_brief returns the complete updated design. */
export const setBriefOutput = designOutput;
/** create_draft returns the complete new Draft. */
export const createDraftOutput = designOutput;
/** list_styles returns every loaded Style. */
export const listStylesOutput = { styles: z.array(StyleSchema) };
/** add_bed returns the complete design, plus `placed` when the bed was placed with `along`. */
export const addBedOutput = {
  ...DesignSchema.shape,
  placed: z
    .object({
      bedId: z.string(),
      edge: z.enum(['top', 'right', 'bottom', 'left']),
      compass: z.enum(['north', 'south', 'east', 'west']),
      position: z.enum(['centre', 'start', 'end']),
      approximate: z.boolean(),
      polygon: z.array(z.tuple([z.number(), z.number()])),
      x: z.tuple([z.number(), z.number()]),
      y: z.tuple([z.number(), z.number()]),
    })
    .optional(),
};
export const designListOutput = {
  designs: z.array(z.object({ id: z.string(), name: z.string(), postcode: z.string(), draftOf: z.string().optional() })),
};
/** place_plant returns the complete design plus the warnings for the new placement. */
export const placePlantOutput = { ...DesignSchema.shape, warnings: z.array(WarningSchema) };
const SuggestBedSchema = z.object({ id: z.string(), name: z.string(), summerHours: z.number(), winterHours: z.number() });
const SuggestFootprintSchema = z.object({ summerHours: z.number(), winterHours: z.number() });
/**
 * The single form gives `suggestions`, `bed?`, `footprint?` and `location`; the batch form gives
 * `results`, one single-form answer per label.
 */
export const suggestPlantsOutput = {
  suggestions: z.array(PlantSuggestionSchema).optional(),
  fitCount: z.number().int().min(0).optional(),
  fitNote: z.string().optional(),
  bed: SuggestBedSchema.optional(),
  footprint: SuggestFootprintSchema.optional(),
  location: LocationSchema.optional(),
  results: z
    .array(
      z.object({
        label: z.string(),
        suggestions: z.array(PlantSuggestionSchema),
        fitCount: z.number().int().min(0).optional(),
        fitNote: z.string().optional(),
        bed: SuggestBedSchema.optional(),
        footprint: SuggestFootprintSchema.optional(),
        location: LocationSchema,
      }),
    )
    .optional(),
};
export const checkDesignOutput = CheckResultSchema.shape;
/** apply_layout returns the complete stored design plus the check_design result under `check`. */
export const applyLayoutOutput = {
  ...DesignSchema.shape,
  check: CheckResultSchema,
  /** One line per under-planted bed. Present only when there is at least one. Never a failure. */
  notes: z.array(z.string()).optional(),
};

const FindSpotCandidateSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number(),
  depth: z.number(),
  rotation: z.union([z.literal(0), z.literal(90)]),
  meanWinterHours: z.number(),
  meanSummerHours: z.number(),
  distanceToNear: z.number().nullable(),
});

/**
 * find_spot returns up to `limit` candidate rectangles and, when there is something to say, a reason.
 * The single form gives `candidates` (and `reason`); the batch form gives `results`, one entry per label.
 */
export const findSpotOutput = {
  candidates: z.array(FindSpotCandidateSchema).optional(),
  reason: z.string().optional(),
  results: z
    .array(
      z.object({
        label: z.string(),
        candidates: z.array(FindSpotCandidateSchema),
        reason: z.string().optional(),
        kept_clear_of: z.array(z.string()),
      }),
    )
    .optional(),
};

const SunMapCellSchema = z.object({ x: z.number(), y: z.number(), hours: z.number() });
export const getSunMapOutput = {
  cellSize: z.number(),
  cells: z.array(SunMapCellSchema),
  areas: z.array(
    z.object({
      area: z.string(),
      min: z.number(),
      mean: z.number(),
      max: z.number(),
      sunniestCell: SunMapCellSchema,
      shadiestCell: SunMapCellSchema,
    }),
  ),
};
