import type { ClaudeMessage } from '../claude/types.js';

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; error: string };

export const MAX_MESSAGES = 100;
export const MAX_CONTENT_LENGTH = 20_000;

export function parseJsonBody(raw: string): ValidationResult<unknown> {
  try {
    return { ok: true, value: JSON.parse(raw) as unknown };
  } catch {
    return { ok: false, error: 'Request body is not valid JSON' };
  }
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function validateChatRequest(
  body: unknown,
): ValidationResult<{ designId: string; messages: ClaudeMessage[] }> {
  const obj: Record<string, unknown> = isObject(body) ? body : {};

  const designId = obj.designId;
  if (typeof designId !== 'string' || designId.length === 0) {
    return { ok: false, error: 'designId must be a non-empty string' };
  }

  const messages = obj.messages;
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > MAX_MESSAGES) {
    return { ok: false, error: `messages must be an array of 1 to ${MAX_MESSAGES} items` };
  }

  const out: ClaudeMessage[] = [];
  for (let i = 0; i < messages.length; i++) {
    const m: unknown = messages[i];
    if (
      !isObject(m) ||
      (m.role !== 'user' && m.role !== 'assistant') ||
      typeof m.content !== 'string' ||
      m.content.length < 1 ||
      m.content.length > MAX_CONTENT_LENGTH
    ) {
      return {
        ok: false,
        error: `messages[${i}] is invalid: role must be "user" or "assistant" and content a string of 1 to ${MAX_CONTENT_LENGTH} characters`,
      };
    }
    out.push({ role: m.role, content: [{ type: 'text', text: m.content }] });
  }

  if (out[out.length - 1]!.role !== 'user') {
    return { ok: false, error: 'The last message must have the role "user"' };
  }

  return { ok: true, value: { designId, messages: out } };
}
