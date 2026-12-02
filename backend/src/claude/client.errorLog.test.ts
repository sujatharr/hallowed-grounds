// A failing Claude call writes exactly one WARN line with status, type and message, and no secrets.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnthropicClaudeClient, type AnthropicLike } from './client.js';
import { ClaudeClientError } from './types.js';

const API_KEY = 'sk-ant-api03-SECRETSECRETSECRET';
const USER_TEXT = 'my private question about roses';
const params = {
  system: 'sys',
  messages: [{ role: 'user' as const, content: [{ type: 'text' as const, text: USER_TEXT }] }],
  tools: [],
};

function failingClient(err: unknown) {
  const sdk: AnthropicLike = {
    messages: {
      create: vi.fn(async () => {
        throw err;
      }),
    },
  };
  return new AnthropicClaudeClient({ apiKey: API_KEY, model: 'm', sdk });
}

function apiError(status: number, type: string, message: string): Error {
  const e = new Error(`${status} ${JSON.stringify({ type: 'error', error: { type, message } })}`);
  e.name = 'BadRequestError';
  Object.assign(e, { status, error: { type: 'error', error: { type, message } } });
  return e;
}

function captureStderr() {
  const lines: string[] = [];
  const spy = vi.spyOn(process.stderr, 'write').mockImplementation(((chunk: string | Uint8Array) => {
    lines.push(String(chunk));
    return true;
  }) as typeof process.stderr.write);
  return { lines, spy };
}

afterEach(() => vi.restoreAllMocks());

describe('AnthropicClaudeClient error logging', () => {
  it('writes exactly one WARN line with status, type and message', async () => {
    const { lines } = captureStderr();
    await expect(
      failingClient(apiError(400, 'invalid_request_error', 'tools.3.custom.input_schema: bad schema')).send(params),
    ).rejects.toThrow('Claude request failed: BadRequestError (status 400)');
    const warns = lines.filter((l) => l.includes(' WARN '));
    expect(warns).toHaveLength(1);
    expect(warns[0]).toContain('status=400');
    expect(warns[0]).toContain('type=invalid_request_error');
    expect(warns[0]).toContain('tools.3.custom.input_schema: bad schema');
    expect(lines.filter((l) => l.includes('claude_request_failed'))).toHaveLength(1);
  });

  it('cuts the message to 300 characters and keeps it on one line', async () => {
    const { lines } = captureStderr();
    const long = `line one\nline two ${'x'.repeat(1000)}`;
    await expect(failingClient(apiError(400, 'invalid_request_error', long)).send(params)).rejects.toBeInstanceOf(
      ClaudeClientError,
    );
    expect(lines).toHaveLength(1);
    expect(lines[0].trimEnd().split('\n')).toHaveLength(1);
    const m = /message=(".*")$/.exec(lines[0].trimEnd());
    expect(m).not.toBeNull();
    expect((JSON.parse(m![1]) as string).length).toBe(300);
  });

  it('never logs the API key or the user message, and does not leak them in the thrown error', async () => {
    const { lines } = captureStderr();
    const err = apiError(401, 'authentication_error', `invalid x-api-key ${API_KEY}`);
    const thrown = await failingClient(err)
      .send(params)
      .catch((e: unknown) => e as Error);
    const out = lines.join('');
    expect(out).not.toContain(API_KEY);
    expect(out).not.toContain('SECRETSECRET');
    expect(out).not.toContain(USER_TEXT);
    expect(out).toContain('status=401');
    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).message).not.toContain(API_KEY);  });

  it('logs status=none and the error name for a non-HTTP failure', async () => {
    const { lines } = captureStderr();
    const e = new Error('connect ECONNREFUSED');
    e.name = 'APIConnectionError';
    await expect(failingClient(e).send(params)).rejects.toThrow('Claude request failed: APIConnectionError');
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('status=none');
    expect(lines[0]).toContain('type=APIConnectionError');
  });
});
