import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { mcpToolsToClaudeTools } from '../src/mcp/toolConversion.js';
import type { McpToolDef } from '../src/mcp/types.js';

type Kind = 'valid' | 'noName' | 'noSchema' | 'notAllowed';

const schemaArb = fc.jsonValue().map((v) => (v === null ? {} : v));
const kindArb = fc.constantFrom<Kind>('valid', 'noName', 'noSchema', 'notAllowed');

interface Spec {
  kind: Kind;
  name: string;
  description: string | undefined;
  schema: unknown;
  missingSchemaAsNull: boolean;
  allowed: boolean;
}

const specArb: fc.Arbitrary<Spec[]> = fc
  .uniqueArray(fc.stringMatching(/^[a-z][a-z0-9_]{0,11}$/), { minLength: 0, maxLength: 128 })
  .chain((names) =>
    fc.tuple(
      ...names.map((name) =>
        fc.record({
          kind: kindArb,
          name: fc.constant(name),
          description: fc.option(fc.string(), { nil: undefined }),
          schema: schemaArb,
          missingSchemaAsNull: fc.boolean(),
          allowed: fc.boolean(),
        }),
      ),
    ),
  ) as fc.Arbitrary<Spec[]>;

describe('Property 6: Tool conversion preserves valid tools and excludes invalid ones', () => {
  // Feature: groundskeeper-backend, Property 6: Tool conversion preserves valid tools and excludes invalid ones
  // **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.6**
  it('keeps valid allowlisted tools in order, reports invalid ones, silently drops the rest', () => {
    fc.assert(
      fc.property(specArb, fc.array(fc.stringMatching(/^[a-z][a-z0-9_]{0,11}$/), { maxLength: 5 }), (specs, extra) => {
        const allowlist = new Set<string>(extra.filter((n) => !specs.some((s) => s.name === n)));
        const input: unknown[] = [];
        const expected: Array<{ name: string; description: string; input_schema: unknown }> = [];
        const invalidIndexes: number[] = [];
        let notAllowed = 0;

        specs.forEach((s, i) => {
          // Names not in the allowlist must really be absent from it.
          const inList = s.kind !== 'notAllowed';
          if (inList) allowlist.add(s.name);
          const tool: Record<string, unknown> = {};
          if (s.kind !== 'noName') tool.name = s.name;
          if (s.description !== undefined) tool.description = s.description;
          if (s.kind === 'noSchema') {
            if (s.missingSchemaAsNull) tool.inputSchema = null;
          } else {
            tool.inputSchema = s.schema;
          }
          input.push(tool);

          if (s.kind === 'valid') {
            expected.push({
              name: s.name,
              description: s.description ?? '',
              input_schema: s.schema,
            });
          } else if (s.kind === 'notAllowed') {
            notAllowed++;
          } else {
            invalidIndexes.push(i);
          }
        });

        const snapshot = structuredClone(input);
        const { tools, errors } = mcpToolsToClaudeTools(input as McpToolDef[], [...allowlist]);

        // 4.1, 4.3, 4.4: exact entries, same order, deeply equal name/schema, "" default description
        expect(tools).toEqual(expected);
        expect(tools.length).toBe(new Set(tools.map((t) => t.name)).size); // 4.2: none duplicated
        // 4.5: one error per invalid tool, identifying it
        expect(errors.length).toBe(invalidIndexes.length);
        invalidIndexes.forEach((idx, k) => {
          const s = specs[idx];
          const id = s.kind === 'noName' ? `index ${idx}` : `"${s.name}"`;
          expect(errors[k]).toContain(id);
        });
        // 4.6: non-allowlisted tools never converted, and produce no error (counted above)
        for (const t of tools) expect(allowlist.has(t.name)).toBe(true);
        expect(tools.length + invalidIndexes.length + notAllowed).toBe(input.length);
        // Input is not mutated
        expect(input).toEqual(snapshot);
      }),
      { numRuns: 100 },
    );
  });
});
