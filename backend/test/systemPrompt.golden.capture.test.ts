/**
 * Goldens are captured ONCE from the unmodified code and are NEVER regenerated.
 * The golden file is written only if it does not exist yet; if it exists this
 * test does nothing. Do not delete it to "refresh" it. The preservation test
 * (task 1.2) compares every numbered rule against this file byte for byte.
 *
 * The golden holds the text of every numbered rule in buildSystemPrompt, for a
 * fixed design id, as a JSON array of strings in rule order.
 *
 * Feature: designer, task 1.1.
 * **Validates: Requirements 7.26, 9.8**
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildSystemPrompt } from '../src/claude/systemPrompt.js';

const GOLDEN_DIR = join(resolve(import.meta.dirname), 'golden');
const GOLDEN_FILE = join(GOLDEN_DIR, 'designer.systemPrompt.rules.golden.json');

describe('system prompt rules golden capture (unmodified code, write-once)', () => {
  it('writes the numbered rules only if the golden does not exist', () => {
    if (!existsSync(GOLDEN_FILE)) {
      const prompt = buildSystemPrompt({
        id: '00000000-0000-4000-8000-000000000000',
        name: 'Golden yard',
        northAngle: 0,
        hasPets: false,
      });
      const rules = prompt.split('\n').filter((line) => /^\d+\. /.test(line));
      expect(rules.length).toBeGreaterThan(0);
      mkdirSync(GOLDEN_DIR, { recursive: true });
      writeFileSync(GOLDEN_FILE, `${JSON.stringify(rules, null, 2)}\n`, { flag: 'wx' });
    }
    expect(existsSync(GOLDEN_FILE)).toBe(true);
  });
});
