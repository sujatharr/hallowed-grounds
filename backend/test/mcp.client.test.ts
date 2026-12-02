import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { DEFAULT_TOOL_ALLOWLIST } from '../src/config.js';
import { mcpToolsToClaudeTools } from '../src/mcp/toolConversion.js';

// The SDK classes are replaced so no process is spawned. Behavior is scripted via `state`.
const state = vi.hoisted(() => ({
  connect: undefined as undefined | (() => Promise<void>),
  listTools: undefined as undefined | (() => Promise<{ tools: unknown[] }>),
  closeTransport: undefined as undefined | (() => Promise<void>),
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
      return state.connect!();
    }
    listTools() {
      return state.listTools!();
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
      return state.closeTransport!();
    }
  },
}));

const { GroundskeeperMcpClient } = await import('../src/mcp/client.js');

const SERVER_TOOLS = ['create_design', 'get_design', 'list_designs', 'add_bed', 'remove_item'].map(
  (name) => ({ name, description: `${name} desc`, inputSchema: { type: 'object' } }),
);

describe('mcpToolsToClaudeTools (default allowlist)', () => {
  it('yields only get_design, add_bed, remove_item from the five server tools', () => {
    const { tools, errors } = mcpToolsToClaudeTools(SERVER_TOOLS, DEFAULT_TOOL_ALLOWLIST);
    expect(tools.map((t) => t.name).sort()).toEqual(['add_bed', 'get_design', 'remove_item']);
    expect(errors).toEqual([]);
  });

  it('excludes a tool without inputSchema and reports it by name', () => {
    const { tools, errors } = mcpToolsToClaudeTools(
      [{ name: 'get_design' } as never, SERVER_TOOLS[3]!],
      DEFAULT_TOOL_ALLOWLIST,
    );
    expect(tools.map((t) => t.name)).toEqual(['add_bed']);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('get_design');
  });
});

describe('GroundskeeperMcpClient with a fake transport', () => {
  let killSpy: MockInstance;

  beforeEach(() => {
    state.clients.length = 0;
    state.transports.length = 0;
    state.connect = async () => {};
    state.listTools = async () => ({ tools: SERVER_TOOLS });
    state.closeTransport = async () => {};
    killSpy = vi.spyOn(process, 'kill').mockImplementation(() => true);
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('becomes available after a successful handshake and tool list', async () => {
    const c = new GroundskeeperMcpClient();
    await c.connect('server.js');
    expect(c.available).toBe(true);
    expect((await c.listTools()).map((t) => t.name)).toContain('get_design');
  });

  it('fails the handshake after 10 s and kills the child', async () => {
    vi.useFakeTimers();
    state.connect = () => new Promise<void>(() => {});
    const c = new GroundskeeperMcpClient();
    const result = c.connect('server.js').then(
      () => 'ok',
      (e: Error) => e.message,
    );
    await vi.advanceTimersByTimeAsync(9_999);
    expect(killSpy).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(await result).toMatch(/timed out after 10000 ms/);
    expect(c.available).toBe(false);
    expect(killSpy).toHaveBeenCalledWith(4242, 'SIGKILL');
  });

  it('fails startup when the tool list request fails, and does not report an unexpected exit', async () => {
    state.listTools = async () => {
      throw new Error('boom');
    };
    const c = new GroundskeeperMcpClient();
    const onExit = vi.fn();
    c.onExit(onExit);
    await expect(c.connect('server.js')).rejects.toThrow(/MCP connection failed: boom/);
    expect(c.available).toBe(false);
    expect(killSpy).toHaveBeenCalledWith(4242, 'SIGKILL');
    state.clients[0]!.onclose?.();
    expect(onExit).not.toHaveBeenCalled();
    await expect(c.listTools()).rejects.toThrow(/unavailable/);
  });

  it('flips available to false and notifies onExit when the child exits unexpectedly', async () => {
    const c = new GroundskeeperMcpClient();
    const onExit = vi.fn();
    c.onExit(onExit);
    await c.connect('server.js');
    expect(c.available).toBe(true);

    state.transports[0]!._process.emit('exit', 3, null);
    state.clients[0]!.onclose?.();

    expect(c.available).toBe(false);
    expect(onExit).toHaveBeenCalledTimes(1);
    expect(onExit).toHaveBeenCalledWith({ code: 3, signal: null });
    await expect(c.callTool('get_design', {})).rejects.toThrow(/unavailable/);
  });

  it('does not report an exit caused by close()', async () => {
    const c = new GroundskeeperMcpClient();
    const onExit = vi.fn();
    c.onExit(onExit);
    await c.connect('server.js');
    await c.close();
    state.clients[0]!.onclose?.();
    expect(onExit).not.toHaveBeenCalled();
    expect(c.forcedKill).toBe(false);
    expect(killSpy).not.toHaveBeenCalled();
  });

  it('force-kills the child when it has not stopped 5 s after close()', async () => {
    const c = new GroundskeeperMcpClient();
    await c.connect('server.js');
    vi.useFakeTimers();
    state.closeTransport = () => new Promise<void>(() => {});

    const closing = c.close();
    await vi.advanceTimersByTimeAsync(4_999);
    expect(killSpy).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await closing;

    expect(c.forcedKill).toBe(true);
    expect(c.available).toBe(false);
    expect(killSpy).toHaveBeenCalledWith(4242, 'SIGKILL');
  });
});
