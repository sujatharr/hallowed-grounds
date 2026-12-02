import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import { ErrorCode, McpError } from '@modelcontextprotocol/sdk/types.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { isValidDesignId, newDesignId } from './ids.js';
import { log } from './log.js';
import { seededIds } from './demoSeed.js';
import { checkDesign } from './checkDesign.js';
import { setBrief } from './brief.js';
import { createDraft } from './drafts.js';
import { applyLayout } from './applyLayout.js';
import type { LayoutInput } from './applyLayout.js';
import { fileURLToPath } from 'node:url';
import { loadStyleCatalogue } from './styles/loader.js';
import type { Style } from './styles/schema.js';
import { alongBedRect } from './alongBed.js';
import { arrangeBed } from './arrangeBed.js';
import { compassToPage } from './sun/pageDirection.js';
import {
  addArea,
  addBed,
  addStructure,
  addTree,
  addWindow,
  clearPlacements,
  createDesign,
  placePlant,
  removeItem,
  setBedEdging,
  setKeep,
  setLouvres,
  setPets,
} from './operations.js';
import { TAGS } from './plants/validatePlant.js';
import type { PlantCatalogue } from './plants/types.js';
import { bedSunHours } from './sun/sunHours.js';
import { locationForPostcode } from './sun/location.js';
import { defaultAnalysisDates } from './sun/sunPosition.js';
import { findSpot, findSpotBatch, parseFindSpotArgs, parseFindSpotBatchArgs } from './findSpot.js';
import { suggestPlants, suggestPlantsForFootprintResult } from './suggestPlants.js';
import type { SuggestFilters } from './suggestPlants.js';
import { getSunMap } from './sunMap.js';
import { errorResult, okResult } from './response.js';
import {
  addBedOutput,
  applyLayoutOutput,
  checkDesignOutput,
  createDraftOutput,
  getSunMapOutput,
  designListOutput,
  designOutput,
  findSpotOutput,
  listStylesOutput,
  placePlantOutput,
  setBriefOutput,
  suggestPlantsOutput,
} from './outputSchemas.js';
import type { DesignStore, LoadResult } from './store.js';
import {
  validateAddArea,
  validateAddBed,
  validateArrangeBed,
  validateAddStructure,
  validateAddTree,
  validateAddWindow,
  validateCheckDesign,
  validateClearPlants,
  validateCreateDesign,
  validateCreateDraft,
  validateGetDesign,
  validatePlacePlant,
  validateRemoveItem,
  validateSetBedEdging,
  validateSetBrief,
  validateSetKeep,
  validateSetLouvres,
  validateSetPets,
  validateSuggestPlants,
  validateGetSunMap,
} from './validator.js';
import { DEFAULT_HEIGHTS, MAX_STRUCTURE_HEIGHT, MIN_STRUCTURE_HEIGHT } from './structureHeight.js';
import { ENCLOSURE_TYPES, NEW_STRUCTURE_TYPES } from './types.js';
import type { Bed, Design, Point } from './types.js';

/** MCP resource-not-found JSON-RPC error code. */
const RESOURCE_NOT_FOUND = -32002;
/** Machine-readable code prefix; clients (e.g. the backend) detect not-found by it. */
export const NOT_FOUND_PREFIX = 'NOT_FOUND:';
const NOT_FOUND_MESSAGE = NOT_FOUND_PREFIX + ' No design with the given design_id exists.';
const CORRUPT_MESSAGE = 'The stored design file is corrupt or invalid.';

// Permissive inputs: malformed values reach the Validator and come back as
// Error_Results that name the field, instead of generic protocol errors.
const getDesignInput = { design_id: z.unknown() };
const createDesignInput = {
  name: z.unknown(),
  postcode: z.unknown(),
  lot_boundary: z.unknown(),
  northAngle: z
    .unknown()
    .optional()
    .describe('Optional, 0 to 359, default 0: degrees clockwise from the top of the plan to true north.'),
  has_pets: z.unknown().optional().describe('Optional boolean, default false: whether the household has pets.'),
};
const createDesignDescription =
  'Create a new empty yard design with a name, a 4-digit postcode and a lot boundary (polygon of [x, y] points in metres). Optionally pass has_pets (boolean, default false) to say whether the household has pets; see set_pets.';
const setPetsDescription =
  'Set whether the design has pets. When has_pets is true, check_design warns about placed plants that have no ASPCA data (pet status not_listed). Warnings about plants that are toxic to pets apply whether or not the design has pets. Returns the complete updated design.';
const setPetsInput = {
  design_id: z.unknown().describe('ID of the design.'),
  has_pets: z.unknown().describe('Boolean: true if the household has pets, false if not.'),
};
const addBedInput = {
  design_id: z.unknown().describe('ID of the design to add the bed to.'),
  name: z.unknown().describe('Bed name, 1 to 100 characters, unique within the design.'),
  polygon: z
    .unknown()
    .optional()
    .describe(
      "Bed outline as [x, y] points in metres, in plan coordinates: (0,0) is the lot's bottom-left corner as drawn, x increases right, y increases up. Left/right/up/down mean the page, not the compass. Required unless along is given.",
    ),
  width: z.unknown().optional().describe('With along: bed width in metres, greater than 0. The longer of width and depth runs parallel to the edge.'),
  depth: z.unknown().optional().describe('With along: bed depth in metres, greater than 0.'),
  along: z
    .unknown()
    .optional()
    .describe('Instead of polygon: north, south, east or west. Places a width x depth bed touching that side of the lot.'),
  position: z
    .unknown()
    .optional()
    .describe('With along: centre (default), start or end of that edge.'),
  surface: z.unknown().describe('Bed surface: mulch or gravel. Areas without beds are lawn.'),
};
const defaultHeightList = Object.entries(DEFAULT_HEIGHTS)
  .map(([type, h]) => `${type} ${h}`)
  .join(', ');
const enclosureTypeList = ENCLOSURE_TYPES.join(', ');
const heightSentence = `Optional height in metres, ${MIN_STRUCTURE_HEIGHT} to ${MAX_STRUCTURE_HEIGHT}. It will be used later for shade calculations. If omitted, the default for the type is used: ${defaultHeightList}.`;
const newTypeList = NEW_STRUCTURE_TYPES.join(', ');
const keepSentence =
  'Optional boolean keep: true marks the item as one to keep, so remove_item and clear_plants will not remove it until set_keep clears the flag.';
