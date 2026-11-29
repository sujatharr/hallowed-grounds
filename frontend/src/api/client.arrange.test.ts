import { afterEach, describe, expect, it, vi } from 'vitest';
import { arrangeBed } from './client';
import { ApiError } from './errors';
import { DOES_NOT_FIT_MESSAGE } from './errorMessage';

// Validates: Requirements 11.5, 11.7, 11.8

function mockFetch(impl: () => Promise<unknown>) {
  const fn = vi.fn(impl);
  vi.stubGlobal('fetch', fn);
  return fn;
}

function jsonResponse(status: number, body: unknown) {
  return Promise.resolve(
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }),
  );
}

describe('Api_Client arrangeBed', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('POSTs to the arrange route with an encoded path and no body, and returns the design', async () => {
    const fn = mockFetch(() => jsonResponse(200, { id: 'd 1' }));
    const d = await arrangeBed('d 1', 'bed/1');
    const [url, init] = fn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/designs/d%201/beds/bed%2F1/arrange');
    expect(init.method).toBe('POST');
    expect(init.body).toBeUndefined();
    expect(d).toMatchObject({ id: 'd 1' });
  });

  it('maps a 409 to an ApiError with the does-not-fit message and the status', async () => {
    mockFetch(() => jsonResponse(409, { error: 'does_not_fit: Herb Bed' }));
    const err = await arrangeBed('d', 'b').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    const e = err as ApiError;
    expect(e.info).toMatchObject({ kind: 'http_error', status: 409 });
    expect(e.message).toBe(DOES_NOT_FIT_MESSAGE);
  });
});
