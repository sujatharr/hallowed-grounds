import { randomUUID } from 'node:crypto';

export const DESIGN_ID_PATTERN = 
/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function isValidDesignId(value: unknown): value is string 
{
  return typeof value === 'string' && DESIGN_ID_PATTERN.test(value);
}

export function newDesignId(): string {
  return randomUUID();
}
