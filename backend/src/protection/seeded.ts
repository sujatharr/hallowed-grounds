import type { MiddlewareHandler } from 'hono';
import { toErrorBody } from '../server.js';

/** Ids of the demo designs that visitors and the designer may not change. */
export class SeededRegistry {
  private readonly ids: ReadonlySet<string>;

  constructor(ids: Iterable<string>) {
    this.ids = new Set(ids);
  }

  has(id: string): boolean {
    return this.ids.has(id);
  }

  get size(): number {
    return this.ids.size;
  }
}

/** Used when seeding is off: nothing is protected. */
export const EMPTY_REGISTRY = new SeededRegistry([]);

export const SEEDED_MESSAGE = 'This is a demo design; make a draft to change it';

/** Error code the agent loop gives the model when a tool call would change a seeded design. */
export const SEEDED_ERROR_CODE = 'seeded_design';

/** Tools that never change an existing design. Any tool not listed here is treated as changing. */
export const READ_ONLY_TOOLS: ReadonlySet<string> = new Set([
  'get_design',
  'check_design',
  'get_sun_map',
  'list_styles',
  'suggest_plants',
  'find_spot',
  'list_designs',
  'create_draft',
]);

/** Fails closed: unknown tools count as changing. */
export function isChangingTool(name: string): boolean {
  return !READ_ONLY_TOOLS.has(name);
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const DESIGN_PATH = /^\/api\/designs\/([^/]+)/;

/** 403 for any non-GET/HEAD/OPTIONS request on a seeded design id. */
export function seededGuard(registry: SeededRegistry): MiddlewareHandler {
  return async (c, next) => {
    if (registry.size > 0 && !SAFE_METHODS.has(c.req.method.toUpperCase())) {
      const match = DESIGN_PATH.exec(c.req.path);
      if (match) {
        let id = match[1]!;
        try {
          id = decodeURIComponent(id);
        } catch {
          // keep the raw segment
        }
        if (registry.has(id)) {
          return c.json(toErrorBody(SEEDED_MESSAGE), 403);
        }
      }
    }
    await next();
  };
}
