import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { DesignStore } from './store.js';
import { createServer } from './server.js';
import { log } from './log.js';
import { resolveDataDir } from './dataDir.js';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { runDemoSeed, SEED_ENTRIES } from './demoSeed.js';

const DEFAULT_DRAFT_MAX_AGE_HOURS = 24;

function draftMaxAgeHours(raw: string | undefined): number {
  const n = raw === undefined || raw.trim() === '' ? NaN : Number(raw);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_DRAFT_MAX_AGE_HOURS;
}

async function main(): Promise<void> {
  const store = new DesignStore(resolveDataDir());
  await store.init();
  if (process.env.DEMO_SEED === 'true') {
    await runDemoSeed(store, {
      entries: SEED_ENTRIES,
      draftMaxAgeHours: draftMaxAgeHours(process.env.DEMO_DRAFT_MAX_AGE_HOURS),
    });
  }
  const catalogue = loadCatalogue();
  const server = createServer(store, catalogue);
  await server.connect(new StdioServerTransport());
  log('server started on stdio');
}

main().catch((err) => {
  log('fatal error:', err);
  process.exit(1);
});
