import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { DesignStore } from './store.js';
import { createServer } from './server.js';
import { log } from './log.js';
import { resolveDataDir } from './dataDir.js';

async function main(): Promise<void> {
  const store = new DesignStore(resolveDataDir());
  await store.init();
  const server = createServer(store);
  await server.connect(new StdioServerTransport());
  log('server started on stdio');
}

main().catch((err) => {
  log('fatal error:', err);
  process.exit(1);
});

