import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import { ErrorCode, McpError } from '@modelcontextprotocol/sdk/types.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { isValidDesignId, newDesignId } from './ids.js';
import { log } from './log.js';
import { checkDesign } from './checkDesign.js';
import { alongBedRect } from './alongBed.js';
import { arrangeBed } from './arrangeBed.js';
import { compassToPage } from './sun/pageDirection.js';
import {
  addBed,
  addStructure,
  clearPlacements,
  createDesign,
  placePlant,
  removeItem,
  setPets,
} from './operations.js';
import { TAGS } from './plants/validatePlant.js';
import type { PlantCatalogue } from './plants/types.js';
import { bedSunHours } from './sun/sunHours.js';
import { locationForPostcode } from './sun/location.js';
import { defaultAnalysisDates } from './sun/sunPosition.js';
import { suggestPlants } from './suggestPlants.js';
import { errorResult, okResult } from './response.js';
import {
  addBedOutput,
  checkDesignOutput,
  designListOutput,
  designOutput,
  placePlantOutput,
  suggestPlantsOutput,
} from './outputSchemas.js';
import type { DesignStore, LoadResult } from './store.js';
import {
  validateAddBed,
  validateArrangeBed,
  validateAddStructure,
  validateCheckDesign,
  validateClearPlants,
  validateCreateDesign,
  validateGetDesign,
  validatePlacePlant,
  validateRemoveItem,
  validateSetPets,
  validateSuggestPlants,
} from './validator.js';
import { DEFAULT_HEIGHTS, MAX_STRUCTURE_HEIGHT, MIN_STRUCTURE_HEIGHT } from './structureHeight.js';
import { ENCLOSURE_TYPES } from './types.js';
import type { Design } from './types.js';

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
const addStructureDescription = `Add a structure (house, shed, fence, water_tank, compost_bin, patio, path, seating, or an enclosure: ${enclosureTypeList}) to a design. The polygon is [x, y] points in metres in plan coordinates: (0,0) is the lot's bottom-left corner as drawn, x increases right, y increases up. Left/right/up/down mean the page, not the compass. A fence is a thin polygon about 0.1 m wide. Obstacles may not overlap beds or other structures, except that a path may overlap an enclosure. Enclosures (${enclosureTypeList}) may cover beds to protect them from wildlife, but must fully cover a bed or not overlap its interior at all. ${heightSentence}`;
const addStructureInput = {
  design_id: z.unknown().describe('ID of the design to add the structure to.'),
  name: z.unknown().describe('Structure name, 1 to 100 characters, unique among the design structures.'),
  type: z
    .unknown()
    .describe(`Structure type: house, shed, fence, water_tank, compost_bin, patio, path, seating, ${enclosureTypeList}.`),
  polygon: z
    .unknown()
    .describe(
      "Structure outline as [x, y] points in metres, in plan coordinates: (0,0) is the lot's bottom-left corner as drawn, x increases right, y increases up. Left/right/up/down mean the page, not the compass.",
    ),
  height: z.unknown().optional().describe(heightSentence),
};
const locationNote =
  'The Location is approximate: it is the state capital for the postcode range, and Brisbane for postcodes 4000 to 4179.';
const suggestPlantsDescription = `Suggest plants from the Catalogue for a bed, ranked by how well they fit the bed's sun (summer and winter hours) and size. Results come from the Catalogue only; plants marked verified false are AI-drafted and not yet checked by a person, and verified true means the plant's pet status was checked against the ASPCA. Setting pet_safe true returns only plants whose pet status is non_toxic; toxic and not_listed plants are excluded. Returns up to 10 suggestions plus the bed's summer and winter sun hours and the Location used. ${locationNote} Does not change the design.`;
const suggestPlantsInput = {
  design_id: z.unknown().describe('ID of the design.'),
  bed_id: z.unknown().describe('ID of the bed to suggest plants for.'),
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
};
const checkDesignDescription = `Check a design and report, for every bed, the summer and winter sun hours, plus structured warnings (scorch, sulk, crowding, pet_toxic, possum, and pet_unlisted, which appears only when the design has pets) for placed plants. Sun hours include shade from structures and the transmission of enclosures. ${locationNote} Does not change the design.`;
const checkDesignInput = { design_id: z.unknown().describe('ID of the design to check.') };
const removeItemInput = { design_id: z.unknown(), item_id: z.unknown() };
const clearPlantsDescription =
  'Remove every plant placement from a design in one step. Beds and structures are kept. Returns the complete updated design; a design with no placements is returned unchanged.';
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

