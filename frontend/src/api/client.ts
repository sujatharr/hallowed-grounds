import { ApiError, DEFAULT_MESSAGES } from './errors';
import { mapErrorMessage } from './errorMessage';
import { ACCESS_HEADER, getAccessCode } from '../access/accessCode';
import type { ChatMessage, ChatResponse, CheckResult, Design, DesignSummary, Season, SunMap } from './types';

export interface CreateDesignInput {
  name: string;
  postcode: string;
  lotWidth: number;
  lotDepth: number;
  northAngle: number;
}

function errorText(body: unknown): string | null {
  if (body !== null && typeof body === 'object' && 'error' in body) {
    const e = (body as { error: unknown }).error;
    if (typeof e === 'string' && e.trim() !== '') return e;
  }
  return null;
}

function statusError(status: number, body: unknown, retryAfter?: string | null): ApiError {
  const message = mapErrorMessage(status, errorText(body));
  switch (status) {
    case 401:
      return new ApiError({ kind: 'unauthorized', message });
    case 403:
      return new ApiError({ kind: 'forbidden', message });
    case 429: {
      const seconds = retryAfter != null && retryAfter.trim() !== '' ? Number(retryAfter) : NaN;
      return Number.isFinite(seconds) && seconds >= 0
        ? new ApiError({ kind: 'rate_limited', message, retryAfterSeconds: seconds })
        : new ApiError({ kind: 'rate_limited', message });
    }
    case 400:
      return new ApiError({ kind: 'bad_request', message });
    case 404:
      return new ApiError({ kind: 'not_found', message });
    case 502:
      return new ApiError({ kind: 'bad_gateway', message });
    case 503:
      return new ApiError({ kind: 'unavailable', message });
    default:
      return new ApiError({ kind: 'http_error', status, message });
  }
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  try {
    let res: Response;
    try {
      res = await fetch(path, init);
    } catch {
      throw new ApiError({ kind: 'network', message: DEFAULT_MESSAGES.network });
    }

    let body: unknown;
    let parsed = true;
    try {
      body = await res.json();
    } catch {
      parsed = false;
    }

    if (!res.ok) throw statusError(res.status, parsed ? body : undefined, res.headers.get('Retry-After'));
    if (!parsed) throw new ApiError({ kind: 'unreadable', message: DEFAULT_MESSAGES.unreadable });
    return body as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError({ kind: 'network', message: DEFAULT_MESSAGES.network });
  }
}

/** Adds the stored access code as X-Access-Code. Used only by write calls, never by GETs. */
function withAccess(init: RequestInit): RequestInit {
  const code = getAccessCode();
  if (code === '') return init;
  return { ...init, headers: { ...(init.headers as Record<string, string> | undefined), [ACCESS_HEADER]: code } };
}

function jsonPost(body: unknown): RequestInit {
  return withAccess({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function jsonPut(body: unknown): RequestInit {
  return withAccess({
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function getDesigns(): Promise<DesignSummary[]> {
  return request<DesignSummary[]>('/api/designs');
}

export function getDesign(id: string): Promise<Design> {
  return request<Design>(`/api/designs/${encodeURIComponent(id)}`);
}

export function getCheckResult(id: string): Promise<CheckResult> {
  return request<CheckResult>(`/api/designs/${encodeURIComponent(id)}/check`);
}

export function getSunMap(designId: string, season: Season, cell?: number): Promise<SunMap> {
  const query = new URLSearchParams({ season });
  if (cell !== undefined) query.set('cell', String(cell));
  return request<SunMap>(`/api/designs/${encodeURIComponent(designId)}/sun-map?${query.toString()}`);
}

export function createDesign(input: CreateDesignInput): Promise<Design> {
  const { name, postcode, lotWidth, lotDepth, northAngle } = input;
  return request<Design>('/api/designs', jsonPost({ name, postcode, lotWidth, lotDepth, northAngle }));
}

export function setPets(id: string, hasPets: boolean): Promise<Design> {
  return request<Design>(`/api/designs/${encodeURIComponent(id)}/pets`, jsonPut({ hasPets }));
}

export function removeItem(designId: string, itemId: string): Promise<Design> {
  return request<Design>(
    `/api/designs/${encodeURIComponent(designId)}/items/${encodeURIComponent(itemId)}`,
    withAccess({ method: 'DELETE' }),
  );
}

export function clearPlants(designId: string): Promise<Design> {
  return request<Design>(`/api/designs/${encodeURIComponent(designId)}/clear-plants`, withAccess({ method: 'POST' }));
}

export function arrangeBed(designId: string, bedId: string): Promise<Design> {
  return request<Design>(
    `/api/designs/${encodeURIComponent(designId)}/beds/${encodeURIComponent(bedId)}/arrange`,
    withAccess({ method: 'POST' }),
  );
}

export function setLouvres(designId: string, structureId: string, state: 'open' | 'closed'): Promise<Design> {
  return request<Design>(
    `/api/designs/${encodeURIComponent(designId)}/structures/${encodeURIComponent(structureId)}/louvres`,
    jsonPut({ state }),
  );
}

export function setKeep(designId: string, itemId: string, keep: boolean): Promise<Design> {
  return request<Design>(
    `/api/designs/${encodeURIComponent(designId)}/items/${encodeURIComponent(itemId)}/keep`,
    jsonPut({ keep }),
  );
}

export function postChat(input: { designId: string; messages: ChatMessage[] }): Promise<ChatResponse> {
  const messages = input.messages.map(({ role, content }) => ({ role, content }));
  return request<ChatResponse>('/api/chat', jsonPost({ designId: input.designId, messages }));
}
