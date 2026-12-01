export type LimitResult =
  | { ok: true }
  | { ok: false; scope: 'hour' | 'day'; retryAfterSeconds: number; message: string };

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** Brisbane is UTC+10 all year (no daylight saving), so a fixed offset is exact. */
const BRISBANE_OFFSET_MS = 10 * HOUR_MS;
/** Safety net against a flood of spoofed keys. */
const MAX_KEYS = 10_000;

function plural(n: number, unit: string): string {
  return `${n} ${unit}${n === 1 ? '' : 's'}`;
}

function hourMessage(retryAfterSeconds: number): string {
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  return `You have reached the chat limit for this hour. Try again in about ${plural(minutes, 'minute')}.`;
}

function dayMessage(retryAfterSeconds: number): string {
  const wait =
    retryAfterSeconds >= 3600
      ? plural(Math.ceil(retryAfterSeconds / 3600), 'hour')
      : plural(Math.max(1, Math.ceil(retryAfterSeconds / 60)), 'minute');
  return `The demo has reached its chat limit for today. It resets at midnight Brisbane time, in about ${wait}.`;
}

export class ChatLimiter {
  private readonly hourly = new Map<string, number[]>();
  private dayKey = Number.NaN;
  private dayCount = 0;

  constructor(
    private readonly cfg: { perHour: number; dailyCap: number },
    private readonly now: () => number = Date.now,
  ) {}

  /** Checks both limits and, only when both pass, records the request. */
  tryAcquire(key: string): LimitResult {
    const now = this.now();

    const day = Math.floor((now + BRISBANE_OFFSET_MS) / DAY_MS);
    if (day !== this.dayKey) {
      this.dayKey = day;
      this.dayCount = 0;
    }

    if (this.hourly.size > MAX_KEYS) this.sweep(now);

    const cutoff = now - HOUR_MS;
    const stamps = (this.hourly.get(key) ?? []).filter((t) => t > cutoff);
    if (stamps.length > 0) this.hourly.set(key, stamps);
    else this.hourly.delete(key);

    if (stamps.length >= this.cfg.perHour) {
      const retryAfterSeconds = Math.max(1, Math.ceil((stamps[0]! + HOUR_MS - now) / 1000));
      return { ok: false, scope: 'hour', retryAfterSeconds, message: hourMessage(retryAfterSeconds) };
    }

    if (this.dayCount >= this.cfg.dailyCap) {
      const nextMidnight = (day + 1) * DAY_MS - BRISBANE_OFFSET_MS;
      const retryAfterSeconds = Math.max(1, Math.ceil((nextMidnight - now) / 1000));
      return { ok: false, scope: 'day', retryAfterSeconds, message: dayMessage(retryAfterSeconds) };
    }

    stamps.push(now);
    this.hourly.set(key, stamps);
    this.dayCount += 1;
    return { ok: true };
  }

  private sweep(now: number): void {
    const cutoff = now - HOUR_MS;
    for (const [k, list] of this.hourly) {
      if (!list.some((t) => t > cutoff)) this.hourly.delete(k);
    }
  }
}
