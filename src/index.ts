import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { DesignStore } from './store.js';
import { createServer } from './server.js';
import { log } from './log.js';
import { resolveDataDir } from './dataDir.js';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';

async function main(): Promise<void> {
  const store = new DesignStore(resolveDataDir());
  await store.init();
  const catalogue = loadCatalogue();
  const server = createServer(store, catalogue);
  await server.connect(new StdioServerTransport());
  log('server started on stdio');
}

main().catch((err) => {
  log('fatal error:', err);
  process.exit(1);
});

