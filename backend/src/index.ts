import { serve } from '@hono/node-server';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from './app.js';
import { AnthropicClaudeClient } from './claude/client.js';
import { DEFAULT_TOOL_ALLOWLIST, loadConfig } from './config.js';
import { log } from './log.js';
import { GroundskeeperMcpClient } from './mcp/client.js';
import { mcpToolsToClaudeTools } from './mcp/toolConversion.js';

const SHUTDOWN_DEADLINE_MS = 5_000;

async function main(): Promise<void> {
  const envFile = resolve(dirname(fileURLToPath(import.meta.url)), '..', '.env');
  const result = loadConfig(process.env, envFile);
  if (!result.ok) {
    log(`Configuration error: ${result.error}`);
    process.exit(1);
  }
  const config = result.config;

  const mcp = new GroundskeeperMcpClient();
  try {
    await mcp.connect(config.mcpServerPath, undefined, { dataDir: config.dataDir });
  } catch (e) {
    log(`MCP startup failed: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }
  mcp.onExit(() => {
    // GroundskeeperMcpClient already logs the exit and marks itself unavailable.
    mcp.available = false;
  });

  let mcpTools;
  try {
    mcpTools = await mcp.listTools();
  } catch (e) {
    log(`MCP tool listing failed: ${e instanceof Error ? e.message : String(e)}`);
    await mcp.close();
    process.exit(1);
  }
  log(`MCP server exposes ${mcpTools.length} tools: ${mcpTools.map((t) => t.name).join(', ')}`);

  const isDefaultAllowlist =
    config.toolAllowlist.length === DEFAULT_TOOL_ALLOWLIST.length &&
    DEFAULT_TOOL_ALLOWLIST.every((n) => config.toolAllowlist.includes(n));
  const source = isDefaultAllowlist ? 'default' : 'OVERRIDDEN by CLAUDE_TOOL_ALLOWLIST';
  log(`Effective tool allowlist (${source}): ${config.toolAllowlist.join(', ')}`);

  const exposed = new Set(mcpTools.map((t) => t.name));
  const hidden = mcpTools.map((t) => t.name).filter((n) => !config.toolAllowlist.includes(n));
  if (hidden.length > 0) log(`Tools exposed by the MCP server but not allowlisted: ${hidden.join(', ')}`);
  for (const name of config.toolAllowlist) {
    if (!exposed.has(name)) log(`Warning: allowlisted tool "${name}" is not exposed by the MCP server`);
  }

  const { tools, errors } = mcpToolsToClaudeTools(mcpTools, config.toolAllowlist);
  for (const err of errors) log(err);

  const claude = new AnthropicClaudeClient({ apiKey: config.anthropicApiKey, model: config.claudeModel });
  const app = buildApp({ mcp, claude, tools, production: config.production });

  const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
    log(`Groundskeeper backend listening on port ${info.port}`);
  });
  server.on('error', async (e: Error) => {
    log(`Server error: ${e.message}`);
    await mcp.close().catch(() => undefined);
    process.exit(1);
  });

  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    log(`Received ${signal}; shutting down`);

    const deadline = setTimeout(() => {
      log(`Shutdown did not finish within ${SHUTDOWN_DEADLINE_MS} ms; forcing exit`);
      process.exit(1);
    }, SHUTDOWN_DEADLINE_MS);
    deadline.unref();

    // Stop accepting new connections; do not wait on keep-alive connections.
    server.close();
    (server as unknown as { closeAllConnections?: () => void }).closeAllConnections?.();

    mcp
      .close()
      .catch((e: unknown) => log(`Error closing MCP server: ${e instanceof Error ? e.message : String(e)}`))
      .finally(() => {
        if (mcp.forcedKill) {
          log('MCP server had to be force-killed during shutdown');
          process.exit(1);
        }
        process.exit(0);
      });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((e: unknown) => {
  log(`Fatal startup error: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
