import type { ClaudeToolDef } from '../claude/types.js';
import type { McpToolDef } from './types.js';

export interface ToolConversionResult {
  tools: ClaudeToolDef[];
  errors: string[];
}

/**
 * Convert MCP tool definitions to Claude tool definitions.
 * - Tools whose name is not in the allowlist are dropped silently.
 * - A missing description becomes "".
 * - Tools missing `name` or `inputSchema` are excluded and reported in `errors`
 *   (by name when present, otherwise by list index).
 */
export function mcpToolsToClaudeTools(
  mcpTools: readonly McpToolDef[],
  allowlist: readonly string[],
): ToolConversionResult {
  const tools: ClaudeToolDef[] = [];
  const errors: string[] = [];

  mcpTools.forEach((raw, index) => {
    const tool = raw as Partial<McpToolDef> | null | undefined;
    const name = tool?.name;
    const hasName = typeof name === 'string' && name.length > 0;

    if (!hasName) {
      errors.push(`Invalid MCP tool at index ${index}: missing name`);
      return;
    }
    if (!allowlist.includes(name)) return;

    if (tool?.inputSchema === undefined || tool.inputSchema === null) {
      errors.push(`Invalid MCP tool "${name}": missing inputSchema`);
      return;
    }

    tools.push({
      name,
      description: tool.description ?? '',
      input_schema: tool.inputSchema,
    });
  });

  return { tools, errors };
}
