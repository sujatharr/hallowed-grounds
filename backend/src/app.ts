import { Hono } from 'hono';
import type { ClaudeClientPort, ClaudeToolDef } from './claude/types.js';
import { log } from './log.js';
import type { McpClientPort } from './mcp/types.js';
import { requestLog } from './requestLog.js';
import { handleChat } from './routes/chat.js';
import {
  handleArrangeBed,
  handleCheckDesign,
  handleClearPlants,
  handleCreateDesign,
  handleGetDesign,
  handleGetSunMap,
  handleListDesigns,
  handleRemoveItem,
  handleSetKeep,
  handleSetLouvres,
  handleSetPets,
} from './routes/designs.js';
import { toErrorBody } from './server.js';
import { DEFAULT_DIST_DIR, installStaticServing } from './static.js';

export interface AppDeps {
  mcp: McpClientPort;
  claude: ClaudeClientPort;
  tools: ClaudeToolDef[];
  /** Overrides the 5 s design lookup timeout in the chat route (tests). */
  lookupTimeoutMs?: number;
  /** True in Production_Mode (NODE_ENV=production): serve the Web_Build. */
  production?: boolean;
  /** Overrides the Web_Build folder (tests). Defaults to `<repositoryRoot>/frontend/dist`. */
  distDir?: string;
}

export const INTERNAL_ERROR_MESSAGE = 'The request failed unexpectedly';

/** Builds the Hono app. Ports are injected so tests can use fakes. */
export function buildApp(deps: AppDeps): Hono {
  const app = new Hono();

  // Registered first so it wraps every route. Hono routes thrown errors through
  // onError inside the compose step, so next() resolves with the error response
  // and the logger records the final status exactly once.
  app.use('*', requestLog);

  app.post('/api/chat', (c) => handleChat(c, deps));
  app.get('/api/designs', (c) => handleListDesigns(c, deps));
  app.post('/api/designs', (c) => handleCreateDesign(c, deps));
  app.get('/api/designs/:id', (c) => handleGetDesign(c, deps));
  app.get('/api/designs/:id/check', (c) => handleCheckDesign(c, deps));
  app.get('/api/designs/:id/sun-map', (c) => handleGetSunMap(c, deps));
  app.put('/api/designs/:id/pets', (c) => handleSetPets(c, deps));
  app.put('/api/designs/:id/structures/:sid/louvres', (c) => handleSetLouvres(c, deps));
  app.delete('/api/designs/:id/items/:itemId', (c) => handleRemoveItem(c, deps));
  app.put('/api/designs/:id/items/:itemId/keep', (c) => handleSetKeep(c, deps));
  app.post('/api/designs/:id/clear-plants', (c) => handleClearPlants(c, deps));
  app.post('/api/designs/:id/beds/:bedId/arrange', (c) => handleArrangeBed(c, deps));

  if (deps.production === true) {
    installStaticServing(app, { distDir: deps.distDir ?? DEFAULT_DIST_DIR });
  }

  app.onError((err, c) => {
    // Only the error name is logged, never its message or stack, so secrets cannot leak.
    log(`unhandled error: ${err instanceof Error ? err.name : 'non-Error thrown'}`);
    return c.json(toErrorBody(INTERNAL_ERROR_MESSAGE), 502);
  });

  return app;
}
