import type { Context } from 'hono';
import { log } from '../log.js';
import { isDesignNotFound } from '../mcp/designNotFound.js';
import { errorCode } from '../mcp/errorCode.js';
import type { McpCallResult, McpClientPort } from '../mcp/types.js';
import { toErrorBody } from '../server.js';
import { validateCreateDesign } from '../validation/createDesign.js';
import { validateSetPetsBody } from '../validation/setPets.js';

export const MCP_CALL_TIMEOUT_MS = 5_000;

const UNAVAILABLE_MESSAGE = 'The MCP server is unavailable';
const CALL_FAILED_MESSAGE = 'The MCP server call failed';

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`MCP call timed out after ${ms} ms`)), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

/** Extracts the JSON payload of a successful tool result: structuredContent, else the first text block parsed as JSON. */
function extractPayload(result: McpCallResult): unknown {
  if (result.structuredContent !== undefined && result.structuredContent !== null) {
    return result.structuredContent;
  }
  const block = result.content.find((c) => c.type === 'text' && typeof c.text === 'string');
  if (!block || typeof block.text !== 'string') throw new Error('MCP result has no payload');
  return JSON.parse(block.text) as unknown;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function errMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** The Server's own text for an error result, or a fallback when it has none. */
function serverMessage(result: McpCallResult, fallback: string): string {
  const block = result.content.find((b) => b.type === 'text' && typeof b.text === 'string');
  return block && typeof block.text === 'string' && block.text.length > 0 ? block.text : fallback;
}

/**
 * PUT /api/designs/:id/structures/:sid/louvres. Calls set_louvres directly (no model) and returns the updated Design.
 * Statuses are decided from the error code only, never from message text.
 */
export async function handleSetLouvres(c: Context, deps: { mcp: McpClientPort }): Promise<Response> {
  const id = c.req.param('id') ?? '';
  if (!DESIGN_ID_PATTERN.test(id)) {
    return c.json(toErrorBody(INVALID_ID_MESSAGE), 400);
  }
  const sid = c.req.param('sid') ?? '';
  if (sid.trim().length === 0) {
    return c.json(toErrorBody('The structure id is not valid'), 400);
  }
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json(toErrorBody('Request body must be valid JSON'), 400);
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return c.json(toErrorBody('Request body must be a JSON object'), 400);
  }
  const state = (body as Record<string, unknown>).state;
  if (state !== 'open' && state !== 'closed') {
    return c.json(toErrorBody('state must be "open" or "closed"'), 400);
  }
  if (deps.mcp.available === false) {
    return c.json(toErrorBody(UNAVAILABLE_MESSAGE), 503);
  }
  try {
    const result = await withTimeout(
      deps.mcp.callTool('set_louvres', { design_id: id, structure_id: sid, state }),
      MCP_CALL_TIMEOUT_MS,
    );
    const code = errorCode(result);
    if (code === 'design_not_found') {
      return c.json(toErrorBody(`Design not found: ${id}`), 404);
    }
    if (code === 'item_not_found') {
      return c.json(toErrorBody(`Item not found: ${sid}`), 404);
    }
    if (code === 'not_a_louvred_roof') {
      return c.json(toErrorBody(serverMessage(result, 'That structure is not a louvred roof.')), 409);
    }
    if (result.isError === true) {
      log('set_louvres returned an error result');
      return c.json(toErrorBody(CALL_FAILED_MESSAGE), 502);
    }
    const payload = extractPayload(result);
    if (!isPlainObject(payload)) throw new Error('set_louvres result is not an object');
    return c.json(payload, 200);
  } catch (e) {
    log(`set_louvres failed: ${errMessage(e)}`);
    return c.json(toErrorBody(CALL_FAILED_MESSAGE), 502);
  }
}

/**
 * PUT /api/designs/:id/items/:itemId/keep with body { keep: boolean }. Calls set_keep directly (no model) and returns
 * the updated Design. Statuses are decided from the error code only, never from message text.
 */
