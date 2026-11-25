import type { Context } from 'hono';
import { log } from '../log.js';
import { isDesignNotFound } from '../mcp/designNotFound.js';
import type { McpCallResult, McpClientPort } from '../mcp/types.js';
import { toErrorBody } from '../server.js';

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

export async function handleGetDesign(c: Context, deps: { mcp: McpClientPort }): Promise<Response> {
  const id = c.req.param('id') ?? '';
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
