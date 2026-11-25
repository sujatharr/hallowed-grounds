export interface McpToolDef {
  name: string;
  description?: string;
  inputSchema: unknown;
}

export interface McpCallResult {
  isError?: boolean;
  content: Array<{ type: string; text?: string }>;
  structuredContent?: unknown;
}

export interface McpClientPort {
  listTools(): Promise<McpToolDef[]>;
  callTool(name: string, args: Record<string, unknown>): Promise<McpCallResult>;
}