const addStructureDescription = `Add a structure (house, shed, fence, water_tank, compost_bin, patio, path, seating, ${newTypeList}, or an enclosure: ${enclosureTypeList}) to a design. A pool_fence must fully contain its pool and takes an optional gate point [x, y] on the fence line (default: the middle of its first edge). A path takes an optional material: pavers (default), gravel, stepping_stones or concrete. A louvred_roof starts open; use set_louvres to open or close it. A lawn is ground and only needs to lie inside the lot. ${keepSentence} The polygon is [x, y] points in metres in plan coordinates: (0,0) is the lot's bottom-left corner as drawn, x increases right, y increases up. Left/right/up/down mean the page, not the compass. A fence is a thin polygon about 0.1 m wide. Obstacles may not overlap beds or other structures, except that a path may overlap an enclosure. Enclosures (${enclosureTypeList}) may cover beds to protect them from wildlife, but must fully cover a bed or not overlap its interior at all. ${heightSentence}`;
const addStructureInput = {
  design_id: z.unknown().describe('ID of the design to add the structure to.'),
  name: z.unknown().describe('Structure name, 1 to 100 characters, unique among the design structures.'),
  type: z
    .unknown()
    .describe(
      `Structure type: house, shed, fence, water_tank, compost_bin, patio, path, seating, ${newTypeList}, ${enclosureTypeList}.`,
    ),
  polygon: z
    .unknown()
    .describe(
      "Structure outline as [x, y] points in metres, in plan coordinates: (0,0) is the lot's bottom-left corner as drawn, x increases right, y increases up. Left/right/up/down mean the page, not the compass.",
    ),
  height: z.unknown().optional().describe(heightSentence),
  material: z
    .unknown()
    .optional()
    .describe('Optional, path only: pavers (default), gravel, stepping_stones or concrete.'),
  gate: z
    .unknown()
    .optional()
    .describe('Optional, pool_fence only: gate position as [x, y] metres on the fence line (within 0.05 m).'),
  keep: z.unknown().optional().describe(keepSentence),
};
const addTreeDescription =
  'Add a tree to a design. It casts shade by its canopy (a disc of the given spread raised to the tree height); palms let half the light through, broadleaf and conifer let none. position is [x, y] metres in plan coordinates inside the lot and not inside a structure. Returns the complete updated design.';
const addTreeInput = {
  design_id: z.unknown().describe('ID of the design.'),
  name: z.unknown().describe('Tree name, 1 to 100 characters, unique among the design trees.'),
  position: z.unknown().describe('Trunk position as [x, y] in metres, in plan coordinates.'),
  height: z.unknown().describe('Height in metres, 0.5 to 40.'),
  spread: z.unknown().describe('Canopy spread (diameter) in metres, 0.5 to 30.'),
  kind: z.unknown().describe('Tree kind: palm, broadleaf or conifer.'),
  keep: z.unknown().optional().describe(keepSentence),
};
const addAreaDescription =
  'Add a named area (a labelled rectangle such as "backyard") to a design. x and y are the bottom-left corner in metres in plan coordinates; width runs right and depth runs up the page. The area must lie inside the lot. Check_design reports the area each bed sits in. Returns the complete updated design.';
const addAreaInput = {
  design_id: z.unknown().describe('ID of the design.'),
  name: z.unknown().describe('Area name, 1 to 50 characters, unique among the design areas.'),
  x: z.unknown().describe('Bottom-left corner x in metres.'),
  y: z.unknown().describe('Bottom-left corner y in metres.'),
  width: z.unknown().describe('Width in metres, greater than 0.'),
  depth: z.unknown().describe('Depth in metres, greater than 0.'),
};
const addWindowDescription =
  'Add a window to the wall of a house. position is [x, y] metres and must lie on the house outline (within 0.05 m); facing is the compass direction the window looks towards. Returns the complete updated design.';
const addWindowInput = {
  design_id: z.unknown().describe('ID of the design.'),
  name: z.unknown().describe('Window name, 1 to 100 characters, unique among the design windows.'),
  structure_id: z.unknown().describe('ID of the house the window is on.'),
  position: z.unknown().describe('Window position as [x, y] in metres, on a wall of the house.'),
  facing: z
    .unknown()
    .describe('Direction the window faces: north, north_east, east, south_east, south, south_west, west or north_west.'),
};
const setLouvresDescription =
  'Open or close the louvres of a louvred_roof. A closed roof casts shade; an open roof does not. Setting the state it already has changes nothing. Returns the complete updated design.';
const setLouvresInput = {
  design_id: z.unknown().describe('ID of the design.'),
  structure_id: z.unknown().describe('ID of the louvred_roof structure.'),
  state: z.unknown().describe('open or closed.'),
};
const setBedEdgingDescription =
  'Set the edging of a bed: none, steel, brick, timber or stone. Setting the edging it already has changes nothing. Returns the complete updated design.';
const setBedEdgingInput = {
  design_id: z.unknown().describe('ID of the design.'),
  bed_id: z.unknown().describe('ID of the bed.'),
  edging: z.unknown().describe('none, steel, brick, timber or stone.'),
};
const setKeepDescription =
  'Set or clear the keep flag of a plant placement, tree, structure or bed. Kept items are never removed by remove_item or clear_plants; clear the flag with keep false first. Setting the value it already has changes nothing. Returns the complete updated design.';
const setKeepInput = {
  design_id: z.unknown().describe('ID of the design.'),
  item_id: z.unknown().describe('ID of the plant placement, tree, structure or bed.'),
  keep: z.unknown().describe('Boolean: true to keep the item, false to clear the flag.'),
};
const locationNote =
  'The Location is approximate: it is the state capital for the postcode range, and Brisbane for postcodes 4000 to 4179.';
