import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDesign, getDesigns, postChat, setPets } from './client';
import { ApiError, DEFAULT_MESSAGES } from './errors';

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

async function catchError(p: Promise<unknown>): Promise<ApiError> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(ApiError);
    return e as ApiError;
  }
  throw new Error('expected rejection');
}

describe('Api_Client error handling', () => {
  beforeEach(() => vi.unstubAllGlobals());
  afterEach(() => vi.unstubAllGlobals());

  it('400 with error text includes the text', async () => {
    mockFetch(() => jsonResponse(400, { error: 'bad postcode' }));
    const e = await catchError(getDesigns());
    expect(e.info.kind).toBe('bad_request');
    expect(e.message).toContain('bad postcode');
  });

  it('400 without error text uses the default message', async () => {
    mockFetch(() => jsonResponse(400, {}));
    const e = await catchError(getDesigns());
    expect(e.info.kind).toBe('bad_request');
    expect(e.message).toBe(DEFAULT_MESSAGES.bad_request);
  });

  it('404 maps to not_found with a plain message and no backend text', async () => {
    mockFetch(() => jsonResponse(404, { error: 'Design not found: abc-123' }));
    const e = await catchError(getDesigns());
    expect(e.info.kind).toBe('not_found');
    expect(e.message).toBe(DEFAULT_MESSAGES.not_found);
    expect(e.message).not.toContain('abc-123');
  });

  it('404 for an item gives the item wording', async () => {
    mockFetch(() => jsonResponse(404, { error: 'Item not found: bed-1' }));
    const e = await catchError(getDesigns());
    expect(e.message).toContain('item could not be found');
    expect(e.message).not.toContain('bed-1');
  });

  it('502 maps to bad_gateway', async () => {
    mockFetch(() => jsonResponse(502, { error: 'upstream' }));
    const e = await catchError(getDesigns());
    expect(e.info.kind).toBe('bad_gateway');
    expect(e.message).toBe(DEFAULT_MESSAGES.bad_gateway);
  });

  it('503 maps to unavailable', async () => {
    mockFetch(() => jsonResponse(503, {}));
    const e = await catchError(getDesigns());
    expect(e.info.kind).toBe('unavailable');
    expect(e.message).toBe(DEFAULT_MESSAGES.unavailable);
  });

  it('another non-2xx status maps to http_error with the status', async () => {
    mockFetch(() => jsonResponse(500, { error: 'boom' }));
    const e = await catchError(getDesigns());
    expect(e.info.kind).toBe('http_error');
    expect(e.info).toMatchObject({ status: 500 });
    expect(e.message).toContain('500');
  });

  it('non-2xx with an unreadable body still maps by status', async () => {
    mockFetch(() => Promise.resolve(new Response('<html>', { status: 503 })));
    const e = await catchError(getDesigns());
    expect(e.info.kind).toBe('unavailable');
  });

  it('network failure maps to network', async () => {
    mockFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    const e = await catchError(getDesigns());
    expect(e.info.kind).toBe('network');
    expect(e.message).toBe(DEFAULT_MESSAGES.network);
  });

  it('2xx with an unreadable body maps to unreadable', async () => {
    mockFetch(() => Promise.resolve(new Response('not json', { status: 200 })));
    const e = await catchError(getDesigns());
    expect(e.info.kind).toBe('unreadable');
    expect(e.message).toBe(DEFAULT_MESSAGES.unreadable);
  });

  it('returns the parsed body on success', async () => {
    mockFetch(() => jsonResponse(200, [{ id: 'a' }]));
    await expect(getDesigns()).resolves.toEqual([{ id: 'a' }]);
  });
});

describe('Api_Client request bodies', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('createDesign POSTs exactly the five form fields as JSON', async () => {
    const fn = mockFetch(() => jsonResponse(201, { id: 'x' }));
    await createDesign({ name: 'Yard', postcode: '12345', lotWidth: 10, lotDepth: 20, northAngle: 90 });
    const [url, init] = fn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/designs');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({
      name: 'Yard',
      postcode: '12345',
      lotWidth: 10,
      lotDepth: 20,
      northAngle: 90,
    });
  });

  it('postChat sends designId and messages with only role and content', async () => {
    const fn = mockFetch(() => jsonResponse(200, { reply: 'hi' }));
    await postChat({
      designId: 'd1',
      messages: [
        { role: 'user', content: 'hello', extra: 1 } as never,
        { role: 'assistant', content: 'hi' },
      ],
    });
    const [url, init] = fn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/chat');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({
      designId: 'd1',
      messages: [
        { role: 'user', content: 'hello' },
        { role: 'assistant', content: 'hi' },
      ],
    });
  });

  it('setPets sends PUT to the pets path with { hasPets } and returns the design', async () => {
    const fn = mockFetch(() => jsonResponse(200, { id: 'd 1', hasPets: true }));
    const d = await setPets('d 1', true);
    const [url, init] = fn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/designs/d%201/pets');
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body as string)).toEqual({ hasPets: true });
    expect(d).toMatchObject({ hasPets: true });
  });});
