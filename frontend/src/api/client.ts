import { ApiError, DEFAULT_MESSAGES } from './errors';
import { mapErrorMessage } from './errorMessage';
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

function statusError(status: number, body: unknown): ApiError {
  const message = mapErrorMessage(status, errorText(body));
  switch (status) {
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

async function request<T>(path: string, init?: RequestInit): Promise<T> {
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

    if (!res.ok) throw statusError(res.status, parsed ? body : undefined);
    if (!parsed) throw new ApiError({ kind: 'unreadable', message: DEFAULT_MESSAGES.unreadable });
    return body as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError({ kind: 'network', message: DEFAULT_MESSAGES.network });
  }
}

function jsonPost(body: unknown): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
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
  return request<Design>(`/api/designs/${encodeURIComponent(id)}/pets`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hasPets }),
  });
}

export function removeItem(designId: string, itemId: string): Promise<Design> {
  return request<Design>(
    `/api/designs/${encodeURIComponent(designId)}/items/${encodeURIComponent(itemId)}`,
    { method: 'DELETE' },
  );
}

export function clearPlants(designId: string): Promise<Design> {
  return request<Design>(`/api/designs/${encodeURIComponent(designId)}/clear-plants`, { method: 'POST' });
}

export function arrangeBed(designId: string, bedId: string): Promise<Design> {
  return request<Design>(
    `/api/designs/${encodeURIComponent(designId)}/beds/${encodeURIComponent(bedId)}/arrange`,
    { method: 'POST' },
  );
}

export function setLouvres(designId: string, structureId: string, state: 'open' | 'closed'): Promise<Design> {
  return request<Design>(
    `/api/designs/${encodeURIComponent(designId)}/structures/${encodeURIComponent(structureId)}/louvres`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state }),
    },
  );
}

export function setKeep(designId: string, itemId: string, keep: boolean): Promise<Design> {
  return request<Design>(
    `/api/designs/${encodeURIComponent(designId)}/items/${encodeURIComponent(itemId)}/keep`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keep }),
    },
  );
}

export function postChat(input: { designId: string; messages: ChatMessage[] }): Promise<ChatResponse> {
  const messages = input.messages.map(({ role, content }) => ({ role, content }));
  return request<ChatResponse>('/api/chat', jsonPost({ designId: input.designId, messages }));
}
