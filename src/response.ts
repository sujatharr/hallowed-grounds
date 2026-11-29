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

export function errorResult(message: string, code?: string): CallToolResult {
  return {
    isError: true,
    content: [{ type: 'text', text: message }],
    ...(code === undefined ? {} : { _meta: { code } }),
  };
}
