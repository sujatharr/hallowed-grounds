import { existsSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Context, Hono } from 'hono';
import { log } from './log.js';
import { toErrorBody } from './server.js';

/** `<repositoryRoot>/frontend/dist`, from this module's location (backend/src or backend/dist -> two levels up). */
export const DEFAULT_DIST_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'frontend', 'dist');

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

export function contentTypeFor(file: string): string {
  return CONTENT_TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream';
}

export function isApiPath(path: string): boolean {
  return path === '/api' || path.startsWith('/api/');
}

function isRegularFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

/**
 * Maps a raw request pathname to a regular file inside distDir, or null when the
 * path is malformed, escapes distDir, or does not name a regular file.
 */
export function resolveStaticFile(distDir: string, rawPathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawPathname);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const target = resolve(join(distDir, decoded));
  const rel = relative(distDir, target);
  if (rel === '' || rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel)) return null;
  return isRegularFile(target) ? target : null;
}

/** True when distDir and its index.html exist. */
export function webBuildExists(distDir: string): boolean {
  return existsSync(distDir) && isRegularFile(join(distDir, 'index.html'));
}

/** Production-only: JSON 404 for unmatched /api paths, plus static serving when the build exists. */
export function installStaticServing(app: Hono, opts: { distDir: string }): void {
  const { distDir } = opts;
  const apiNotFound = (c: Context) => c.json(toErrorBody('Not found'), 404);

  if (!webBuildExists(distDir)) {
    log(`Warning: web build not found at ${distDir}; static serving is disabled`);
    app.notFound((c) => (isApiPath(new URL(c.req.url).pathname) ? apiNotFound(c) : c.text('404 Not Found', 404)));
    return;
  }

  const indexPath = join(distDir, 'index.html');
  const send = async (file: string): Promise<Response> => {
    const body = await readFile(file);
    return new Response(body, { status: 200, headers: { 'Content-Type': contentTypeFor(file) } });
  };

  app.notFound((c) => (isApiPath(new URL(c.req.url).pathname) ? apiNotFound(c) : c.text('404 Not Found', 404)));

  app.get('*', async (c) => {
    const pathname = new URL(c.req.url).pathname;
    if (isApiPath(pathname)) return apiNotFound(c);
    const file = resolveStaticFile(distDir, pathname) ?? indexPath;
    return send(file);
  });
}
