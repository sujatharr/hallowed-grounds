import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { CheckResult } from './checkDesign.js';
import type { Design, DesignSummary } from './types.js';

export function okResult(
  data: Design | { designs: DesignSummary[] } | CheckResult | object,
): CallToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(data) }],
    structuredContent: data as unknown as Record<string, unknown>,
  };
}

/**
 * An error result. `extra.failures` adds the complete, uncut list of failures as a second text block
 * (the backend sends all text blocks to the model). The first block stays the short message.
 * There is no structuredContent: a client that has the tool's outputSchema (any client that called
 * listTools) rejects an error result whose structuredContent does not match it, and the model then
 * never sees the failures.
 */
export function errorResult(message: string, code?: string, extra?: { failures: readonly object[] }): CallToolResult {
  return {
    isError: true,
    content: [
      { type: 'text', text: message },
      ...(extra === undefined ? [] : [{ type: 'text' as const, text: JSON.stringify({ failures: extra.failures }) }]),
    ],
    ...(code === undefined ? {} : { _meta: { code } }),
  };
}
