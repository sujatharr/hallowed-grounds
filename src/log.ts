/** Logs to stderr only. stdout is reserved for JSON-RPC. */
export function log(...args: unknown[]): void {
  const line = args
    .map((a) => (typeof a === 'string' ? a : a instanceof Error ? a.message : JSON.stringify(a)))
    .join(' ');
  process.stderr.write(`[hallowed-grounds] ${line}\n`);
}
