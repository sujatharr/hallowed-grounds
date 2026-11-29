export interface McpToolDef {
  name: string;
  description?: string;
  inputSchema: unknown;
}

export interface McpCallResult {
  isError?: boolean;
  content: Array<{ type: string; text?: string }>;
  structuredContent?: unknown;
  _meta?: { code?: string };
}

export interface McpClientPort {
  /** False while the MCP server is unavailable. Ports that omit it are treated as available. */
  readonly available?: boolean;
  listTools(): Promise<McpToolDef[]>;
  callTool(name: string, args: Record<string, unknown>): Promise<McpCallResult>;
}