const suggestPlantsDescription = `Suggest plants from the Catalogue for a bed, ranked by how well they fit the bed's sun (summer and winter hours) and size. Results come from the Catalogue only; plants marked verified false are AI-drafted and not yet checked by a person, and verified true means the plant's pet status was checked against the ASPCA. Setting pet_safe true returns only plants whose pet status is non_toxic; toxic and not_listed plants are excluded. Give exactly one of bed_id or polygon (a footprint of [x, y] points), or give footprints, a list of 1 to 10 entries { label, bed_id | polygon }, to get suggestions for every bed in one call (do not mix footprints with a top-level bed_id or polygon). With footprints, style_id, limit and the filters apply to every entry, and the answer is { results: [{ label, suggestions, bed?, footprint?, location }] } in request order. Optional style_id and the design's Brief (maintenance, fragrance) raise matching plants, and every suggestion in a polygon, style_id or Brief-aware call carries reasons (sun_fit, fragrant, low_maintenance, style_match, edible), recommendedCount (how many of that plant fit the footprint at a natural fullness; plant a bed to it unless the user asks for another number) and brisbaneNotes (the catalogue's growing notes, as data). When the Brief's uses include vegetables or herbs, edible plants are raised in the ranking; pass edible true to see only edible plants. When the design has pets, toxic plants are left out of polygon, style_id and Brief-aware calls. Plants that would scorch or sulk at the footprint are never returned. Each suggestion has fits (true when the sun suits it), and a footprint or batch answer also carries fitCount (how many plants fit, before limit) and, when that is 0, fitNote; fitting plants are listed first. Returns up to limit (default 10) suggestions plus the footprint's summer and winter sun hours and the Location used. ${locationNote} Does not change the design.`;
const suggestPlantsInput = {
  design_id: z.unknown().describe('ID of the design.'),
  footprints: z
    .unknown()
    .optional()
    .describe(
      'Batch form: a list of 1 to 10 entries { label (unique text), bed_id | polygon }. Do not combine with a top-level bed_id or polygon.',
    ),
  bed_id: z.unknown().optional().describe('ID of the bed to suggest plants for. Give exactly one of bed_id or polygon.'),
  polygon: z
    .unknown()
    .optional()
    .describe('Alternative to bed_id: a footprint of at least 3 [x, y] points in metres (plan coordinates). Give exactly one of bed_id or polygon.'),
  style_id: z.unknown().optional().describe('Optional Style id from list_styles; plants carrying its preferred tags rank higher.'),
  limit: z.unknown().optional().describe('Optional maximum number of suggestions, 1 to 50. Default 10.'),
  pet_safe: z.unknown().optional().describe('Optional boolean: only plants with pet status non_toxic (toxic and not_listed are excluded).'),
  edible: z.unknown().optional().describe('Optional boolean: only edible plants.'),
  native: z.unknown().optional().describe('Optional boolean: only native plants.'),
  low_water: z.unknown().optional().describe('Optional boolean: only low-water plants.'),
  tags: z
    .unknown()
    .optional()
    .describe(`Optional array of tags; plants must carry every tag. Accepted: ${TAGS.join(', ')}.`),
};
const placePlantDescription =
  'Place a plant from the Catalogue in a bed of a design. Placement is validated like add_bed: the bed and plant must exist, the plant circle (diameter = mature spread) must lie inside the bed, and it may overlap another plant circle by at most 20% of the smaller circle\'s area. On success returns the complete design plus warnings that concern the new placement. Left, right, up and down refer to the page, not the compass.';
const placePlantInput = {
  design_id: z.unknown().describe('ID of the design.'),
  bed_id: z.unknown().describe('ID of the bed to place the plant in.'),
  plant_id: z.unknown().describe('Catalogue plant id, for example from suggest_plants.'),
  position: z
    .unknown()
    .describe(
      'Centre of the plant circle as [x, y] in metres, in plan coordinates: (0,0) is the lot\'s bottom-left corner as drawn, x increases right, y increases up.',
    ),
  keep: z.unknown().optional().describe(keepSentence),
};
const checkDesignDescription = `Check a design and report, for every bed, the summer and winter sun hours, plus structured warnings (scorch, sulk, crowding, pet_toxic, possum, and pet_unlisted, which appears only when the design has pets) for placed plants. Sun hours include shade from structures and the transmission of enclosures. ${locationNote} Does not change the design.`;
const checkDesignInput = { design_id: z.unknown().describe('ID of the design to check.') };
const getSunMapDescription = `Map the sun across the whole lot for one season (winter or summer). Returns a grid of cells (x and y are the cell centre in metres, hours is sun hours that day) over the lot, leaving out house, garage, shed, pool and other solid footprints, plus min, mean, max, sunniest cell and shadiest cell for each named area. Optional cell is the cell size in metres, from 0.5 to 2 (default 1). Sun hours include shade from structures and trees. ${locationNote} Does not change the design.`;
const getSunMapInput = {
  design_id: z.unknown().describe('ID of the design.'),
  season: z.unknown().describe('"winter" or "summer".'),
  cell: z.unknown().optional().describe('Cell size in metres, 0.5 to 2. Default 1.'),
};
const findSpotDescription = `Find where a rectangle of the given width and depth (metres) fits in the yard. Returns up to limit (default 3) candidates { x, y, width, depth, rotation (0 or 90), meanWinterHours, meanSummerHours, distanceToNear }, where x and y are the lower-left corner in plan coordinates. A candidate lies inside the lot (and the area, if given), overlaps no structure, bed or kept item, stays out of the pool clear zone (900 mm outside and 300 mm inside a pool fence), and is never smaller than the requested size. They are ranked: those that meet min_winter_hours and min_summer_hours first, then nearest to near_id (a structure, window or area id), then most winter sun. Use it for every new patio, deck, lawn and bed before apply_layout. An empty list comes with a reason. Two forms: give width and depth for one rectangle, or give requests, a list of 1 to 10 entries { label, width, depth, area?, min_winter_hours?, min_summer_hours?, near_id?, limit? }, to place everything in one call (do not mix the two forms). With requests, the answer is { results: [{ label, candidates, reason?, kept_clear_of }] } in request order. Candidates for a later request never overlap the FIRST candidate of an earlier request, so the first candidate of every label can be used together in one layout; kept_clear_of lists the earlier labels it was kept clear of. A louvred_roof, or a gazebo placed on a patio, must overlap its patio, so do not ask for it here: place it over part of the patio's chosen spot, inside it. ${locationNote} Does not change the design.`;
const findSpotInput = {
  design_id: z.unknown().describe('ID of the design.'),
  requests: z
    .unknown()
    .optional()
    .describe(
      'Batch form: a list of 1 to 10 entries { label (unique text), width, depth, area?, min_winter_hours?, min_summer_hours?, near_id?, limit? }. Do not combine with width, depth or the other single-form fields.',
    ),
  width: z.unknown().optional().describe('Single form: width in metres, greater than 0.'),
  depth: z
    .unknown()
    .optional()
    .describe('Single form: depth in metres, greater than 0. A candidate may be turned 90 degrees (rotation 90).'),
  area: z.unknown().optional().describe('Optional area name or id: only candidates wholly inside it.'),
  min_winter_hours: z.unknown().optional().describe('Optional minimum mean winter sun hours.'),
  min_summer_hours: z.unknown().optional().describe('Optional minimum mean summer sun hours.'),
  near_id: z.unknown().optional().describe('Optional id of a structure, window or area to be near.'),
  limit: z.unknown().optional().describe('Optional maximum number of candidates, a whole number of 1 or more. Default 3.'),
};
const removeItemInput = { design_id: z.unknown(), item_id: z.unknown() };
const clearPlantsDescription =
  'Remove every plant placement from a design in one step, except placements marked keep. Beds and structures are kept. Returns the complete updated design; a design with no placements is returned unchanged.';
