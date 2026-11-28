import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Requirements 19.1, 19.2, 19.6: plant and sun modules make no network calls and spawn no processes.

const NETWORK_MODULES = new Set([
  'http', 'https', 'http2', 'net', 'tls', 'dgram', 'dns', 'child_process',
  'undici', 'axios', 'node-fetch', 'got', 'ws', 'cross-fetch', 'superagent', 'request',
]);

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
}

/** Returns a list of violations found in one module's source. */
export function scanSource(source: string): string[] {
  const src = stripComments(source);
  const found: string[] = [];
  const specifiers = [
    ...src.matchAll(/\bfrom\s*['"]([^'"]+)['"]/g),
    ...src.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g),
    ...src.matchAll(/\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g),
    ...src.matchAll(/^\s*import\s*['"]([^'"]+)['"]/gm),
  ].map((m) => m[1]!);
  for (const spec of specifiers) {
    const bare = spec.replace(/^node:/, '');
    if (NETWORK_MODULES.has(bare) || NETWORK_MODULES.has(bare.split('/')[0]!)) {
      found.push(`imports ${spec}`);
    }
  }
  if (/\bfetch\s*\(/.test(src) || /\b(globalThis|window|self)\.fetch\b/.test(src)) found.push('uses fetch');
  if (/\bXMLHttpRequest\b|\bWebSocket\b/.test(src)) found.push('uses a network API');
  return found;
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return sourceFiles(full);
    return /\.ts$/.test(e.name) && !/\.test\.ts$/.test(e.name) ? [full] : [];
  });
}

const here = path.dirname(fileURLToPath(import.meta.url));
const roots = [here, path.resolve(here, '..', 'sun')];

describe('plants and sun import boundary', () => {
  it('finds source modules to scan', () => {
    expect(roots.flatMap(sourceFiles).length).toBeGreaterThan(0);
  });

  it('no module in src/plants or src/sun imports a network module, uses fetch or imports child_process', () => {
    const violations = roots.flatMap(sourceFiles).flatMap((file) =>
      scanSource(readFileSync(file, 'utf8')).map((v) => `${path.relative(here, file)}: ${v}`),
    );
    expect(violations).toEqual([]);
  });

  it('scanner flags network modules, fetch and child_process', () => {
    expect(scanSource(`import https from 'node:https';`)).toHaveLength(1);
    expect(scanSource(`import { exec } from "child_process";`)).toHaveLength(1);
    expect(scanSource(`const r = await fetch('x');`)).toContain('uses fetch');
    expect(scanSource(`const m = await import('axios');`)).toHaveLength(1);
  });

  it('scanner allows suncalc and ignores comments', () => {
    expect(scanSource(`import SunCalc from 'suncalc';`)).toEqual([]);
    expect(scanSource(`// we never call fetch(url)\nimport fs from 'node:fs';`)).toEqual([]);
  });
});
