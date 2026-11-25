import type {
  ClaudeClientPort,
  ClaudeContentBlock,
  ClaudeMessage,
  ClaudeResponse,
  ClaudeToolDef,
} from '../../src/claude/types.js';
import type { McpCallResult, McpClientPort, McpToolDef } from '../../src/mcp/types.js';

export interface ClaudeCall {
  system: string;
  messages: ClaudeMessage[];
  tools: ClaudeToolDef[];
}

export type ClaudeScriptStep = ClaudeResponse | Error | ((call: ClaudeCall) => ClaudeResponse | Promise<ClaudeResponse>);

/**
 * Scriptable fake. Each send() consumes the next step of the script. Calls are
 * recorded as deep copies, so later mutation of the message array by the loop
 * does not change what was recorded.
 */
export class FakeClaudeClient implements ClaudeClientPort {
  readonly calls: ClaudeCall[] = [];
  private index = 0;

  constructor(private readonly script: ClaudeScriptStep[] = [], private readonly repeatLast = false) {}

  async send(params: ClaudeCall): Promise<ClaudeResponse> {
    this.calls.push(structuredClone(params));
    let step: ClaudeScriptStep | undefined = this.script[this.index];
    if (step === undefined && this.repeatLast) step = this.script[this.script.length - 1];
    this.index++;
    if (step === undefined) throw new Error('FakeClaudeClient: script exhausted');
    if (step instanceof Error) throw step;
    if (typeof step === 'function') return step(params);
    return step;
  }
}

export type McpCallHandler = (
  name: string,
  args: Record<string, unknown>,
) => McpCallResult | Promise<McpCallResult>;

export interface McpCall {
  name: string;
  args: Record<string, unknown>;
}

export const okResult = (text = 'ok'): McpCallResult => ({ content: [{ type: 'text', text }] });
export const errorResult = (text = 'failed'): McpCallResult => ({
  isError: true,
  content: [{ type: 'text', text }],
});

/** Scriptable fake MCP client; the handler may return a result or throw. */
export class FakeMcpClient implements McpClientPort {
  readonly calls: McpCall[] = [];
  listToolsCalls = 0;

  constructor(
    private readonly handler: McpCallHandler = () => okResult(),
    private readonly toolDefs: McpToolDef[] = [],
  ) {}

  async listTools(): Promise<McpToolDef[]> {
    this.listToolsCalls++;
    return this.toolDefs;
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<McpCallResult> {
    this.calls.push({ name, args: structuredClone(args) });
    return this.handler(name, args);
  }
}

// Script-building helpers
export const textBlock = (text: string): ClaudeContentBlock => ({ type: 'text', text });
export const toolUse = (
  id: string,
  name: string,
  input: Record<string, unknown> = {},
): ClaudeContentBlock => ({ type: 'tool_use', id, name, input });
export const response = (...content: ClaudeContentBlock[]): ClaudeResponse => ({ content });
