/**
 * Builds the environment for the MCP child process.
 * Returns `undefined` (use the SDK default) when there is nothing to add.
 */
export function buildChildEnv(
  base: Record<string, string>,
  opts: { dataDir?: string; extraEnv?: Record<string, string> },
): Record<string, string> | undefined {
  const hasDataDir = opts.dataDir !== undefined && opts.dataDir.trim() !== '';
  const hasExtra = opts.extraEnv !== undefined && Object.keys(opts.extraEnv).length > 0;
  if (!hasDataDir && !hasExtra) return undefined;
  return {
    ...base,
    ...(hasDataDir ? { DATA_DIR: opts.dataDir as string } : {}),
    ...(opts.extraEnv ?? {}),
  };
}
