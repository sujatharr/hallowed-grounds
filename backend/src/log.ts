/** Logs to stderr only. Write failures are swallowed so logging never breaks a request. */
export function log(...args: unknown[]): void {
  try {
    const line = args
      .map((a) => {
        if (typeof a === 'string') return a;
        if (a instanceof Error) return a.message;
        try {
          return JSON.stringify(a) ?? String(a);
        } catch {
          return String(a);
        }
      })
      .join(' ');
    process.stderr.write(`[groundskeeper-backend] ${line}\n`);
  } catch {
    // swallow
  }
}
