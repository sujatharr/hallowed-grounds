import type { McpCallResult } from './types.js';

/**
 * Machine-readable prefix the MCP server puts on its "design not found"
 * error text. Must stay in sync with `NOT_FOUND_PREFIX` in `src/server.ts`.
 */
export const NOT_FOUND_PREFIX = 'NOT_FOUND:';

/** True when an MCP tool result is an error whose text starts with NOT_FOUND_PREFIX. */
export function isDesignNotFound(result: McpCallResult): boolean {
  if (result.isError !== true) return false;
  return result.content.some(
    (c) => c.type === 'text' && typeof c.text === 'string' && c.text.startsWith(NOT_FOUND_PREFIX),
  );
}
