import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport, getDefaultEnvironment } from '@modelcontextprotocol/sdk/client/stdio.js';
import { log, logInfo } from '../log.js';
import { buildChildEnv } from './childEnv.js';
import type { McpCallResult, McpClientPort, McpToolDef } from './types.js';

export interface McpExitInfo {
  code: number | null;
  signal: string | null;
}

type ExitHandler = (info: McpExitInfo) => void;

/** Minimal view of the child process held privately by StdioClientTransport. */
interface ChildLike {
  once(event: 'exit', cb: (code: number | null, signal: string | null) => void): unknown;
}

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_GRACE_MS = 5_000;

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} timed out after ${ms} ms`)), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

function errMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * Persistent stdio connection to the Hallowed Grounds MCP server.
 * `available` is true only while the child is connected and has not exited.
 */
export class GroundskeeperMcpClient implements McpClientPort {
  available = false;
  /** True when `close()` had to force-kill the child (Requirement 3.5). */
  forcedKill = false;

  private client: Client | undefined;
  private transport: StdioClientTransport | undefined;
  private shuttingDown = false;
  private exitHandlers: ExitHandler[] = [];
  private exitInfo: McpExitInfo | undefined;
  private exitNotified = false;

  /** Launches the server, completes the handshake and fetches the tool list, all within `timeoutMs`. */
  async connect(
    serverPath: string,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    options?: { dataDir?: string; extraEnv?: Record<string, string> },
  ): Promise<void> {
    this.shuttingDown = false;
    this.exitNotified = false;
    this.exitInfo = undefined;
    // Only set env when configured; otherwise leave it to the SDK default.
    const needsEnv =
      (options?.dataDir !== undefined && options.dataDir.trim() !== '') ||
      (options?.extraEnv !== undefined && Object.keys(options.extraEnv).length > 0);
    const env = needsEnv
      ? buildChildEnv(getDefaultEnvironment(), {
          dataDir: options?.dataDir,
          extraEnv: options?.extraEnv,
        })
      : undefined;
    const transport = new StdioClientTransport({
      command: 'node',
      args: [serverPath],
      stderr: 'inherit',
      ...(env !== undefined ? { env } : {}),
    });
    const client = new Client({ name: 'groundskeeper-backend', version: '0.1.0' });
    this.transport = transport;
    this.client = client;

    client.onclose = () => this.handleClose();

    try {
      await withTimeout(
        (async () => {
          await client.connect(transport);
          this.watchChildExit(transport);
          await client.listTools();
        })(),
        timeoutMs,
        'MCP handshake and tool listing',
      );
      this.available = true;
    } catch (e) {
      this.available = false;
      this.shuttingDown = true; // failed startup is not an "unexpected exit"
      this.killChild();
      try {
        await transport.close();
      } catch {
        // ignore
      }
      this.client = undefined;
      this.transport = undefined;
      throw new Error(`MCP connection failed: ${errMessage(e)}`);
    }
  }

  async listTools(): Promise<McpToolDef[]> {
    const client = this.requireClient();
    const res = await client.listTools();
    return res.tools as unknown as McpToolDef[];
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<McpCallResult> {
    const client = this.requireClient();
    const res = await client.callTool({ name, arguments: args });
    return res as unknown as McpCallResult;
  }

  /** Stops the child: closes the transport, then force-kills after `graceMs`. */
  async close(graceMs = DEFAULT_GRACE_MS): Promise<void> {
    this.shuttingDown = true;
    this.available = false;
    const transport = this.transport;
    if (!transport) return;

    let timer: NodeJS.Timeout | undefined;
    const grace = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => resolve('timeout'), graceMs);
    });
    const closing = transport.close().then(
      () => 'closed' as const,
      () => 'closed' as const,
    );
    const outcome = await Promise.race([closing, grace]);
    clearTimeout(timer);

    if (outcome === 'timeout') {
      this.forcedKill = true;
      log(`MCP server did not stop within ${graceMs} ms; force-killing it`);
      this.killChild();
    }
    this.client = undefined;
    this.transport = undefined;
  }

  /** Registers a handler for an unexpected child exit (not triggered by `close()`). */
  onExit(handler: ExitHandler): void {
    this.exitHandlers.push(handler);
  }

  private requireClient(): Client {
    if (!this.available || !this.client) {
      throw new Error('MCP_Server is unavailable');
    }
    return this.client;
  }

  private killChild(): void {
    const pid = this.transport?.pid;
    if (pid === null || pid === undefined) return;
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // already gone
    }
  }

  /** The SDK does not expose exit code/signal, so listen on its (private) child process. */
  private watchChildExit(transport: StdioClientTransport): void {
    const child = (transport as unknown as { _process?: ChildLike })._process;
    child?.once('exit', (code, signal) => {
      this.exitInfo = { code, signal };
    });
  }

  private handleClose(): void {
    this.available = false;
    if (this.shuttingDown || this.exitNotified) return;
    this.exitNotified = true;
    const info = this.exitInfo ?? { code: null, signal: null };
    logInfo('mcp_child_exit', { code: info.code, signal: info.signal });
    for (const h of this.exitHandlers) {
      try {
        h(info);
      } catch (e) {
        log(`MCP onExit handler failed: ${errMessage(e)}`);
      }
    }
  }
}
