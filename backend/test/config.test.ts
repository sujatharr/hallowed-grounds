import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_CLAUDE_MODEL,
  DEFAULT_MCP_SERVER_PATH,
  DEFAULT_PORT,
  DEFAULT_TOOL_ALLOWLIST,
  loadConfig,
  loadEnvFile,
} from '../src/config.js';

const backendDir = resolve(import.meta.dirname, '..');
const repoRoot = resolve(backendDir, '..');

let dir: string;
let envFile: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'cfg-unit-'));
  envFile = join(dir, '.env');
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('config defaults (Req 2.2, 2.5)', () => {
  it('applies defaults when only the API key is provided and no .env exists', () => {
    const r = loadConfig({ ANTHROPIC_API_KEY: 'k' }, join(dir, 'missing.env'));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.config.anthropicApiKey).toBe('k');
    expect(r.config.claudeModel).toBe(DEFAULT_CLAUDE_MODEL);
    expect(r.config.port).toBe(DEFAULT_PORT);
    expect(r.config.port).toBe(3000);
    expect(r.config.toolAllowlist).toEqual([...DEFAULT_TOOL_ALLOWLIST]);
    expect(r.config.toolAllowlist).toEqual([
      'get_design',
      'add_bed',
      'add_structure',
      'remove_item',
      'suggest_plants',
      'place_plant',
      'check_design',
      'set_pets',
      'arrange_bed',
      'add_tree',
      'set_bed_edging',
      'add_area',
      'add_window',
      'set_louvres',
      'set_keep',
      'set_brief',
      'get_sun_map',
      'list_styles',
      'create_draft',
      'apply_layout',
      'find_spot',
    ]);
    expect(r.config.mcpServerPath).toBe(resolve(backendDir, DEFAULT_MCP_SERVER_PATH));
  });

  it('fails when the API key is missing or blank', () => {
    expect(loadConfig({}, envFile).ok).toBe(false);
    expect(loadConfig({ ANTHROPIC_API_KEY: '   ' }, envFile).ok).toBe(false);
  });
});

describe('.env file handling (Req 2.2, 2.6)', () => {
  it('reads values from a present .env file', () => {
    writeFileSync(
      envFile,
      'ANTHROPIC_API_KEY=filekey\nCLAUDE_MODEL="m-1"\nPORT=4001\nCLAUDE_TOOL_ALLOWLIST=a, b\n',
    );
    const r = loadConfig({}, envFile);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.config).toMatchObject({
      anthropicApiKey: 'filekey',
      claudeModel: 'm-1',
      port: 4001,
      toolAllowlist: ['a', 'b'],
    });
  });

  it('returns {} for an absent .env file', () => {
    expect(loadEnvFile(join(dir, 'nope.env'))).toEqual({});
  });

  it('ignores malformed lines, comments and blanks', () => {
    writeFileSync(
      envFile,
      ['# comment', '', 'garbage line', '=novalue', '1BAD=x', 'GOOD=1', 'export OTHER = two'].join('\n'),
    );
    expect(loadEnvFile(envFile)).toEqual({ GOOD: '1', OTHER: 'two' });
  });
});

describe('.env.example and .gitignore (Req 2.11, 2.13)', () => {
  it('.env.example lists all five variables', () => {
    const text = readFileSync(join(backendDir, '.env.example'), 'utf8');
    for (const k of [
      'ANTHROPIC_API_KEY',
      'CLAUDE_MODEL',
      'MCP_SERVER_PATH',
      'PORT',
      'CLAUDE_TOOL_ALLOWLIST',
    ]) {
      expect(text).toMatch(new RegExp(`^(#\\s*)?${k}=`, 'm'));
    }
  });

  it('CLAUDE_TOOL_ALLOWLIST is commented out with an explanatory comment above it', () => {
    const lines = readFileSync(join(backendDir, '.env.example'), 'utf8').split(/\r?\n/);
    const i = lines.findIndex((l) => /^#\s*CLAUDE_TOOL_ALLOWLIST=/.test(l));
    expect(i).toBeGreaterThan(0);
    expect(lines.some((l) => /^CLAUDE_TOOL_ALLOWLIST=/.test(l))).toBe(false);
    expect(lines[i - 1]).toBe(
      "# Optional. Leave commented out to use the code default; setting it restricts the Groundskeeper's tools.",
    );
  });


  it('git check-ignore agrees', () => {
    const check = (p: string): number => {
      try {
        execFileSync('git', ['check-ignore', '-q', p], { cwd: repoRoot, stdio: 'ignore' });
        return 0;
      } catch (e) {
        return (e as { status?: number }).status ?? -1;
      }
    };
    const envStatus = check('backend/.env');
    if (envStatus === -1 || envStatus > 1) return; // git unavailable
    expect(envStatus).toBe(0);
    expect(check('backend/.env.example')).toBe(1);
  });
});
