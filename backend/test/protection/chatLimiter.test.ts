import { describe, expect, it } from 'vitest';

import { ChatLimiter } from '../../src/protection/chatLimiter.js';

const HOUR = 3_600_000;

function clock(startIso: string) {
  let t = Date.parse(startIso);
  return {
    now: () => t,
    set: (iso: string) => {
      t = Date.parse(iso);
    },
    advance: (ms: number) => {
      t += ms;
    },
  };
}

describe('ChatLimiter hourly limit', () => {
  it('allows perHour calls, rejects the next with retry time, and recovers', () => {
    const c = clock('2025-06-10T00:00:00Z');
    const limiter = new ChatLimiter({ perHour: 3, dailyCap: 1000 }, c.now);
    expect(limiter.tryAcquire('a')).toEqual({ ok: true });
    c.advance(10_000);
    expect(limiter.tryAcquire('a')).toEqual({ ok: true });
    c.advance(10_000);
    expect(limiter.tryAcquire('a')).toEqual({ ok: true });
    c.advance(10_000);
    const r = limiter.tryAcquire('a');
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.scope).toBe('hour');
      // oldest call was 30 s ago, so 3570 s remain
      expect(r.retryAfterSeconds).toBe(3570);
      expect(r.message).toMatch(/minute/i);
      expect(r.message).not.toContain('a"');
    }
    c.advance(3570 * 1000 + 1000);
    expect(limiter.tryAcquire('a')).toEqual({ ok: true });
  });

  it('rounds the retry time up', () => {
    const c = clock('2025-06-10T00:00:00Z');
    const limiter = new ChatLimiter({ perHour: 1, dailyCap: 1000 }, c.now);
    limiter.tryAcquire('a');
    c.advance(30_500);
    const r = limiter.tryAcquire('a');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.retryAfterSeconds).toBe(3570);
  });

  it('does not affect a different key', () => {
    const c = clock('2025-06-10T00:00:00Z');
    const limiter = new ChatLimiter({ perHour: 1, dailyCap: 1000 }, c.now);
    expect(limiter.tryAcquire('a').ok).toBe(true);
    expect(limiter.tryAcquire('a').ok).toBe(false);
    expect(limiter.tryAcquire('b').ok).toBe(true);
  });

  it('a rejected call changes no counter', () => {
    const c = clock('2025-06-10T00:00:00Z');
    const limiter = new ChatLimiter({ perHour: 1, dailyCap: 1000 }, c.now);
    limiter.tryAcquire('a');
    c.advance(60_000);
    const first = limiter.tryAcquire('a');
    const second = limiter.tryAcquire('a');
    expect(first).toEqual(second);
    // The rejected calls did not take a slot: after the first call ages out, one call is ok.
    c.advance(HOUR - 60_000 + 1000);
    expect(limiter.tryAcquire('a').ok).toBe(true);
  });
});

describe('ChatLimiter daily cap', () => {
  it('rejects the call after dailyCap total across many keys, with scope day', () => {
    const c = clock('2025-06-10T03:00:00Z'); // 13:00 Brisbane
    const limiter = new ChatLimiter({ perHour: 100, dailyCap: 5 }, c.now);
    for (let i = 0; i < 5; i++) expect(limiter.tryAcquire(`k${i}`).ok).toBe(true);
    const r = limiter.tryAcquire('k99');
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.scope).toBe('day');
      expect(r.retryAfterSeconds).toBe(11 * 3600);
      expect(r.message).toMatch(/hours/i);
      expect(r.message).toMatch(/midnight/i);
      expect(r.message).not.toContain('k99');
    }
  });

  it('checks the hourly limit first when both are exceeded', () => {
    const c = clock('2025-06-10T03:00:00Z');
    const limiter = new ChatLimiter({ perHour: 1, dailyCap: 1 }, c.now);
    expect(limiter.tryAcquire('a').ok).toBe(true);
    const r = limiter.tryAcquire('a');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.scope).toBe('hour');
  });

  it('resets at Brisbane midnight (14:00Z)', () => {
    const c = clock('2025-06-10T13:59:00Z'); // 23:59 Brisbane
    const limiter = new ChatLimiter({ perHour: 100, dailyCap: 5 }, c.now);
    for (let i = 0; i < 5; i++) expect(limiter.tryAcquire(`k${i}`).ok).toBe(true);
    const r = limiter.tryAcquire('x');
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.scope).toBe('day');
      expect(r.retryAfterSeconds).toBe(60);
      expect(r.message).toMatch(/midnight/i);
      expect(r.message).toMatch(/Brisbane/i);
    }

    c.set('2025-06-10T13:59:59.999Z');
    const still = limiter.tryAcquire('x');
    expect(still.ok).toBe(false);

    c.set('2025-06-10T14:00:00Z'); // 00:00 on 11 June in Brisbane
    for (let i = 0; i < 5; i++) expect(limiter.tryAcquire(`n${i}`).ok).toBe(true);
    expect(limiter.tryAcquire('n9').ok).toBe(false); // count restarted from zero, cap applies again
  });

  it.each([
    ['January', '2025-01-15T13:59:00Z', '2025-01-15T14:00:00Z'],
    ['July', '2025-07-15T13:59:00Z', '2025-07-15T14:00:00Z'],
  ])('uses the same UTC+10 midnight in %s (no daylight saving)', (_name, before, after) => {
    const c = clock(before);
    const limiter = new ChatLimiter({ perHour: 100, dailyCap: 2 }, c.now);
    limiter.tryAcquire('a');
    limiter.tryAcquire('b');
    const r = limiter.tryAcquire('c');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.retryAfterSeconds).toBe(60);
    c.set(after);
    expect(limiter.tryAcquire('c').ok).toBe(true);
  });

  it('a rejected daily call changes no counter', () => {
    const c = clock('2025-06-10T03:00:00Z');
    const limiter = new ChatLimiter({ perHour: 100, dailyCap: 1 }, c.now);
    limiter.tryAcquire('a');
    const first = limiter.tryAcquire('b');
    const second = limiter.tryAcquire('b');
    expect(first).toEqual(second);
  });
});
