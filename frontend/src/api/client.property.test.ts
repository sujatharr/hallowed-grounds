import { afterEach, describe, expect, it, vi } from 'vitest';
import * as fc from 'fast-check';
import { createDesign, getDesign, getDesigns, postChat } from './client';
import { ApiError } from './errors';

const calls: Array<() => Promise<unknown>> = [
  () => getDesigns(),
  () => getDesign('abc'),
  () => createDesign({ name: 'n', postcode: 'p', lotWidth: 1, lotDepth: 1, northAngle: 0 }),
  () => postChat({ designId: 'abc', messages: [{ role: 'user', content: 'hi' }] }),
];

const nonOkStatus = fc.oneof(
  fc.constantFrom(400, 404, 502, 503),
  // The Response constructor only accepts 200-599, so use 300-599 for "other non-2xx".
  fc.integer({ min: 300, max: 599 }),
);

function expectedKind(status: number): string {
  switch (status) {
    case 400: return 'bad_request';
    case 401: return 'unauthorized';
    case 403: return 'forbidden';
    case 429: return 'rate_limited';
    case 404: return 'not_found';
    case 502: return 'bad_gateway';
    case 503: return 'unavailable';
    default: return 'http_error';
  }
}

// Body is either valid JSON (any value) or non-JSON text.
const body = fc.oneof(
  fc.jsonValue().map((v) => JSON.stringify(v)),
  fc.record({ error: fc.string() }).map((v) => JSON.stringify(v)),
  fc.string().filter((s) => {
    try { JSON.parse(s); return false; } catch { return true; }
  }),
);

async function rejection(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
  } catch (e) {
    return e;
  }
  throw new Error('expected rejection');
}

const defaultMessageFor: Record<number, string> = {
  400: 'The request was not accepted.',
  401: 'Enter the access code to chat or edit',
  403: 'This is a demo design; make a draft to change it',
  429: 'Too many requests. Try again later.',
  404: 'The design was not found.',
  502: 'The groundskeeper or the design service failed. You can try again.',
  503: 'The design service is unavailable. Try again later.',
};

function expectedDefault(status: number): string {
  return defaultMessageFor[status] ?? `The server returned an unexpected error (status ${status}).`;
}

// Bodies with no readable `error` string: non-JSON text, empty body, JSON without an `error`
// key, or an `error` that is not a string or is blank.
const unreadableErrorBody = fc.oneof(
  fc.constant(''),
  fc.string().filter((s) => {
    try { JSON.parse(s); return false; } catch { return true; }
  }),
  fc.jsonValue().filter((v) => !(v !== null && typeof v === 'object' && !Array.isArray(v) && 'error' in v))
    .map((v) => JSON.stringify(v)),
  fc.tuple(
    fc.dictionary(fc.string().filter((k) => k !== 'error'), fc.jsonValue()),
    fc.oneof(
      fc.constant(null),
      fc.boolean(),
      fc.double({ noNaN: true, noDefaultInfinity: true }),
      fc.array(fc.string(), { maxLength: 3 }),
      fc.constant({}),
      fc.stringMatching(/^[ \t\r\n]*$/),
    ),
  ).map(([rest, error]) => JSON.stringify({ ...rest, error })),
);

describe('Api_Client failure paths', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // Feature: hallowed-grounds-web-app, Property 8: Every non-2xx Api_Client failure path yields an ApiError, never another throwable
  // **Validates: Requirements 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.9**
  it('rejects with ApiError of matching kind for any non-2xx status and body', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...calls),
        nonOkStatus,
        body,
        async (call, status, text) => {
          vi.stubGlobal('fetch', vi.fn(async () => new Response([204, 205, 304].includes(status) ? null : text, { status })));
          const err = await rejection(call());
          expect(err).toBeInstanceOf(ApiError);
          expect((err as ApiError).info.kind).toBe(expectedKind(status));
        },
      ),
      { numRuns: 100 },
    );
  });

  // Feature: hallowed-grounds-web-app, Property 9: Missing or unreadable `error` field always falls back to the default message for that status
  // **Validates: Requirements 10.10**
  it('uses the default message for the status when the body has no readable error string', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...calls),
        nonOkStatus,
        unreadableErrorBody,
        async (call, status, text) => {
          vi.stubGlobal('fetch', vi.fn(async () => new Response([204, 205, 304].includes(status) ? null : text, { status })));
          const err = await rejection(call());
          expect(err).toBeInstanceOf(ApiError);
          expect((err as ApiError).message).toBe(expectedDefault(status));
          expect((err as ApiError).info.message).toBe(expectedDefault(status));
        },
      ),
      { numRuns: 100 },
    );
  });

  // Feature: hallowed-grounds-web-app, Property 8: Every non-2xx Api_Client failure path yields an ApiError, never another throwable
  // **Validates: Requirements 10.7**
  it('rejects with ApiError of kind network when fetch rejects with any value', async () => {
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...calls), fc.anything(), async (call, reason) => {
        vi.stubGlobal('fetch', vi.fn(() => Promise.reject(reason)));
        const err = await rejection(call());
        expect(err).toBeInstanceOf(ApiError);
        expect((err as ApiError).info.kind).toBe('network');
      }),
      { numRuns: 100 },
    );
  });
});
