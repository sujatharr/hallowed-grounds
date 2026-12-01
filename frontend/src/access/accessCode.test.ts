// Tests for the access code store (demo-protection task 13.2).
// Requirements: 1.12, 1.13, 1.17, 5.13a
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Mod = typeof import('./accessCode');

const KEY = 'hg.accessCode';
const CODE = 'open-sesame-123';

// A fresh module per test gives a fresh module-level memory value,
// like a new page load.
async function load(): Promise<Mod> {
  vi.resetModules();
  return import('./accessCode');
}

function breakStorage(): void {
  const boom = () => {
    throw new Error('storage blocked');
  };
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(boom);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(boom);
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(boom);
}

beforeEach(() => {
  window.sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
});

describe('accessCode with working sessionStorage', () => {
  it('returns an empty string and false when nothing is stored', async () => {
    const m = await load();
    expect(m.getAccessCode()).toBe('');
    expect(m.hasAccessCode()).toBe(false);
  });

  it('sets, gets and clears the code under the key hg.accessCode', async () => {
    const m = await load();
    m.setAccessCode(CODE);
    expect(window.sessionStorage.getItem(KEY)).toBe(CODE);
    expect(m.getAccessCode()).toBe(CODE);
    expect(m.hasAccessCode()).toBe(true);

    m.clearAccessCode();
    expect(window.sessionStorage.getItem(KEY)).toBeNull();
    expect(m.getAccessCode()).toBe('');
    expect(m.hasAccessCode()).toBe(false);
  });

  it('returns a code stored by an earlier page load', async () => {
    window.sessionStorage.setItem(KEY, CODE);
    const m = await load();
    expect(m.getAccessCode()).toBe(CODE);
    expect(m.hasAccessCode()).toBe(true);
  });

  it('exports the header name X-Access-Code', async () => {
    const m = await load();
    expect(m.ACCESS_HEADER).toBe('X-Access-Code');
  });
});

describe('accessCode memory fallback when sessionStorage throws', () => {
  it('does not throw on set and keeps the code in memory', async () => {
    const m = await load();
    breakStorage();
    expect(() => m.setAccessCode(CODE)).not.toThrow();
    expect(m.getAccessCode()).toBe(CODE);
    expect(m.hasAccessCode()).toBe(true);
  });

  it('clears the in-memory code without throwing', async () => {
    const m = await load();
    breakStorage();
    m.setAccessCode(CODE);
    expect(() => m.clearAccessCode()).not.toThrow();
    expect(m.getAccessCode()).toBe('');
    expect(m.hasAccessCode()).toBe(false);
  });

  it('keeps the latest code when set twice', async () => {
    const m = await load();
    breakStorage();
    m.setAccessCode('first');
    m.setAccessCode('second');
    expect(m.getAccessCode()).toBe('second');
  });
});

describe('subscribeAccessCode', () => {
  it('calls the listener on set and on clear', async () => {
    const m = await load();
    const fn = vi.fn();
    m.subscribeAccessCode(fn);
    m.setAccessCode(CODE);
    expect(fn).toHaveBeenCalledTimes(1);
    m.clearAccessCode();
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('stops calling the listener after the returned function runs', async () => {
    const m = await load();
    const fn = vi.fn();
    const unsubscribe = m.subscribeAccessCode(fn);
    unsubscribe();
    m.setAccessCode(CODE);
    m.clearAccessCode();
    expect(fn).not.toHaveBeenCalled();
  });

  it('still notifies when storage throws', async () => {
    const m = await load();
    breakStorage();
    const fn = vi.fn();
    m.subscribeAccessCode(fn);
    m.setAccessCode(CODE);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('accessCode never logs the code', () => {
  it('writes nothing containing the code to console, even when storage throws', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((k) =>
      vi.spyOn(console, k).mockImplementation(() => {}),
    );

    const m = await load();
    m.setAccessCode(CODE);
    m.getAccessCode();
    m.hasAccessCode();
    m.clearAccessCode();

    breakStorage();
    m.setAccessCode(CODE);
    m.getAccessCode();
    m.clearAccessCode();

    for (const spy of spies) {
      for (const call of spy.mock.calls) {
        expect(JSON.stringify(call)).not.toContain(CODE);
      }
    }
  });
});
