import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from './App';
import { clearAccessCode } from './access/accessCode';

// Validates: Requirements 1.16, 5.14
// With no access code and a fake fetch that answers only GET calls, browsing works and sends no X-Access-Code.
// The real Api_Client is used here (no mock of ./api/client).

const design = {
  id: 'd1',
  name: 'Back Yard',
  postcode: '2000',
  northAngle: 0,
  lotBoundary: [[0, 0], [20, 0], [20, 10], [0, 10]],
  structures: [],
  beds: [{ id: 'b1', name: 'Herb Bed', surface: 'mulch', polygon: [[1, 1], [6, 1], [6, 5], [1, 5]] }],
  plantPlacements: [],
  hasPets: false,
};

const check = {
  beds: [],
  unknownPlantIds: [],
  plants: {},
  location: { lat: 0, lon: 0, fallback: false },
  warnings: [],
};

const sunMap = { cellSize: 1, cells: [{ x: 1.5, y: 1.5, hours: 4 }], areas: [] };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function headerNames(init?: RequestInit): string[] {
  return Object.keys((init?.headers as Record<string, string> | undefined) ?? {}).map((h) => h.toLowerCase());
}

describe('App: read-only browsing without an access code', () => {
  let calls: { url: string; method: string; headers: string[] }[];

  beforeEach(() => {
    clearAccessCode();
    calls = [];
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        calls.push({ url, method, headers: headerNames(init) });
        if (method !== 'GET') return json({ error: 'Not allowed in this test.' }, 401);
        if (url === '/api/designs') return json([{ id: 'd1', name: 'Back Yard', postcode: '2000' }]);
        if (url === '/api/designs/d1') return json(design);
        if (url === '/api/designs/d1/check') return json(check);
        if (url.startsWith('/api/designs/d1/sun-map')) return json(sunMap);
        return json({ error: 'Unknown.' }, 404);
      }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('loads the list, a design, its check and its sun map, draws the plan and sends no X-Access-Code', async () => {
    render(<App />);
    const select = (await screen.findByLabelText('Design')) as HTMLSelectElement;
    await waitFor(() => expect(select.disabled).toBe(false));
    fireEvent.change(select, { target: { value: 'd1' } });
    expect(await screen.findByText('Herb Bed')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Sun map' }));
    await waitFor(() => expect(calls.some((c) => c.url.startsWith('/api/designs/d1/sun-map'))).toBe(true));
    expect(await screen.findByTestId('sun-map-layer')).toBeTruthy();

    const urls = calls.map((c) => c.url);
    expect(urls).toContain('/api/designs');
    expect(urls).toContain('/api/designs/d1');
    expect(urls).toContain('/api/designs/d1/check');
    expect(calls.every((c) => c.method === 'GET')).toBe(true);
    expect(calls.some((c) => c.headers.includes('x-access-code'))).toBe(false);
  });
});
