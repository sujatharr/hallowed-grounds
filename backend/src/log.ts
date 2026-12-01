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

/**
 * Writes one INFO line to stderr as `key=value` pairs. Accepts only primitive
 * fields so message text or keys cannot be passed by accident. Write failures are swallowed.
 */
export function logInfo(event: string, fields: Record<string, string | number | boolean | null | undefined> = {}): void {
  try {
    const parts = Object.entries(fields)
      .filter(([, v]) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' || v === null)
      .map(([k, v]) => `${k}=${String(v)}`);
    process.stderr.write(`[groundskeeper-backend] INFO ${[event, ...parts].join(' ')}\n`);
  } catch {
    // swallow
  }
}

/**
 * Writes one WARN line to stderr in the same `key=value` format as logInfo. Strings that
 * contain spaces, quotes or newlines should be passed through JSON.stringify by the caller.
 * Write failures are swallowed.
 */
export function logWarn(event: string, fields: Record<string, string | number | boolean | null | undefined> = {}): void {
  try {
    const parts = Object.entries(fields)
      .filter(([, v]) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' || v === null)
      .map(([k, v]) => `${k}=${String(v)}`);
    process.stderr.write(`[groundskeeper-backend] WARN ${[event, ...parts].join(' ')}\n`);
  } catch {
    // swallow
  }
}