const arrangeBedDescription =
  "Tidy a bed: lay out its plants in straight rows, tallest plants on the south side. Left, right, up and down refer to the page, not the compass; the tool uses the design's northAngle to find the south side. Returns the complete updated design. If the plants do not fit in rows, it returns the error code does_not_fit and nothing changes.";
const arrangeBedInput = {
  design_id: z.unknown().describe('ID of the design.'),
  bed_id: z.unknown().describe('ID of the bed to tidy.'),
};
const clearPlantsInput = { design_id: z.unknown().describe('ID of the design to clear.') };


function loadFailure(result: Exclude<LoadResult, { status: 'ok' }>): CallToolResult {
  return result.status === 'not_found'
    ? errorResult(NOT_FOUND_MESSAGE, 'design_not_found')
    : errorResult(CORRUPT_MESSAGE);
}

const setBriefDescription =
  'Save the yard Brief on a design: maintenance (low, medium or high, required), optional styles (a list of { styleId, area? } where area is an Area name of the design), uses (list of strings), fragrance (boolean), wishes and keepNotes (text, at most 500 characters each). The brief replaces any earlier brief; hasPets is not part of it (see set_pets). Returns the complete updated design, or the code invalid_brief naming the field that is wrong.';
const setBriefInput = {
  design_id: z.unknown().describe('ID of the design.'),
  brief: z.unknown().describe('The Brief object.'),
};

const listStylesDescription =
  'List every design Style in the Style catalogue: id, name, a one-line description, where it suits, preferred structures, path material, edging, lawn share, bed style, preferred and avoided plant tags, and a colour palette. Use the ids in set_brief. Does not change any design.';

