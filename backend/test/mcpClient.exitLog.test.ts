import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Bug 1.3 exploration: an unexpected MCP child exit must produce an INFO `mcp_child_exit` line
 * with code= and signal=. MUST FAIL on unfixed code (the line has no INFO tag).
 *
 * **Validates: Requirements 1.3, 2.3**
 */

const state = vi.hoisted(() => ({
  clients: [] as Array<{ onclose?: () => void }>,
  transports: [] as Array<{ pid: number; _process: EventEmitter }>,
}));

vi.mock('@modelcontextprotocol/sdk/client/index.js', () => ({
  Client: class {
    onclose?: () => void;
    constructor() {
      state.clients.push(this);
    }
    connect() {
      return Promise.resolve();
    }
    listTools() {
      return Promise.resolve({ tools: [] });
    }
    callTool() {
      return Promise.resolve({ content: [] });
    }
  },
}));

vi.mock('@modelcontextprotocol/sdk/client/stdio.js', () => ({
  StdioClientTransport: class {
    pid = 4242;
    _process = new EventEmitter();
    constructor() {
      state.transports.push(this);
    }
    close() {
      return Promise.resolve();
    }
  },
  getDefaultEnvironment: () => ({}),
}));

const { GroundskeeperMcpClient } = await import('../src/mcp/client.js');

let lines: string[];

beforeEach(() => {
  state.clients.length = 0;
  state.transports.length = 0;
  lines = [];
  vi.spyOn(process.stderr, 'write').mockImplementation(((chunk: unknown) => {
    lines.push(String(chunk));
    return true;
  }) as never);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GroundskeeperMcpClient exit logging', () => {
  it('writes an INFO mcp_child_exit line with code= and signal= on an unexpected exit', async () => {
    const c = new GroundskeeperMcpClient();
    await c.connect('server.js');
    state.transports[0]!._process.emit('exit', 3, null);
    state.clients[0]!.onclose?.();
    const line = lines.find((l) => l.includes('INFO mcp_child_exit'));
    expect(line).toBeDefined();
    expect(line).toContain('code=3');
    expect(line).toContain('signal=null');
  });

  it('writes no mcp_child_exit line when close() caused the exit', async () => {
    const c = new GroundskeeperMcpClient();
    await c.connect('server.js');
    await c.close();
    state.clients[0]!.onclose?.();
    expect(lines.join('')).not.toContain('mcp_child_exit');
  });
});
