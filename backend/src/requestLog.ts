import type { MiddlewareHandler } from 'hono';
import { log } from './log.js';

/**
 * Writes exactly one stderr line per request: `METHOD path status`.
 * The path has no query string. Normally app.onError has already converted a
 * thrown error into a response when next() resolves; if next() still throws
 * (no onError hook), 500 is logged once and the error is rethrown.
 */
export const requestLog: MiddlewareHandler = async (c, next) => {
  const method = c.req.method;
  const path = c.req.path.split('?')[0];
  let status: number;
  try {
    await next();
    status = c.res.status;
  } catch (err) {
    status = 500;
    writeLine(method, path, status);
    throw err;
  }
  writeLine(method, path, status);
};

function writeLine(method: string, path: string, status: number): void {
  try {
    log(`${method} ${path} ${status}`);
  } catch {
    // logging must never affect the request
  }
}
