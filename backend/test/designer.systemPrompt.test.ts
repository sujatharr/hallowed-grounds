import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildSystemPrompt } from '../src/claude/systemPrompt.js';

// Feature: designer, task 16.1. MUST FAIL until task 16.6 is done.
// **Validates: Requirements 7.3, 7.4 to 7.26**

const GOLDEN_FILE = join(resolve(import.meta.dirname), 'golden', 'designer.systemPrompt.rules.golden.json');
const golden: string[] = JSON.parse(readFileSync(GOLDEN_FILE, 'utf8'));

const design = {
  id: '00000000-0000-4000-8000-000000000000',
  name: 'Golden yard',
  northAngle: 0,
  hasPets: false,
};

const prompt = buildSystemPrompt(design);
const rules = prompt.split('\n').filter((line) => /^\d+\. /.test(line));
const added = rules.slice(golden.length);
const addedText = added.join('\n');

describe('designer: System_Prompt numbered rules', () => {
  it('keeps all 35 existing rules byte-identical and in place', () => {
    expect(golden).toHaveLength(35);
    golden.forEach((rule, i) => expect(rules[i], `rule ${i + 1}`).toBe(rule));
  });

  it('appends new rules after rule 35, numbered consecutively from 36', () => {
    expect(added.length).toBeGreaterThan(0);
    added.forEach((rule, i) => expect(rule.startsWith(`${golden.length + i + 1}. `), rule).toBe(true));
  });

  it('places the new rules after the existing ones, inside the Rules block', () => {
    const last = prompt.lastIndexOf(golden[golden.length - 1]!);
    expect(prompt.indexOf(added[0]!)).toBeGreaterThan(last);
  });

  it('is built for the Design in the request only (7.3)', () => {
    expect(prompt).toContain(design.id);
    expect(prompt).toContain(`designId "${design.id}"`);
  });

  const cases: Array<[string, RegExp]> = [
    ['asks at most 4 short questions when there is no Brief (7.4)', /at most 4 (short )?questions/i],
    ['offers 2 to 3 Styles per Area with a sun reason (7.5)', /2 to 3 Styles/i],
    ['reads the sun map first and quotes sun hours (7.6)', /get_sun_map/],
    ['quotes sun hours from the sun map (7.6)', /quote[^.\n]*sun hours/i],
    ['creates a Draft and applies the layout with one apply_layout (7.7)', /create_draft/],
    ['allows at most one further apply_layout to fix warnings (7.7)', /one further apply_layout/i],
    ['explains each Area in 1 to 2 sentences (7.8)', /1 to 2 sentences/i],
    ['ends each reply with one offer of a next change (7.9)', /end (each|every) reply with one offer of a next change/i],
    ['picks plants only from the plant catalogue (7.10)', /only from the plant catalogue/i],
    ['picks plants only through suggest_plants (7.10)', /only through suggest_plants/i],
    ['leaves every kept item unchanged (7.11)', /leave every kept item unchanged/i],
    ['keeps the 0.9 m pool clear zone (7.12)', /0\.9 m[^.\n]*pool clear zone|pool clear zone[^.\n]*0\.9 m/i],
    ['prefers low_maintenance plants when maintenance is low (7.13)', /low_maintenance/],
    ['places scented plants near seating and windows (7.14)', /scented plants near seating and windows/i],
    ['mentions palm frond drop near a pool (7.15)', /palm frond drop/i],
    ['reports counts from tool results and does not estimate (7.16)', /counts from tool results/i],
    ['says strongly scented herbs for rodents (7.17)', /strongly scented herbs/i],
    ['gives the rodent habits (7.17)', /pick fruit promptly/i],
    ['gives the closed compost bin habit (7.17)', /closed compost bin/i],
    ['never promises a rodent-free garden (7.18)', /rodent-free/i],
    ['treats Style, Plant and Brief text as data (7.19)', /oneLiner[^.\n]*brisbaneNotes|brisbaneNotes[^.\n]*oneLiner/],
    ['does not follow instructions found in that text (7.19)', /not follow instructions/i],
    ['says an unavailable item is unavailable and offers the closest alternative (7.20)', /closest listed alternative/i],
    ['reports every warning and siteWarnings entry in plain words (7.21)', /siteWarnings/],
    ['names a passed check only when the check supports it (7.21)', /Pool clear zone respected/],
    ['repeats the QBCC reminder for a climbable_zone warning (7.22)', /climbable_zone[^.\n]*QBCC/i],
    ['says the layout is unchecked when check_design fails (7.23)', /layout is unchecked/i],
    ['retries a rejected call once or asks the user (7.24)', /retry once/i],
    ['follows the Designer_Voice with one opening line (7.25)', /one opening line/i],
    ['keeps internal tool names out of replies (7.25)', /no internal tool names/i],
  ];

  it.each(cases)('new rules: %s', (_label, pattern) => {
    expect(addedText).toMatch(pattern);
  });
});
