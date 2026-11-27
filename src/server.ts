import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import { ErrorCode, McpError } from '@modelcontextprotocol/sdk/types.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { isValidDesignId, newDesignId } from './ids.js';
import { log } from './log.js';
import { addBed, addStructure, createDesign, removeItem } from './operations.js';
import { errorResult, okResult } from './response.js';
import { DesignSchema } from './schema.js';
import type { DesignStore, LoadResult } from './store.js';
import {
  validateAddBed,
  validateAddStructure,
  validateCreateDesign,
  validateGetDesign,
  validateRemoveItem,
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
};
const addBedInput = {
  design_id: z.unknown().describe('ID of the design to add the bed to.'),
  name: z.unknown().describe('Bed name, 1 to 100 characters, unique within the design.'),
  polygon: z
    .unknown()
    .describe(
      "Bed outline as [x, y] points in metres, in plan coordinates: (0,0) is the lot's bottom-left corner as drawn, x increases right, y increases up. Left/right/up/down mean the page, not the compass.",
    ),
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
const removeItemInput = { design_id: z.unknown(), item_id: z.unknown() };

const designOutput = DesignSchema.shape;
const listOutput = {
  designs: z.array(z.object({ id: z.string(), name: z.string(), postcode: z.string() })),
};

function loadFailure(result: Exclude<LoadResult, { status: 'ok' }>): CallToolResult {
  return errorResult(result.status === 'not_found' ? NOT_FOUND_MESSAGE : CORRUPT_MESSAGE);
}

export function createServer(store: DesignStore): McpServer {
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
    op: (design: Design) => { ok: true; design: Design } | { ok: false; message: string },
  ): Promise<{ result: CallToolResult; saved: boolean }> {
    return store.withLock(designId, async () => {
      const loaded = await store.load(designId);
      if (loaded.status !== 'ok') return { result: loadFailure(loaded), saved: false };
      const outcome = op(loaded.design);
      if (!outcome.ok) return { result: errorResult(outcome.message), saved: false };
      const saved = await store.save(outcome.design);
      if (saved.status !== 'ok') return { result: errorResult(saved.message), saved: false };
      return { result: okResult(outcome.design), saved: true };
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
      description:
        'Create a new empty yard design with a name, a 4-digit postcode and a lot boundary (polygon of [x, y] points in metres).',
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
        "Add a garden bed (polygon of [x, y] points in metres, surface mulch|gravel) to a design. Areas of the lot without a bed are lawn, so do not add a bed for lawn. Beds may sit inside enclosures (netted_enclosure, shade_house, glasshouse), which protects them, but a bed must be fully inside or fully outside an enclosure. Beds may not overlap obstacles such as a house, shed, fence or path. If the user gives no size or position, choose a typical size for the bed's purpose, place it sensibly inside the lot, and state the chosen dimensions and position in your reply. Left, right, up and down refer to the page, not the compass. When the user names a compass direction, use the design's northAngle (degrees clockwise from the top of the plan to true north) to work out which side of the page that is.",
      inputSchema: addBedInput,
      outputSchema: designOutput,
    },
    guard(async (args: unknown) => {
      const v = validateAddBed(args);
      if (!v.ok) return errorResult(v.error.message);
      const { designId, name, polygon, surface } = v.value;
      const { result } = await mutate(designId, (design) =>
        addBed(design, { name, polygon, surface }, newDesignId()),
      );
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
        'Remove a bed, structure or plant placement from a design by item_id. Removing a bed also removes its plant placements. Removing an enclosure keeps its beds and clears their protection.',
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
    'list_designs',
    {
      description: 'List all saved designs as id, name and postcode. Arguments are ignored.',
      inputSchema: {},
      outputSchema: listOutput,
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