export function createServer(store: DesignStore, catalogue: PlantCatalogue): McpServer {
  const server = new McpServer({ name: 'hallowed-grounds', version: '0.1.0' });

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

  /** Load a design, apply a pure operation, save. Runs under the per-design lock. */
  async function mutate(
    designId: string,
    op: (design: Design) => { ok: true; design: Design } | { ok: false; message: string; kind?: string },
    extra?: (saved: Design) => object,
  ): Promise<{ result: CallToolResult; saved: boolean }> {
    return store.withLock(designId, async () => {
      const loaded = await store.load(designId);
      if (loaded.status !== 'ok') return { result: loadFailure(loaded), saved: false };
      const outcome = op(loaded.design);
      if (!outcome.ok) return { result: errorResult(outcome.message, outcome.kind), saved: false };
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
    'add_structure',
    {
      description: addStructureDescription,
      inputSchema: addStructureInput,
      outputSchema: designOutput,
    },
    guard(async (args: unknown) => {
      const v = validateAddStructure(args);
      if (!v.ok) return errorResult(v.error.message);
      const { designId, name, type, polygon, height } = v.value;
      const { result, saved } = await mutate(designId, (design) =>
        addStructure(
          design,
          height === undefined ? { name, type, polygon } : { name, type, polygon, height },
          newDesignId(),
        ),
      );
      if (saved) notifyListChanged();
      return result;
    }),
  );

  server.registerTool(
    'remove_item',
    {
      description:
        'Remove a bed, structure or plant placement from a design by item_id. Removing a bed also removes its plant placements. A plant placement can be removed by its own id. Removing an enclosure keeps its beds and clears their protection.',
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
      const v = validateSuggestPlants(args);
      if (!v.ok) return errorResult(v.error.message);
      const { designId, bedId, ...filters } = v.value;
      const loaded = await store.load(designId);
      if (loaded.status !== 'ok') return loadFailure(loaded);
      const design = loaded.design;
      const bed = design.beds.find((b) => b.id === bedId);
      if (!bed) {
        const ids = design.beds.map((b) => b.id).join(', ') || 'none';
        return errorResult(`Invalid bed_id: no bed with this id exists in the design. Bed ids: ${ids}`);
      }
      const [summerDate, , winterDate] = defaultAnalysisDates(new Date().getFullYear());
      const summerHours = bedSunHours(bed.polygon, bed.enclosureId, design, summerDate!);
      const winterHours = bedSunHours(bed.polygon, bed.enclosureId, design, winterDate!);
      const suggestions = suggestPlants(bed, summerHours, winterHours, catalogue, filters);
      return okResult({
        suggestions,
        bed: { id: bed.id, name: bed.name, summerHours, winterHours },
        location: locationForPostcode(design.postcode),
      });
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
      const { designId, bedId, plantId, position } = v.value;
      const newId = newDesignId();
      const year = new Date().getFullYear();
      const { result, saved } = await mutate(
        designId,
        (design) => placePlant(design, { bedId, plantId, position }, catalogue, newId),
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
    'list_designs',
    {
      description: 'List all saved designs as id, name and postcode. Arguments are ignored.',
      inputSchema: {},
      outputSchema: designListOutput,
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    guard(async () => okResult({ designs: await store.listSummaries() })),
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
