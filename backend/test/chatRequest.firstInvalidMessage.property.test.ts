import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { MAX_CONTENT_LENGTH, validateChatRequest } from '../src/validation/chatRequest.js';

// Feature: groundskeeper-backend, Property 15: The first invalid Message is identified by index
// **Validates: Requirements 6.4**

const validRole = fc.constantFrom('user', 'assistant');
const validMessage = fc.record({
  role: validRole,
  content: fc.string({ minLength: 1, maxLength: 50 }),
});

const invalidMessage: fc.Arbitrary<unknown> = fc.oneof(
  // non-object
  fc.constant(null),
  fc.boolean(),
  fc.integer(),
  fc.string(),
  fc.array(fc.string(), { maxLength: 3 }),
  // bad role
  fc.record({
    role: fc.oneof(
      fc.string().filter((s) => s !== 'user' && s !== 'assistant'),
      fc.integer(),
      fc.constant(null),
    ),
    content: fc.string({ minLength: 1, maxLength: 50 }),
  }),
  // content empty, too long, or not a string
  fc.record({ role: validRole, content: fc.constant('') }),
  fc.record({ role: validRole, content: fc.constant('x'.repeat(MAX_CONTENT_LENGTH + 1)) }),
  fc.record({
    role: validRole,
    content: fc.oneof(fc.integer(), fc.constant(null), fc.array(fc.string(), { maxLength: 2 })),
  }),
);

const finalUser = { role: 'user', content: 'final' };

// prefix (0..40 valid), the first invalid, 0..3 later items (valid or invalid), then a valid user message.
const scenario = fc.record({
  prefix: fc.array(validMessage, { minLength: 0, maxLength: 40 }),
  first: invalidMessage,
  later: fc.array(fc.oneof(validMessage, invalidMessage), { minLength: 0, maxLength: 3 }),
});

describe('Feature: groundskeeper-backend, Property 15: The first invalid Message is identified by index', () => {
  it('names the zero-based index of the first invalid message', () => {
    fc.assert(
      fc.property(scenario, ({ prefix, first, later }) => {
        const i = prefix.length;
        const messages: unknown[] = [...prefix, first, ...later, finalUser];

        const result = validateChatRequest({ designId: 'design-1', messages });

        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.error).toContain(`messages[${i}]`);
      }),
      { numRuns: 100 },
    );
  });
});