export async function handleSetKeep(c: Context, deps: { mcp: McpClientPort }): Promise<Response> {
  const id = c.req.param('id') ?? '';
  if (!DESIGN_ID_PATTERN.test(id)) {
    return c.json(toErrorBody(INVALID_ID_MESSAGE), 400);
  }
  const itemId = c.req.param('itemId') ?? '';
  if (itemId.trim().length === 0) {
    return c.json(toErrorBody('The item id is not valid'), 400);
  }
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json(toErrorBody('Request body must be valid JSON'), 400);
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return c.json(toErrorBody('Request body must be a JSON object'), 400);
  }
  const keep = (body as Record<string, unknown>).keep;
  if (typeof keep !== 'boolean') {
    return c.json(toErrorBody('keep must be true or false'), 400);
  }
  if (deps.mcp.available === false) {
    return c.json(toErrorBody(UNAVAILABLE_MESSAGE), 503);
  }
  try {
    const result = await withTimeout(
      deps.mcp.callTool('set_keep', { design_id: id, item_id: itemId, keep }),
      MCP_CALL_TIMEOUT_MS,
    );
    const code = errorCode(result);
    if (code === 'design_not_found') {
      return c.json(toErrorBody(`Design not found: ${id}`), 404);
    }
    if (code !== undefined && code.endsWith('not_found')) {
      return c.json(toErrorBody(`Item not found: ${itemId}`), 404);
    }
    if (result.isError === true) {
      log('set_keep returned an error result');
      return c.json(toErrorBody(CALL_FAILED_MESSAGE), 502);
    }
    const payload = extractPayload(result);
    if (!isPlainObject(payload)) throw new Error('set_keep result is not an object');
    return c.json(payload, 200);
  } catch (e) {
    log(`set_keep failed: ${errMessage(e)}`);
    return c.json(toErrorBody(CALL_FAILED_MESSAGE), 502);
  }
}

export async function handleListDesigns(c: Context, deps: { mcp: McpClientPort }): Promise<Response> {
  if (deps.mcp.available === false) {
    return c.json(toErrorBody(UNAVAILABLE_MESSAGE), 503);
  }
  try {
    const result = await withTimeout(deps.mcp.callTool('list_designs', {}), MCP_CALL_TIMEOUT_MS);
    if (result.isError === true) {
      log('list_designs returned an error result');
      return c.json(toErrorBody(CALL_FAILED_MESSAGE), 502);
    }
    const payload = extractPayload(result);
    const list = Array.isArray(payload) ? payload : isPlainObject(payload) ? payload.designs : undefined;
    if (!Array.isArray(list)) throw new Error('list_designs result is not a list');
    return c.json(list, 200);
  } catch (e) {
    log(`list_designs failed: ${errMessage(e)}`);
    return c.json(toErrorBody(CALL_FAILED_MESSAGE), 502);
  }
}

export async function handleCreateDesign(c: Context, deps: { mcp: McpClientPort }): Promise<Response> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json(toErrorBody('Request body must be valid JSON'), 400);
  }
  const v = validateCreateDesign(body);
  if (!v.ok) return c.json(toErrorBody(v.error), 400);
  if (deps.mcp.available === false) {
    return c.json(toErrorBody(UNAVAILABLE_MESSAGE), 503);
  }
  const { name, postcode, lotWidth: w, lotDepth: d, northAngle } = v.value;
  const lot_boundary = [
    [0, 0],
    [w, 0],
    [w, d],
    [0, d],
  ];
  try {
    const result = await withTimeout(
      deps.mcp.callTool('create_design', { name, postcode, lot_boundary, northAngle }),
      MCP_CALL_TIMEOUT_MS,
    );
    if (result.isError === true) {
      log('create_design returned an error result');
      return c.json(toErrorBody(CALL_FAILED_MESSAGE), 502);
    }
    const payload = extractPayload(result);
    if (!isPlainObject(payload)) throw new Error('create_design result is not an object');
    return c.json(payload, 201);
  } catch (e) {
    log(`create_design failed: ${errMessage(e)}`);
    return c.json(toErrorBody(CALL_FAILED_MESSAGE), 502);
  }
}

