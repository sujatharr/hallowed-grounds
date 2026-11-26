import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { FakeClaudeClient, FakeMcpClient, okResult } from './helpers/fakes.js';

// Feature: groundskeeper-backend, Property 27: Static serving never leaves frontend/dist and never shadows the API
// **Validates: Requirements 3.8, 3.9, 3.10**

const SECRET = 'TOP-SECRET-OUTSIDE-DIST';
const INDEX = '<html>INDEX-PAGE</html>';
const APP_JS = 'console.log("app");';

let root: string;
let dist: string;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'hg-static-prop-'));
  dist = join(root, 'dist');
  mkdirSync(join(dist, 'assets'), { recursive: true });
  writeFileSync(join(dist, 'index.html'), INDEX);
  writeFileSync(join(dist, 'assets', 'app.js'), APP_JS);
  writeFileSync(join(root, 'secret.txt'), SECRET);
  mkdirSync(join(root, 'dist-evil'));
  writeFileSync(join(root, 'dist-evil', 'secret.txt'), SECRET);
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

const part = fc.oneof(
  fc.constantFrom('..', '.', '%2e%2e', '%2E%2E', '..%2f', '%2e%2e%2f', '..%5c', '%5c', '%2f', '%00', '%zz', 'secret.txt', 'dist-evil', 'assets', 'app.js', 'index.html'),
  fc.stringMatching(/^[a-z0-9._%-]{1,8}$/),
);
const tail = fc.array(part, { minLength: 0, maxLength: 6 }).map((p) => p.join('/'));
const nonApiPath = tail.map((t) => `/${t}`).filter((p) => !/^\/api(\/|$)/.test(p));
// Dot segments are normalised by URL parsing, so keep only paths that stay under /api/ after normalisation.
const apiPath = tail
  .map((t) => `/api/zz/${t}`)
  .filter((p) => /^\/api\/./.test(new URL(p, 'http://localhost').pathname));

function makeApp(production: boolean) {
  return buildApp({
    mcp: new FakeMcpClient(() => okResult('[]')),
    claude: new FakeClaudeClient(),
    tools: [],
    production,
    distDir: dist,
  });
}

describe('Property 27: static serving', () => {
  let prodApp: ReturnType<typeof makeApp>;
  let devApp: ReturnType<typeof makeApp>;
  beforeAll(() => {
    prodApp = makeApp(true);
    devApp = makeApp(false);
  });

  it('never returns content outside dist, and non-API paths yield a dist file or index.html', async () => {
    await fc.assert(
      fc.asyncProperty(nonApiPath, async (p) => {
        const res = await prodApp.request(p);
        const body = await res.text();
        expect(body).not.toContain(SECRET);
        expect(res.status).toBe(200);
        expect([INDEX, APP_JS]).toContain(body);
        if (p === '/assets/app.js') expect(body).toBe(APP_JS);
      }),
      { numRuns: 200 },
    );
  }, 60_000);

  it('returns JSON 404 for unmatched /api paths, never HTML', async () => {
    await fc.assert(
      fc.asyncProperty(apiPath, async (p) => {
        const res = await prodApp.request(p);
        expect(res.status).toBe(404);
        expect(res.headers.get('content-type')).toContain('application/json');
        const body = await res.text();
        expect(body).not.toContain('INDEX-PAGE');
        expect(body).not.toContain(SECRET);
      }),
      { numRuns: 100 },
    );
  }, 60_000);

  it('serves no dist file outside production', async () => {
    await fc.assert(
      fc.asyncProperty(nonApiPath, async (p) => {
        const res = await devApp.request(p);
        const body = await res.text();
        expect(body).not.toContain(SECRET);
        expect(body).not.toContain('INDEX-PAGE');
        expect(body).not.toBe(APP_JS);
      }),
      { numRuns: 100 },
    );
  }, 60_000);
});
