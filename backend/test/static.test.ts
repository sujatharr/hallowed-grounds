import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, afterAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { FakeClaudeClient, FakeMcpClient, okResult } from './helpers/fakes.js';

const SECRET = 'TOP-SECRET-OUTSIDE-DIST';
const INDEX = '<html>INDEX-PAGE</html>';

let root: string;
let dist: string;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'hg-static-'));
  dist = join(root, 'dist');
  mkdirSync(join(dist, 'assets'), { recursive: true });
  writeFileSync(join(dist, 'index.html'), INDEX);
  writeFileSync(join(dist, 'assets', 'app.js'), 'console.log("app");');
  writeFileSync(join(dist, 'assets', 'style.css'), 'body{}');
  writeFileSync(join(root, 'secret.txt'), SECRET);
  mkdirSync(join(root, 'dist-evil'));
  writeFileSync(join(root, 'dist-evil', 'secret.txt'), SECRET);
});

afterAll(() => rmSync(root, { recursive: true, force: true }));
afterEach(() => vi.restoreAllMocks());

function app(opts: { production?: boolean; distDir?: string } = {}) {
  return buildApp({
    mcp: new FakeMcpClient(() => okResult('[]')),
    claude: new FakeClaudeClient(),
    tools: [],
    production: opts.production ?? true,
    distDir: opts.distDir ?? dist,
  });
}

function captureStderr(): string[] {
  const lines: string[] = [];
  vi.spyOn(process.stderr, 'write').mockImplementation(((chunk: unknown) => {
    lines.push(String(chunk));
    return true;
  }) as typeof process.stderr.write);
  return lines;
}

describe('static serving (production)', () => {
  it('serves an existing asset with its content type', async () => {
    const res = await app().request('/assets/app.js');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/javascript');
    expect(await res.text()).toBe('console.log("app");');
    const css = await app().request('/assets/style.css');
    expect(css.headers.get('content-type')).toContain('text/css');
  });

  it('serves index.html at / with html content type', async () => {
    const res = await app().request('/');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(await res.text()).toBe(INDEX);
  });

  it('returns index.html for unknown paths', async () => {
    const res = await app().request('/some/client/route');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(INDEX);
  });

  it('returns JSON 404 for unknown /api paths and /api itself', async () => {
    for (const p of ['/api/nope', '/api/nope/deeper', '/api']) {
      const res = await app().request(p);
      expect(res.status).toBe(404);
      expect(res.headers.get('content-type')).toContain('application/json');
      expect(await res.text()).not.toContain('INDEX-PAGE');
    }
  });

  it('still serves real API routes', async () => {
    const res = await app().request('/api/designs');
    expect(res.status).toBe(200);
  });

  it.each([
    '/../secret.txt',
    '/%2e%2e/secret.txt',
    '/%2e%2e%2fsecret.txt',
    '/assets/..%2f..%2fsecret.txt',
    '/assets/%2e%2e/%2e%2e/secret.txt',
    '/..%2fdist-evil/secret.txt',
    '/%2e%2e/dist-evil/secret.txt',
    '/%5c..%5csecret.txt',
    '/secret.txt%00',
    '/%00',
  ])('never serves files outside dist for %s', async (p) => {
    const res = await app().request(p);
    expect(await res.text()).not.toContain(SECRET);
  });

  it('serves nothing from dist when not in production', async () => {
    const a = app({ production: false });
    for (const p of ['/', '/assets/app.js', '/index.html']) {
      const res = await a.request(p);
      expect(res.status).toBe(404);
      expect(await res.text()).not.toContain('INDEX-PAGE');
    }
  });

  it('logs one warning when dist is missing and the API still works', async () => {
    const lines = captureStderr();
    const missing = join(root, 'does-not-exist');
    const a = app({ distDir: missing });
    const warnings = lines.filter((l) => /warning/i.test(l));
    expect(warnings).toHaveLength(1);
    expect(lines).toHaveLength(1);

    const res = await a.request('/api/designs');
    expect(res.status).toBe(200);
    const page = await a.request('/');
    expect(page.status).toBe(404);
    const api404 = await a.request('/api/nope');
    expect(api404.status).toBe(404);
    expect(api404.headers.get('content-type')).toContain('application/json');
    expect(lines.filter((l) => /warning/i.test(l))).toHaveLength(1);
  });

  it('writes exactly one request-log line per static response', async () => {
    const a = app();
    const lines = captureStderr();
    await a.request('/assets/app.js?v=1');
    expect(lines).toEqual(['[groundskeeper-backend] GET /assets/app.js 200\n']);
    lines.length = 0;
    await a.request('/spa/route');
    expect(lines).toEqual(['[groundskeeper-backend] GET /spa/route 200\n']);
    lines.length = 0;
    await a.request('/api/nope');
    expect(lines).toEqual(['[groundskeeper-backend] GET /api/nope 404\n']);
  });
});