const INVALID_ID_MESSAGE = 'The design id is not valid';
const DESIGN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** GET /api/designs/:id/check. Calls the check_design tool directly (no model) and returns the Check_Result. */
export async function handleCheckDesign(c: Context, deps: { mcp: McpClientPort }): Promise<Response> {
  const id = c.req.param('id') ?? '';
  if (!DESIGN_ID_PATTERN.test(id)) {
    return c.json(toErrorBody(INVALID_ID_MESSAGE), 400);
  }
  if (deps.mcp.available === false) {
    return c.json(toErrorBody(UNAVAILABLE_MESSAGE), 503);
  }
  try {
    const result = await withTimeout(deps.mcp.callTool('check_design', { design_id: id }), MCP_CALL_TIMEOUT_MS);
    if (isDesignNotFound(result)) {
      return c.json(toErrorBody(`Design not found: ${id}`), 404);
    }
    if (result.isError === true) {
      log('check_design returned an error result');
      return c.json(toErrorBody(CALL_FAILED_MESSAGE), 502);
    }
    const payload = extractPayload(result);
    if (!isPlainObject(payload)) throw new Error('check_design result is not an object');
    return c.json(payload, 200);
  } catch (e) {
    log(`check_design failed: ${errMessage(e)}`);
    return c.json(toErrorBody(CALL_FAILED_MESSAGE), 502);
  }
}

/**
 * GET /api/designs/:id/sun-map?season=summer|winter&cell=0.5..2. Calls get_sun_map directly (no model) and
 * returns the Sun_Map. Statuses are decided from the error code only, never from message text.
 */
export async function handleGetSunMap(c: Context, deps: { mcp: McpClientPort }): Promise<Response> {
  const id = c.req.param('id') ?? '';
  if (!DESIGN_ID_PATTERN.test(id)) {
    return c.json(toErrorBody(INVALID_ID_MESSAGE), 400);
  }
  const season = c.req.query('season');
  if (season !== 'summer' && season !== 'winter') {
    return c.json(toErrorBody('season must be "summer" or "winter"'), 400);
  }
  const args: Record<string, unknown> = { design_id: id, season };
  const rawCell = c.req.query('cell');
  if (rawCell !== undefined) {
    const cell = rawCell.trim() === '' ? Number.NaN : Number(rawCell);
    if (!Number.isFinite(cell) || cell < 0.5 || cell > 2) {
      return c.json(toErrorBody('cell must be a number from 0.5 to 2 metres'), 400);
    }
    args.cell = cell;
  }
  if (deps.mcp.available === false) {
    return c.json(toErrorBody(UNAVAILABLE_MESSAGE), 503);
  }
  try {
    const result = await withTimeout(deps.mcp.callTool('get_sun_map', args), MCP_CALL_TIMEOUT_MS);
    if (errorCode(result) === 'design_not_found') {
      return c.json(toErrorBody(`Design not found: ${id}`), 404);
    }
    if (result.isError === true) {
      log('get_sun_map returned an error result');
      return c.json(toErrorBody(CALL_FAILED_MESSAGE), 502);
    }
    const payload = extractPayload(result);
    if (!isPlainObject(payload)) throw new Error('get_sun_map result is not an object');
    return c.json(payload, 200);
  } catch (e) {
    log(`get_sun_map failed: ${errMessage(e)}`);
    return c.json(toErrorBody(CALL_FAILED_MESSAGE), 502);
  }
}

