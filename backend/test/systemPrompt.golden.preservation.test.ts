/**
 * Preservation test (designer task 1.2). It READS the golden captured by
 * systemPrompt.golden.capture.test.ts and never writes it. Every numbered rule
 * present at capture time must stay byte-identical and in the same position;
 * later tasks may only append new rules after them.
 *
 * Feature: designer, task 1.2.
 * **Validates: Requirements 7.26, 9.8**
 */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildSystemPrompt } from '../src/claude/systemPrompt.js';

const GOLDEN_FILE = join(resolve(import.meta.dirname), 'golden', 'designer.systemPrompt.rules.golden.json');

describe('system prompt numbered rules match the golden', () => {
  it('every golden rule is byte-identical at the same position', () => {
    const golden: string[] = JSON.parse(readFileSync(GOLDEN_FILE, 'utf8'));
    const prompt = buildSystemPrompt({
      id: '00000000-0000-4000-8000-000000000000',
      name: 'Golden yard',
      northAngle: 0,
      hasPets: false,
    });
    const rules = prompt.split('\n').filter((line) => /^\d+\. /.test(line));
    expect(golden.length).toBeGreaterThan(0);
    expect(rules.length).toBeGreaterThanOrEqual(golden.length);
    golden.forEach((rule, i) => expect(rules[i], `rule ${i + 1}`).toBe(rule));
  });
});
