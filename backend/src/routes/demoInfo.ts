import type { Context } from 'hono';
import type { ProtectionConfig } from '../protection/config.js';

/** GET /api/demo-info: public demo facts only. Never includes the access code or any key. */
export function handleGetDemoInfo(c: Context, config: ProtectionConfig): Response {
  return c.json(
    { demoSeed: config.demoSeed, draftMaxAgeHours: config.draftMaxAgeHours },
    200,
  );
}
