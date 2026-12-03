import { readFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveRoundLimit } from './agent/loop.js';
import { resolveClaudeTimeoutMs } from './claude/client.js';

export interface Config {
  anthropicApiKey: string;
  claudeModel: string;
  /** Absolute path to the MCP server entry point. */
  mcpServerPath: string;
  port: number;
  toolAllowlist: string[];
  /** Optional DATA_DIR; undefined when unset or blank. Passed to the MCP child only when defined. */
  dataDir?: string;
  /** True when NODE_ENV === 'production'. */
  production: boolean;
}

export type ConfigResult = { ok: true; config: Config } | { ok: false; error: string };

export const DEFAULT_CLAUDE_MODEL = 'claude-haiku-5-5';
export const DEFAULT_MCP_SERVER_PATH = '../dist/index.js';
export const DEFAULT_PORT = 3000;
export const DEFAULT_TOOL_ALLOWLIST: readonly string[] = [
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
];

/** The `backend/` directory (parent of `src/` or `dist/`). */
const BACKEND_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Parses a comma-separated allowlist. Entries are trimmed and empty entries dropped.
 * Falls back to the default when the input is undefined or yields no entries.
 */
export function parseToolAllowlist(raw: string | undefined): string[] {
  const entries = (raw ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  return entries.length > 0 ? entries : [...DEFAULT_TOOL_ALLOWLIST];
}

/**
 * Best-effort `.env` reader. A missing/unreadable file yields `{}`.
 * Blank lines, comments and lines without a valid `KEY=value` form are ignored.
 */
export function loadEnvFile(path: string): Record<string, string> {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    return {};
  }
  const out: Record<string, string> = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === '' || line.startsWith('#')) continue;
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/.exec(line);
    if (!match) continue;
    let value = (match[2] ?? '').trim();
    if (value.length >= 2) {
      const q = value[0];
      if ((q === '"' || q === "'") && value.endsWith(q)) value = value.slice(1, -1);
    }
    out[match[1] as string] = value;
  }
  return out;
}

/**
 * The Round_Limit from the merged configuration: values from the Env_File first, then real
 * environment values on top (the same merge as loadConfig). `backend/.env` values are not copied
 * into process.env, so reading process.env alone would miss a value set only in the file.
 */
export function loadMaxAgentRounds(env: NodeJS.ProcessEnv | Record<string, string | undefined>, envFilePath: string): number {
  const merged: Record<string, string | undefined> = { ...loadEnvFile(envFilePath) };
  for (const [k, v] of Object.entries(env)) {
    if (v !== undefined) merged[k] = v;
  }
  return resolveRoundLimit(merged.MAX_AGENT_ROUNDS);
}

/** The Claude per-request timeout (ms) from the same merged map as loadMaxAgentRounds. */
export function loadClaudeTimeoutMs(env: NodeJS.ProcessEnv | Record<string, string | undefined>, envFilePath: string): number {
  const merged: Record<string, string | undefined> = { ...loadEnvFile(envFilePath) };
  for (const [k, v] of Object.entries(env)) {
    if (v !== undefined) merged[k] = v;
  }
  return resolveClaudeTimeoutMs(merged.CLAUDE_TIMEOUT_MS);
}

function parsePort(raw: string | undefined): number | null {
  if (raw === undefined || raw === '') return DEFAULT_PORT;
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 65535 ? n : null;
}

/** Loads the Env_File first, overlays real environment values, then validates. */
export function loadConfig(env: NodeJS.ProcessEnv, envFilePath: string): ConfigResult {
  const merged: Record<string, string | undefined> = { ...loadEnvFile(envFilePath) };
  for (const [k, v] of Object.entries(env)) {
    if (v !== undefined) merged[k] = v;
  }

  const port = parsePort(merged.PORT);
  if (port === null) {
    return { ok: false, error: 'PORT must be an integer from 1 to 65535' };
  }

  const apiKey = merged.ANTHROPIC_API_KEY;
  if (apiKey === undefined || apiKey.trim() === '') {
    return { ok: false, error: 'ANTHROPIC_API_KEY is required and must not be blank' };
  }

  const modelRaw = merged.CLAUDE_MODEL;
  const claudeModel = modelRaw === undefined || modelRaw === '' ? DEFAULT_CLAUDE_MODEL : modelRaw;

  const pathRaw = merged.MCP_SERVER_PATH;
  const pathValue = pathRaw === undefined || pathRaw === '' ? DEFAULT_MCP_SERVER_PATH : pathRaw;
  const mcpServerPath = isAbsolute(pathValue) ? pathValue : resolve(BACKEND_DIR, pathValue);

  const dataDirRaw = merged.DATA_DIR?.trim();
  const dataDir = dataDirRaw === undefined || dataDirRaw === '' ? undefined : dataDirRaw;

  const config: Config = {
    anthropicApiKey: apiKey,
    claudeModel,
    mcpServerPath,
    port,
    toolAllowlist: parseToolAllowlist(merged.CLAUDE_TOOL_ALLOWLIST),
    production: merged.NODE_ENV === 'production',
  };
  if (dataDir !== undefined) config.dataDir = dataDir;

  return { ok: true, config };
}
