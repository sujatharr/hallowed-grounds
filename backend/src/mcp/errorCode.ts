import type { McpCallResult } from './types.js';

/**
 * The machine-readable error code of an MCP tool result, or undefined when the
 * result is not an error or carries no string code (`_meta.code`).
 */
export function errorCode(result: McpCallResult): string | undefined {
  if (result.isError !== true) return undefined;
  const code = result._meta?.code;
  return typeof code === 'string' ? code : undefined;
}
