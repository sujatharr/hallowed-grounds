import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  arrangeBed,
  clearPlants,
  createDesign,
  getCheckResult,
  getDesign,
  getDesigns,
  getSunMap,
  postChat,
  removeItem,
  setKeep,
  setLouvres,
  setPets,
} from './client';
import { ApiError } from './errors';
import { clearAccessCode, setAccessCode } from '../access/accessCode';

const HEADER = 'X-Access-Code';
const CODE = 'test-code-123';

const writes: Array<[string, () => Promise<unknown>]> = [
  ['postChat', () => postChat({ designId: 'd1', messages: [{ role: 'user', content: 'hi' }] })],
  ['createDesign', () => createDesign({ name: 'n', postcode: '4000', lotWidth: 10, lotDepth: 20, northAngle: 0 })],
  ['setPets', () => setPets('d1', true)],
  ['removeItem', () => removeItem('d1', 'i1')],
  ['clearPlants', () => clearPlants('d1')],
  ['arrangeBed', () => arrangeBed('d1', 'b1')],
  ['setLouvres', () => setLouvres('d1', 's1', 'open')],
  ['setKeep', () => setKeep('d1', 'i1', true)],
];

const reads: Array<[string, () => Promise<unknown>]> = [
  ['getDesigns', () => getDesigns()],
  ['getDesign', () => getDesign('d1')],
  ['getCheckResult', () => getCheckResult('d1')],
  ['getSunMap', () => getSunMap('d1', 'summer')],
];

function mockOk() {
  const fn = vi.fn(async () => new Response(JSON.stringify({}), { status: 200 }));
  vi.stubGlobal('fetch', fn);
  return fn;
}

function sentHeader(fn: ReturnType<typeof mockOk>): string | null {
  const call = fn.mock.calls[0] as unknown as [string, RequestInit | undefined];
  return new Headers(call[1]?.headers).get(HEADER);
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

describe('Api_Client access header', () => {
  beforeEach(() => clearAccessCode());
  afterEach(() => {
    vi.unstubAllGlobals();
    clearAccessCode();
  });

  describe('with a code stored', () => {
    beforeEach(() => setAccessCode(CODE));

    it.each(writes)('%s sends X-Access-Code', async (_name, call) => {
      const fn = mockOk();
      await call();
      expect(sentHeader(fn)).toBe(CODE);
    });

    it.each(reads)('%s does not send X-Access-Code', async (_name, call) => {
      const fn = mockOk();
      await call();
      expect(sentHeader(fn)).toBeNull();
    });

    it('keeps the JSON content type on a write call', async () => {
      const fn = mockOk();
      await setPets('d1', true);
      const init = (fn.mock.calls[0] as unknown as [string, RequestInit])[1];
      expect(new Headers(init.headers).get('Content-Type')).toBe('application/json');
    });
  });

  describe('with no code stored', () => {
    it.each([...writes, ...reads])('%s sends no X-Access-Code', async (_name, call) => {
      const fn = mockOk();
      await call();
      expect(sentHeader(fn)).toBeNull();
    });
  });
});

describe('Api_Client 401, 403 and 429 mapping', () => {
  afterEach(() => vi.unstubAllGlobals());

  function respond(status: number, body: unknown, headers: Record<string, string> = {}) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(body), { status, headers })),
    );
  }

  it('401 maps to unauthorized with the fixed access prompt', async () => {
    respond(401, { error: 'Access code required' });
    const e = await catchError(postChat({ designId: 'd1', messages: [] }));
    expect(e.info.kind).toBe('unauthorized');
    expect(e.message).toBe('Enter the access code to chat or edit');
  });

  it('403 maps to forbidden with the backend message', async () => {
    respond(403, { error: 'That access code is not right.' });
    const e = await catchError(setPets('d1', true));
    expect(e.info.kind).toBe('forbidden');
    expect(e.message).toContain('That access code is not right.');
  });

  it('429 maps to rate_limited with the backend message and Retry-After seconds', async () => {
    respond(429, { error: 'Chat limit reached. Try again in 5 minutes.' }, { 'Retry-After': '300' });
    const e = await catchError(postChat({ designId: 'd1', messages: [] }));
    expect(e.info.kind).toBe('rate_limited');
    expect(e.message).toContain('Chat limit reached. Try again in 5 minutes.');
    expect((e.info as { retryAfterSeconds?: number }).retryAfterSeconds).toBe(300);
  });

  it('429 without Retry-After has no retryAfterSeconds', async () => {
    respond(429, { error: 'Slow down.' });
    const e = await catchError(getDesigns());
    expect(e.info.kind).toBe('rate_limited');
    expect((e.info as { retryAfterSeconds?: number }).retryAfterSeconds).toBeUndefined();
  });
});