/** PUT /api/designs/:id/pets. Calls set_pets directly (no model) and returns the updated Design. */
export async function handleSetPets(c: Context, deps: { mcp: McpClientPort }): Promise<Response> {
  const id = c.req.param('id') ?? '';
  if (!DESIGN_ID_PATTERN.test(id)) {
    return c.json(toErrorBody(INVALID_ID_MESSAGE), 400);
  }
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json(toErrorBody('Request body must be valid JSON'), 400);
  }
  const v = validateSetPetsBody(body);
  if (!v.ok) return c.json(toErrorBody(v.error), 400);
  if (deps.mcp.available === false) {
    return c.json(toErrorBody(UNAVAILABLE_MESSAGE), 503);
  }
  try {
    const result = await withTimeout(
      deps.mcp.callTool('set_pets', { design_id: id, has_pets: v.value.hasPets }),
      MCP_CALL_TIMEOUT_MS,
    );
    if (isDesignNotFound(result)) {
      return c.json(toErrorBody(`Design not found: ${id}`), 404);
    }
    if (result.isError === true) {
      log('set_pets returned an error result');
      return c.json(toErrorBody(CALL_FAILED_MESSAGE), 502);
    }
    const payload = extractPayload(result);
    if (!isPlainObject(payload)) throw new Error('set_pets result is not an object');
    return c.json(payload, 200);
  } catch (e) {
    log(`set_pets failed: ${errMessage(e)}`);
    return c.json(toErrorBody(CALL_FAILED_MESSAGE), 502);
  }
}

/**
 * DELETE /api/designs/:id/items/:itemId. Calls remove_item directly (no model) and returns the updated Design.
 * The item id check mirrors the remove_item validator in `src/validator.ts` (a non-blank string); the MCP
 * server stays the only other check. 404s are decided from the error code only, never from message text.
 */
export async function handleRemoveItem(c: Context, deps: { mcp: McpClientPort }): Promise<Response> {
  const id = c.req.param('id') ?? '';
  if (!DESIGN_ID_PATTERN.test(id)) {
    return c.json(toErrorBody(INVALID_ID_MESSAGE), 400);
  }
  const itemId = c.req.param('itemId') ?? '';
  if (itemId.trim().length === 0) {
    return c.json(toErrorBody('The item id is not valid'), 400);
  }
  if (deps.mcp.available === false) {
    return c.json(toErrorBody(UNAVAILABLE_MESSAGE), 503);
  }
  try {
    const result = await withTimeout(
      deps.mcp.callTool('remove_item', { design_id: id, item_id: itemId }),
      MCP_CALL_TIMEOUT_MS,
    );
    const code = errorCode(result);
    if (code === 'design_not_found') {
      return c.json(toErrorBody(`Design not found: ${id}`), 404);
    }
    if (code === 'item_not_found') {
      return c.json(toErrorBody(`Item not found: ${itemId}`), 404);
    }
    if (code === 'item_kept') {
      return c.json(toErrorBody(serverMessage(result, 'That item is marked keep. Nothing was removed.')), 409);
    }
    if (result.isError === true) {
      log('remove_item returned an error result');
      return c.json(toErrorBody(CALL_FAILED_MESSAGE), 502);
    }
    const payload = extractPayload(result);
    if (!isPlainObject(payload)) throw new Error('remove_item result is not an object');
    return c.json(payload, 200);
  } catch (e) {
    log(`remove_item failed: ${errMessage(e)}`);
    return c.json(toErrorBody(CALL_FAILED_MESSAGE), 502);
  }
}

/**
 * POST /api/designs/:id/beds/:bedId/arrange. Calls arrange_bed directly (no model) and returns the updated Design.
 * Statuses are decided from the error code only, never from message text.
 */
