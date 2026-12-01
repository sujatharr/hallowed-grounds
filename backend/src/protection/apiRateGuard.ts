import type { MiddlewareHandler } from 'hono';
import { toErrorBody } from '../server.js';
import type { ProtectionConfig } from './config.js';
import { visitorKey } from './visitor.js';

/** Safety net against a flood of spoofed keys. */
const MAX_KEYS = 10_000;

export type WindowResult = { ok: true } | { ok: false; retryAfterSeconds: number };

/** Rolling-window counter per key. A rejected call changes nothing. */
export class WindowLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  tryAcquire(key: string): WindowResult {
    const now = this.now();
    if (this.hits.size > MAX_KEYS) this.sweep(now);

    const cutoff = now - this.windowMs;
    const stamps = (this.hits.get(key) ?? []).filter((t) => t > cutoff);

    if (stamps.length >= this.limit) {
      this.hits.set(key, stamps);
      const retryAfterSeconds = Math.max(1, Math.ceil((stamps[0]! + this.windowMs - now) / 1000));
      return { ok: false, retryAfterSeconds };
    }

    stamps.push(now);
    this.hits.set(key, stamps);
    return { ok: true };
  }

  private sweep(now: number): void {
    const cutoff = now - this.windowMs;
    for (const [k, list] of this.hits) {
      if (!list.some((t) => t > cutoff)) this.hits.delete(k);
    }
  }
}

export function apiRateGuard(cfg: ProtectionConfig, limiter: WindowLimiter): MiddlewareHandler {
  return async (c, next) => {
    if (!c.req.path.startsWith('/api/')) {
      await next();
      return;
    }
    const result = limiter.tryAcquire(visitorKey(c, cfg));
    if (!result.ok) {
      const n = result.retryAfterSeconds;
      c.header('Retry-After', String(n));
      return c.json(
        toErrorBody(
          `You are sending requests too quickly. Try again in about ${n} second${n === 1 ? '' : 's'}.`,
        ),
        429,
      );
    }
    await next();
  };
}
