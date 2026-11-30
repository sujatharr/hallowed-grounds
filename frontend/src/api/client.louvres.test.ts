import { afterEach, describe, expect, it, vi } from 'vitest';
import * as client from './client';
import { ApiError } from './errors';

// Validates: Requirements 18.3, 18.5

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

type SetLouvres = (designId: string, structureId: string, state: 'open' | 'closed') => Promise<unknown>;
const setLouvres = (...args: Parameters<SetLouvres>) =>
  (client as unknown as { setLouvres: SetLouvres }).setLouvres(...args);

describe('Api_Client setLouvres', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('PUTs the state as JSON to the louvres route with encoded ids, using a relative path', async () => {
    const fn = mockFetch(() => jsonResponse(200, { id: 'd 1' }));
    const d = await setLouvres('d 1', 's/1', 'closed');
    const [url, init] = fn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/designs/d%201/structures/s%2F1/louvres');
    expect(init.method).toBe('PUT');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(JSON.parse(init.body as string)).toEqual({ state: 'closed' });
    expect(d).toMatchObject({ id: 'd 1' });
  });

  it('maps a 409 not_a_louvred_roof to an ApiError carrying the status', async () => {
    mockFetch(() => jsonResponse(409, { error: 'not_a_louvred_roof: Shed' }));
    const err = await setLouvres('d', 's', 'open').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).info).toMatchObject({ kind: 'http_error', status: 409 });
  });

  it('maps a 404 to a not_found ApiError', async () => {
    mockFetch(() => jsonResponse(404, { error: 'item_not_found: s' }));
    const err = await setLouvres('d', 's', 'open').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).info.kind).toBe('not_found');
  });
});
