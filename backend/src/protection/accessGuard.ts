import { createHash, timingSafeEqual } from 'node:crypto';
import type { MiddlewareHandler } from 'hono';
import { toErrorBody } from '../server.js';
import type { ProtectionConfig } from './config.js';

export const ACCESS_HEADER = 'X-Access-Code';
export const ACCESS_DENIED_MESSAGE = 'Enter the access code to chat or edit.';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** True for any non-GET/HEAD/OPTIONS request under `/api/`. Fails closed for routes added later. */
export function isProtectedRequest(method: string, path: string): boolean {
  if (!path.startsWith('/api/')) return false;
  return !SAFE_METHODS.has(method.toUpperCase());
}

function digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

/** Constant-time comparison: both values are hashed so the digests always have equal length. */
export function codesEqual(supplied: string | undefined, expected: string): boolean {
  return timingSafeEqual(digest(supplied ?? ''), digest(expected));
}

export function accessGuard(cfg: ProtectionConfig): MiddlewareHandler {
  return async (c, next) => {
    const expected = cfg.accessCode;
    if (expected === undefined || expected === '') {
      await next();
      return;
    }
    if (!isProtectedRequest(c.req.method, c.req.path)) {
      await next();
      return;
    }
    if (!codesEqual(c.req.header(ACCESS_HEADER), expected)) {
      return c.json(toErrorBody(ACCESS_DENIED_MESSAGE), 401);
    }
    await next();
  };
}