export function createServer(
  store: DesignStore,
  catalogue: PlantCatalogue,
  styles?: readonly Style[],
): McpServer {
  const server = new McpServer({ name: 'hallowed-grounds', version: '0.1.0' });

  // Load the Style catalogue once. A malformed Style is reported at startup and excluded.
  let loadedStyles: readonly Style[];
  if (styles) {
    loadedStyles = styles;
  } else {
    const loaded = loadStyleCatalogue(fileURLToPath(new URL('./styles/styles.json', import.meta.url)));
    for (const e of loaded.errors) log(e.message);
    loadedStyles = loaded.styles;
  }
  const styleIds = (): readonly string[] => loadedStyles.map((s) => s.id);

  const notifyListChanged = (): void => {
    try {
      server.sendResourceListChanged();
    } catch (err) {
      log('sendResourceListChanged failed', err);
    }
  };

  /** Wraps a handler so unexpected exceptions become an `Internal error` result. */
  const guard =
    <A>(fn: (args: A) => Promise<CallToolResult>) =>
    async (args: A): Promise<CallToolResult> => {
      try {
        return await fn(args);
      } catch (err) {
        log('unexpected error', err);
        return errorResult('Internal error');
      }
    };

  // suggest_plants helpers, shared by the single form and the batch form.
  const resolveStyle = (styleId: string | undefined): { style?: Style; error?: CallToolResult } => {
    if (styleId === undefined) return {};
    const style = loadedStyles.find((s) => s.id === styleId);
    if (!style) {
      return { error: errorResult(`Invalid style_id: no such style. Valid style ids: ${styleIds().join(', ') || 'none'}`) };
    }
    return { style };
  };
  const unknownBedMessage = (design: Design): string => {
    const ids = design.beds.map((b) => b.id).join(', ') || 'none';
    return `Invalid bed_id: no bed with this id exists in the design. Bed ids: ${ids}`;
  };
  interface SuggestOptions {
    style?: Style | undefined;
    styleId?: string | undefined;
    limit?: number | undefined;
    filters: SuggestFilters;
    /** Sun hours per footprint and season, shared by the entries of one batch call. */
    sunCache?: Map<string, { summer: number; winter: number }> | undefined;
  }
  /** The single-form output for one footprint (a bed, or a polygon). */
  const suggestForFootprint = (design: Design, bed: Bed | undefined, polygon: Point[] | undefined, opts: SuggestOptions): object => {
    const footprint = bed ? bed.polygon : (polygon as Point[]);
    const key = bed ? `bed:${bed.id}` : `polygon:${JSON.stringify(polygon)}`;
    let hours = opts.sunCache?.get(key);
    if (!hours) {
      const [summerDate, , winterDate] = defaultAnalysisDates(new Date().getFullYear());
      hours = {
        summer: bedSunHours(footprint, bed?.enclosureId, design, summerDate!),
        winter: bedSunHours(footprint, bed?.enclosureId, design, winterDate!),
      };
      opts.sunCache?.set(key, hours);
    }
    const summerHours = hours.summer;
    const winterHours = hours.winter;
    const location = locationForPostcode(design.postcode);
    // A bed-only call with no style, limit or Brief behaves exactly as before the batch form existed.
    if (bed && opts.styleId === undefined && opts.limit === undefined && design.brief === undefined) {
      return {
        suggestions: suggestPlants(bed, summerHours, winterHours, catalogue, opts.filters),
        bed: { id: bed.id, name: bed.name, summerHours, winterHours },
        location,
      };
    }
    const southRad = (compassToPage(180, design.northAngle) * Math.PI) / 180;
    const { suggestions, fitCount, fitNote } = suggestPlantsForFootprintResult({ polygon: footprint, summerHours, winterHours }, catalogue, {
      ...opts.filters,
      southVector: [Math.sin(southRad), Math.cos(southRad)] as Point,
      ...(design.brief ? { brief: design.brief } : {}),
      ...(opts.style ? { style: opts.style } : {}),
      hasPets: design.hasPets,
      ...(opts.limit !== undefined ? { limit: opts.limit } : {}),
    });
    return {
      suggestions,
      fitCount,
      ...(fitNote !== undefined ? { fitNote } : {}),
      ...(bed ? { bed: { id: bed.id, name: bed.name, summerHours, winterHours } } : {}),
      footprint: { summerHours, winterHours },
      location,
    };
  };
  const MAX_FOOTPRINTS = 10;
  /** The batch form of suggest_plants: `footprints` instead of a top-level bed_id or polygon. */
  const suggestBatch = async (raw: Record<string, unknown>): Promise<CallToolResult> => {
    for (const field of ['bed_id', 'polygon'] as const) {
      if (raw[field] !== undefined) return errorResult(`footprints cannot be combined with ${field}; use one form.`);
    }
    const list = raw.footprints;
    if (!Array.isArray(list) || list.length < 1 || list.length > MAX_FOOTPRINTS) {
      return errorResult(`footprints must be a list of 1 to ${MAX_FOOTPRINTS} entries.`);
    }
    const { footprints: _footprints, ...shared } = raw;
    type Validated = Extract<ReturnType<typeof validateSuggestPlants>, { ok: true }>['value'];
    const seen = new Set<string>();
    const entries: { label: string; bedId: string | undefined; polygon: unknown }[] = [];
    let common: Validated | undefined;
    for (let i = 0; i < list.length; i++) {
      const entry: unknown = list[i];
      if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
        return errorResult(`footprints[${i}] must be an object.`);
      }
      const e = entry as Record<string, unknown>;
      if (typeof e.label !== 'string' || e.label.trim() === '') {
        return errorResult(`footprints[${i}].label must be a non-empty string.`);
      }
      if (seen.has(e.label)) return errorResult(`footprints[${i}].label "${e.label}" is used more than once.`);
      seen.add(e.label);
      // The single-form validator checks everything else: the design id, exactly one of bed_id or
      // polygon, the polygon shape, and the shared style, limit and filter fields.
      const v = validateSuggestPlants({
        ...shared,
        ...(e.bed_id !== undefined ? { bed_id: e.bed_id } : {}),
        ...(e.polygon !== undefined ? { polygon: e.polygon } : {}),
      });
      if (!v.ok) return errorResult(`footprints[${i}]: ${v.error.message}`);
      common ??= v.value;
      entries.push({ label: e.label, bedId: v.value.bedId, polygon: v.value.polygon });
    }
    const { designId, bedId: _bedId, polygon: _polygon, styleId, limit, ...filters } = common!;
    const loaded = await store.load(designId);
    if (loaded.status !== 'ok') return loadFailure(loaded);
    const design = loaded.design;
    const style = resolveStyle(styleId);
    if (style.error) return style.error;
    const sunCache = new Map<string, { summer: number; winter: number }>();
    const results: object[] = [];
    for (const [i, entry] of entries.entries()) {
      let bed: Bed | undefined;
      if (entry.bedId !== undefined) {
        bed = design.beds.find((b) => b.id === entry.bedId);
        if (!bed) return errorResult(`footprints[${i}] ("${entry.label}"): ${unknownBedMessage(design)}`);
      }
      results.push({
        label: entry.label,
        ...suggestForFootprint(design, bed, entry.polygon as Point[] | undefined, { style: style.style, styleId, limit, filters, sunCache }),
      });
    }
    return okResult({ results });
  };

  /** Load a design, apply a pure operation, save. Runs under the per-design lock. */
  async function mutate(
    designId: string,
    op: (design: Design) =>
      | { ok: true; design: Design }
      | { ok: false; message: string; kind?: string; failures?: readonly object[] },
    extra?: (saved: Design) => object,
  ): Promise<{ result: CallToolResult; saved: boolean }> {
    return store.withLock(designId, async () => {
      const loaded = await store.load(designId);
      if (loaded.status !== 'ok') return { result: loadFailure(loaded), saved: false };
      const outcome = op(loaded.design);
      if (!outcome.ok) {
        return {
          result: errorResult(outcome.message, outcome.kind, outcome.failures === undefined ? undefined : { failures: outcome.failures }),
          saved: false,
        };
      }
      const saved = await store.save(outcome.design);
      if (saved.status !== 'ok') return { result: errorResult(saved.message), saved: false };
      return {
        result: okResult(extra ? { ...outcome.design, ...extra(outcome.design) } : outcome.design),
        saved: true,
      };
    });
  }

  server.registerTool(
    'get_design',
    {
      description: 'Get a yard design by its design_id.',
      inputSchema: getDesignInput,
      outputSchema: designOutput,
    },
    guard(async (args: unknown) => {
      const v = validateGetDesign(args);
      if (!v.ok) return errorResult(v.error.message);
      const loaded = await store.load(v.value.designId);
      if (loaded.status !== 'ok') return loadFailure(loaded);
      return okResult(loaded.design);
    }),
  );

  server.registerTool(
    'create_design',
    {
      description: createDesignDescription,
      inputSchema: createDesignInput,
      outputSchema: designOutput,
    },
    guard(async (args: unknown) => {
      const v = validateCreateDesign(args);
      if (!v.ok) return errorResult(v.error.message);
      const design = createDesign(v.value, newDesignId());
      const saved = await store.save(design);
      if (saved.status !== 'ok') return errorResult(saved.message);
      notifyListChanged();
      return okResult(design);
    }),
  );

  server.registerTool(
    'create_draft',
    {
      description:
        'Copy a design into a new Draft with the given name (beds, structures, plants, trees, areas, windows, pets, brief and keep flags). The Draft has its own id and draftOf set to the original id. Only the new Draft is saved; the original is never changed. Returns the complete new Draft.',
      inputSchema: {
        design_id: z.unknown().describe('ID of the design to copy.'),
        name: z.unknown().describe('Name of the Draft, 1 to 100 characters.'),
      },
      outputSchema: createDraftOutput,
    },
    guard(async (args: unknown) => {
      const v = validateCreateDraft(args);
      if (!v.ok) return errorResult(v.error.message);
      const loaded = await store.load(v.value.designId);
      if (loaded.status !== 'ok') return loadFailure(loaded);
      const { design } = createDraft(loaded.design, v.value.name, newDesignId());
      const saved = await store.save(design);
      if (saved.status !== 'ok') return errorResult(saved.message);
      notifyListChanged();
      return okResult(design);
    }),
  );

  server.registerTool(
    'apply_layout',
    {
      description:
        'Apply a whole layout to a Draft in one step, all or nothing. Only a Draft (made with create_draft) is accepted; any other design returns the code not_a_draft. layout is an object with optional lists: structures (as add_structure, without design_id), lawns ([{ polygon }]), trees (as add_tree), beds ({ name, polygon or rect { width, depth, along, position }, surface, edging, plants [{ plantId, count, userRequested? }] }) and remove (item ids). Kept items cannot be removed, moved or covered. Bed plants are laid out in rows, tallest to the south. A plant that would scorch or sulk in its bed (the same rule as check_design, using the bed\'s sun hours once the whole layout is applied) is rejected with code plant_sun_mismatch, naming the plant, the bed and the sun hours; choose plants for that bed with suggest_plants. Set userRequested true on a plant only when the user asked for that plant by name; it is then accepted and check_design still warns. If anything is wrong, nothing is saved and one message names every failing item; if a bed\'s plants do not fit, the message gives how many of each fit. Returns the complete updated design plus check, the check_design result.',
      inputSchema: {
        design_id: z.unknown().describe('ID of the Draft.'),
        layout: z.unknown().describe('The layout object.'),
      },
      outputSchema: applyLayoutOutput,
    },
    guard(async (args: unknown) => {
      const v = validateGetDesign(args);
      if (!v.ok) return errorResult(v.error.message);
      const layout = (args as { layout?: unknown }).layout;
      const year = new Date().getFullYear();
      // Under-planted bed notes ride along in the tool result only. They are never saved with the design,
      // and the key is left out when there are none, so the result is unchanged for a well-planted layout.
      let notes: string[] = [];
      const { result, saved } = await mutate(
        v.value.designId,
        (design) => {
          const applied = applyLayout(design, layout as LayoutInput, catalogue, newDesignId, year);
          if (applied.ok) notes = applied.notes ?? [];
          return applied;
        },
        (savedDesign) => ({
          check: checkDesign(savedDesign, catalogue, year),
          ...(notes.length > 0 ? { notes } : {}),
        }),
      );
      if (saved) notifyListChanged();
      return result;
    }),
  );

  server.registerTool(
    'add_bed',
    {
      description:
        "Add a garden bed (polygon of [x, y] points in metres, surface mulch|gravel) to a design. Areas of the lot without a bed are lawn, so do not add a bed for lawn. Beds may sit inside enclosures (netted_enclosure, shade_house, glasshouse), which protects them, but a bed must be fully inside or fully outside an enclosure. Beds may not overlap obstacles such as a house, shed, fence or path. If the user gives no size or position, choose a typical size for the bed's purpose, place it sensibly inside the lot, and state the chosen dimensions and position in your reply. Left, right, up and down refer to the page, not the compass. When the user names a compass direction, use the design's northAngle (degrees clockwise from the top of the plan to true north) to work out which side of the page that is. Alternatively pass width, depth and along (north, south, east or west) with an optional position (centre, start or end) to place a bed touching that side of the lot. Start and end are the page-left or page-bottom end and the page-right or page-top end of that edge. Use along for requests like 'along the west fence'.",
      inputSchema: addBedInput,
      outputSchema: addBedOutput,
    },
    guard(async (args: unknown) => {
      const v = validateAddBed(args);
      if (!v.ok) return errorResult(v.error.message);
      if (!('along' in v.value)) {
        const { designId, name, polygon, surface } = v.value;
        const { result, saved } = await mutate(designId, (design) =>
          addBed(design, { name, polygon, surface }, newDesignId()),
        );
        if (saved) notifyListChanged();
        return result;
      }
      const { designId, name, along, surface } = v.value;
      const bedId = newDesignId();
      let placed: object | undefined;
      const { result, saved } = await mutate(
        designId,
        (design) => {
          const rect = alongBedRect(design.lotBoundary, design.northAngle, along);
          if (!rect.ok) return { ok: false, message: rect.message };
          const outcome = addBed(design, { name, polygon: rect.polygon, surface }, bedId);
          if (!outcome.ok) return outcome;
          const xs = rect.polygon.map((p) => p[0]);
          const ys = rect.polygon.map((p) => p[1]);
          placed = {
            bedId,
            edge: rect.edge,
            compass: along.along,
            position: rect.position,
            approximate: rect.approximate,
            polygon: rect.polygon,
            x: [Math.min(...xs), Math.max(...xs)],
            y: [Math.min(...ys), Math.max(...ys)],
          };
          return outcome;
        },
        () => ({ placed }),
      );
      if (saved) notifyListChanged();
      return result;
    }),
  );

  server.registerTool(
    'set_pets',
    {
      description: setPetsDescription,
      inputSchema: setPetsInput,
      outputSchema: designOutput,
    },
    guard(async (args: unknown) => {
      const v = validateSetPets(args);
      if (!v.ok) return errorResult(v.error.message);
      const { designId, hasPets } = v.value;
      const { result, saved } = await mutate(designId, (design) => setPets(design, hasPets));
      if (saved) notifyListChanged();
      return result;
    }),
  );

  server.registerTool(
    'set_brief',
    { description: setBriefDescription, inputSchema: setBriefInput, outputSchema: setBriefOutput },
    guard(async (args: unknown) => {
      const v = validateSetBrief(args);
      if (!v.ok) return errorResult(v.error.message);
      const { designId, brief } = v.value;
      const { result, saved } = await mutate(designId, (design) => setBrief(design, brief, styleIds()));
      if (saved) notifyListChanged();
      return result;
    }),
  );

  server.registerTool(
    'list_styles',
    {
      description: listStylesDescription,
      inputSchema: {},
      outputSchema: listStylesOutput,
      annotations: { readOnlyHint: true },
    },
    guard(async () => okResult({ styles: loadedStyles })),
  );

  server.registerTool(
    'add_structure',
    {
      description: addStructureDescription,
      inputSchema: addStructureInput,
      outputSchema: designOutput,
    },
    guard(async (args: unknown) => {
      const v = validateAddStructure(args);
      if (!v.ok) return errorResult(v.error.message);
      const { designId, ...input } = v.value;
      const { result, saved } = await mutate(designId, (design) =>
        addStructure(design, input, newDesignId()),
      );
      if (saved) notifyListChanged();
      return result;
    }),
  );

  server.registerTool(
    'add_tree',
    { description: addTreeDescription, inputSchema: addTreeInput, outputSchema: designOutput },
    guard(async (args: unknown) => {
      const v = validateAddTree(args);
      if (!v.ok) return errorResult(v.error.message);
      const { designId, ...input } = v.value;
      const { result, saved } = await mutate(designId, (design) => addTree(design, input, newDesignId()));
      if (saved) notifyListChanged();
      return result;
    }),
  );

  server.registerTool(
    'add_area',
    { description: addAreaDescription, inputSchema: addAreaInput, outputSchema: designOutput },
    guard(async (args: unknown) => {
      const v = validateAddArea(args);
      if (!v.ok) return errorResult(v.error.message);
      const { designId, ...input } = v.value;
      const { result, saved } = await mutate(designId, (design) => addArea(design, input, newDesignId()));
      if (saved) notifyListChanged();
      return result;
    }),
  );

  server.registerTool(
    'add_window',
    { description: addWindowDescription, inputSchema: addWindowInput, outputSchema: designOutput },
    guard(async (args: unknown) => {
      const v = validateAddWindow(args);
      if (!v.ok) return errorResult(v.error.message);
      const { designId, ...input } = v.value;
      const { result, saved } = await mutate(designId, (design) => addWindow(design, input, newDesignId()));
      if (saved) notifyListChanged();
      return result;
    }),
  );

  server.registerTool(
    'set_louvres',
    { description: setLouvresDescription, inputSchema: setLouvresInput, outputSchema: designOutput },
    guard(async (args: unknown) => {
      const v = validateSetLouvres(args);
      if (!v.ok) return errorResult(v.error.message);
      const { designId, structureId, state } = v.value;
      const { result, saved } = await mutate(designId, (design) => setLouvres(design, structureId, state));
      if (saved) notifyListChanged();
      return result;
    }),
  );

  server.registerTool(
    'set_bed_edging',
    { description: setBedEdgingDescription, inputSchema: setBedEdgingInput, outputSchema: designOutput },
    guard(async (args: unknown) => {
      const v = validateSetBedEdging(args);
      if (!v.ok) return errorResult(v.error.message);
      const { designId, bedId, edging } = v.value;
      const { result, saved } = await mutate(designId, (design) => setBedEdging(design, bedId, edging));
      if (saved) notifyListChanged();
      return result;
    }),
  );

  server.registerTool(
    'set_keep',
    { description: setKeepDescription, inputSchema: setKeepInput, outputSchema: designOutput },
    guard(async (args: unknown) => {
      const v = validateSetKeep(args);
      if (!v.ok) return errorResult(v.error.message);
      const { designId, itemId, keep } = v.value;
      const { result, saved } = await mutate(designId, (design) => setKeep(design, itemId, keep));
      if (saved) notifyListChanged();
      return result;
    }),
  );

  server.registerTool(
    'remove_item',
    {
      description:
        'Remove a bed, structure or plant placement from a design by item_id. Removing a bed also removes its plant placements. A plant placement can be removed by its own id. Removing an enclosure keeps its beds and clears their protection. Removing a house also removes its windows. Trees, areas and windows can be removed by id. An item marked keep (or a bed holding a kept plant) is refused with the code item_kept; clear the flag with set_keep first.',
      inputSchema: removeItemInput,
      outputSchema: designOutput,
    },
    guard(async (args: unknown) => {
      const v = validateRemoveItem(args);
      if (!v.ok) return errorResult(v.error.message);
      const { designId, itemId } = v.value;
      const { result, saved } = await mutate(designId, (design) => removeItem(design, itemId));
      if (saved) notifyListChanged();
      return result;
    }),
  );

  server.registerTool(
    'clear_plants',
    {
      description: clearPlantsDescription,
      inputSchema: clearPlantsInput,
      outputSchema: designOutput,
    },
    guard(async (args: unknown) => {
      const v = validateClearPlants(args);
      if (!v.ok) return errorResult(v.error.message);
      const { result, saved } = await mutate(v.value.designId, (design) => clearPlacements(design));
      if (saved) notifyListChanged();
      return result;
    }),
  );

  server.registerTool(
    'arrange_bed',
    {
      description: arrangeBedDescription,
      inputSchema: arrangeBedInput,
      outputSchema: designOutput,
    },
    guard(async (args: unknown) => {
      const v = validateArrangeBed(args);
      if (!v.ok) return errorResult(v.error.message);
      const { designId, bedId } = v.value;
      const { result, saved } = await mutate(designId, (design) => {
        if (!design.beds.some((b) => b.id === bedId)) {
          const ids = design.beds.map((b) => b.id).join(', ') || 'none';
          return {
            ok: false,
            kind: 'bed_not_found',
            message: `Invalid bed_id: no bed with this id exists in the design. Bed ids: ${ids}`,
          };
        }
        const heights: Record<string, number> = {};
        for (const p of design.plantPlacements) {
          heights[p.plantId] = catalogue.getPlant(p.plantId)?.matureHeight ?? 0;
        }
        const rad = (compassToPage(180, design.northAngle) * Math.PI) / 180;
        return arrangeBed(design, bedId, heights, [Math.sin(rad), Math.cos(rad)]);
      });
      if (saved) notifyListChanged();
      return result;
    }),
  );

  server.registerTool(
    'suggest_plants',
    {
      description: suggestPlantsDescription,
      inputSchema: suggestPlantsInput,
      outputSchema: suggestPlantsOutput,
      annotations: { readOnlyHint: true },
    },
    guard(async (args: unknown) => {
      const raw = (typeof args === 'object' && args !== null ? args : {}) as Record<string, unknown>;
      if (raw.footprints !== undefined) return suggestBatch(raw);
      const v = validateSuggestPlants(args);
      if (!v.ok) return errorResult(v.error.message);
      const { designId, bedId, polygon, styleId, limit, ...filters } = v.value;
      const loaded = await store.load(designId);
      if (loaded.status !== 'ok') return loadFailure(loaded);
      const design = loaded.design;
      const style = resolveStyle(styleId);
      if (style.error) return style.error;
      let bed: Bed | undefined;
      if (bedId !== undefined) {
        bed = design.beds.find((b) => b.id === bedId);
        if (!bed) return errorResult(unknownBedMessage(design));
      }
      return okResult(suggestForFootprint(design, bed, polygon as Point[] | undefined, { style: style.style, styleId, limit, filters }));
    }),
  );

  server.registerTool(
    'place_plant',
    {
      description: placePlantDescription,
      inputSchema: placePlantInput,
      outputSchema: placePlantOutput,
    },
    guard(async (args: unknown) => {
      const v = validatePlacePlant(args);
      if (!v.ok) return errorResult(v.error.message);
      const { designId, bedId, plantId, position, keep } = v.value;
      const newId = newDesignId();
      const year = new Date().getFullYear();
      const { result, saved } = await mutate(
        designId,
        (design) =>
          placePlant(
            design,
            keep === undefined ? { bedId, plantId, position } : { bedId, plantId, position, keep },
            catalogue,
            newId,
          ),
        (saved) => ({
          warnings: checkDesign(saved, catalogue, year).warnings.filter((w) => w.placementId === newId),
        }),
      );
      if (saved) notifyListChanged();
      return result;
    }),
  );

  server.registerTool(
    'check_design',
    {
      description: checkDesignDescription,
      inputSchema: checkDesignInput,
      outputSchema: checkDesignOutput,
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    guard(async (args: unknown) => {
      const v = validateCheckDesign(args);
      if (!v.ok) return errorResult(v.error.message);
      const loaded = await store.load(v.value.designId);
      if (loaded.status !== 'ok') return loadFailure(loaded);
      return okResult(checkDesign(loaded.design, catalogue, new Date().getFullYear()));
    }),
  );

  server.registerTool(
    'get_sun_map',
    {
      description: getSunMapDescription,
      inputSchema: getSunMapInput,
      outputSchema: getSunMapOutput,
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    guard(async (args: unknown) => {
      const v = validateGetSunMap(args);
      if (!v.ok) return errorResult(v.error.message);
      const loaded = await store.load(v.value.designId);
      if (loaded.status !== 'ok') return loadFailure(loaded);
      return okResult(getSunMap(loaded.design, v.value.season, v.value.cell, new Date().getFullYear()));
    }),
  );

  server.registerTool(
    'find_spot',
    {
      description: findSpotDescription,
      inputSchema: findSpotInput,
      outputSchema: findSpotOutput,
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    guard(async (args: unknown) => {
      const v = validateGetDesign(args);
      if (!v.ok) return errorResult(v.error.message);
      if ((args as { requests?: unknown } | null)?.requests !== undefined) {
        const batch = parseFindSpotBatchArgs(args);
        if (!batch.ok) return errorResult(batch.message, 'invalid_input');
        const loadedForBatch = await store.load(v.value.designId);
        if (loadedForBatch.status !== 'ok') return loadFailure(loadedForBatch);
        const batchFound = findSpotBatch(loadedForBatch.design, batch.requests, new Date().getFullYear());
        if (!batchFound.ok) return errorResult(batchFound.message, batchFound.kind);
        return okResult({
          results: batchFound.results.map((r) => ({
            label: r.label,
            candidates: r.candidates,
            ...(r.reason !== undefined ? { reason: r.reason } : {}),
            kept_clear_of: r.keptClearOf,
          })),
        });
      }
      const parsed = parseFindSpotArgs(args);
      if (!parsed.ok) return errorResult(parsed.message, 'invalid_input');
      const loaded = await store.load(v.value.designId);
      if (loaded.status !== 'ok') return loadFailure(loaded);
      const found = findSpot(loaded.design, parsed.input, new Date().getFullYear());
      if (!found.ok) return errorResult(found.message, found.kind);
      return okResult({ candidates: found.candidates, ...(found.reason !== undefined ? { reason: found.reason } : {}) });
    }),
  );

  server.registerTool(
    'list_designs',
    {
      description: 'List all saved designs as id, name and postcode (a Draft also has draftOf, the id of the design it was copied from). Arguments are ignored.',
      inputSchema: {},
      outputSchema: designListOutput,
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    guard(async () => okResult({ designs: await store.listSummaries() })),
  );

  server.registerTool(
    'get_demo_info',
    {
      description: 'Returns the ids of the protected demo designs (empty unless DEMO_SEED is true). Arguments are ignored.',
      inputSchema: {},
      outputSchema: { seededIds: z.array(z.string()) },
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    guard(async () => okResult({ seededIds: process.env.DEMO_SEED === 'true' ? seededIds() : [] })),
  );

  server.registerResource(
    'design',
    new ResourceTemplate('design://{id}', {
      list: async () => ({
        resources: (await store.listIds()).map((id) => ({
          uri: `design://${id}`,
          name: id,
          mimeType: 'application/json',
        })),
      }),
    }),
    { description: 'A yard design stored as JSON.', mimeType: 'application/json' },
    async (uri, variables) => {
      const raw = variables.id;
      const id = Array.isArray(raw) ? undefined : raw;
      // Validate before any store/filesystem access (Requirements 12.4, 12.5).
      if (id === undefined || !isValidDesignId(id)) {
        throw new McpError(RESOURCE_NOT_FOUND, 'Resource not found');
      }
      const loaded = await store.load(id);
      if (loaded.status === 'not_found') {
        throw new McpError(RESOURCE_NOT_FOUND, 'Resource not found');
      }
      if (loaded.status !== 'ok') {
        throw new McpError(ErrorCode.InternalError, CORRUPT_MESSAGE);
      }
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(loaded.design),
          },
        ],
      };
    },
  );

  return server;
}