export async function handleArrangeBed(c: Context, deps: { mcp: McpClientPort }): Promise<Response> {
  const id = c.req.param('id') ?? '';
  if (!DESIGN_ID_PATTERN.test(id)) {
    return c.json(toErrorBody(INVALID_ID_MESSAGE), 400);
  }
  const bedId = c.req.param('bedId') ?? '';
  if (bedId.trim().length === 0) {
    return c.json(toErrorBody('The bed id is not valid'), 400);
  }
  if (deps.mcp.available === false) {
    return c.json(toErrorBody(UNAVAILABLE_MESSAGE), 503);
  }
  try {
    const result = await withTimeout(
      deps.mcp.callTool('arrange_bed', { design_id: id, bed_id: bedId }),
      MCP_CALL_TIMEOUT_MS,
    );
    const code = errorCode(result);
    if (code === 'design_not_found') {
      return c.json(toErrorBody(`Design not found: ${id}`), 404);
    }
    if (code === 'bed_not_found') {
      return c.json(toErrorBody(`Bed not found: ${bedId}`), 404);
    }
    if (code === 'does_not_fit') {
      const block = result.content.find((b) => b.type === 'text' && typeof b.text === 'string');
      const message =
        block && typeof block.text === 'string' && block.text.length > 0
          ? block.text
          : 'The plants do not fit in rows. Nothing was moved.';
      return c.json(toErrorBody(message), 409);
    }
    if (result.isError === true) {
      log('arrange_bed returned an error result');
      return c.json(toErrorBody(CALL_FAILED_MESSAGE), 502);
    }
    const payload = extractPayload(result);
    if (!isPlainObject(payload)) throw new Error('arrange_bed result is not an object');
    return c.json(payload, 200);
  } catch (e) {
    log(`arrange_bed failed: ${errMessage(e)}`);
    return c.json(toErrorBody(CALL_FAILED_MESSAGE), 502);
  }
}

/** POST /api/designs/:id/clear-plants. Calls clear_plants directly (no model) and returns the updated Design. */
export async function handleClearPlants(c: Context, deps: { mcp: McpClientPort }): Promise<Response> {
  const id = c.req.param('id') ?? '';
  if (!DESIGN_ID_PATTERN.test(id)) {
    return c.json(toErrorBody(INVALID_ID_MESSAGE), 400);
  }
  if (deps.mcp.available === false) {
    return c.json(toErrorBody(UNAVAILABLE_MESSAGE), 503);
  }
  try {
    const result = await withTimeout(deps.mcp.callTool('clear_plants', { design_id: id }), MCP_CALL_TIMEOUT_MS);
    if (errorCode(result) === 'design_not_found') {
      return c.json(toErrorBody(`Design not found: ${id}`), 404);
    }
    if (result.isError === true) {
      log('clear_plants returned an error result');
      return c.json(toErrorBody(CALL_FAILED_MESSAGE), 502);
    }
    const payload = extractPayload(result);
    if (!isPlainObject(payload)) throw new Error('clear_plants result is not an object');
    return c.json(payload, 200);
  } catch (e) {
    log(`clear_plants failed: ${errMessage(e)}`);
    return c.json(toErrorBody(CALL_FAILED_MESSAGE), 502);
  }
}

export async function handleGetDesign(c: Context, deps: { mcp: McpClientPort }): Promise<Response> {
  const id = c.req.param('id') ?? '';
  if (!DESIGN_ID_PATTERN.test(id)) {
    return c.json(toErrorBody(INVALID_ID_MESSAGE), 400);
  }
  if (deps.mcp.available === false) {
    return c.json(toErrorBody(UNAVAILABLE_MESSAGE), 503);
  }
  try {
    const result = await withTimeout(deps.mcp.callTool('get_design', { design_id: id }), MCP_CALL_TIMEOUT_MS);
    if (isDesignNotFound(result)) {
      return c.json(toErrorBody(`Design not found: ${id}`), 404);
    }
    if (result.isError === true) {
      log('get_design returned an error result');
      return c.json(toErrorBody(CALL_FAILED_MESSAGE), 502);
    }
    const payload = extractPayload(result);
    if (!isPlainObject(payload)) throw new Error('get_design result is not an object');
    return c.json(payload, 200);
  } catch (e) {
    log(`get_design failed: ${errMessage(e)}`);
    return c.json(toErrorBody(CALL_FAILED_MESSAGE), 502);
  }
}
