// Feature: demo-protection. Unit tests for the protection configuration parser.
// **Validates: Requirements 1.1, 2.10, 2.11, 2.15, 3.9**
import { describe, expect, it } from 'vitest';
import { loadProtectionConfig, parsePositiveInt } from '../../src/protection/config.js';

describe('parsePositiveInt', () => {
  it('parses a positive whole number', () => {
    expect(parsePositiveInt('5', 9)).toBe(5);
  });

  it.each([undefined, '', '0', '-3', 'abc', '1.5', ' 7 '])(
    'returns the fallback for %j',
    (raw) => {
      expect(parsePositiveInt(raw, 9)).toBe(9);
    },
  );
});

describe('loadProtectionConfig defaults', () => {
  it('gives every default for an empty env', () => {
    const cfg = loadProtectionConfig({});
    expect(cfg.apiRatePerMinute).toBe(300);
    expect(cfg.chatRatePerHour).toBe(20);
    expect(cfg.chatDailyCap).toBe(200);
    expect(cfg.maxMessageChars).toBe(2000);
    expect(cfg.maxHistoryMessages).toBe(40);
    expect(cfg.maxTotalChars).toBe(20000);
    expect(cfg.trustedHops).toBe(1);
    expect(cfg.draftMaxAgeHours).toBe(24);
    expect(cfg.trustProxy).toBe(false);
    expect(cfg.demoSeed).toBe(false);
    expect(cfg.accessCode).toBeUndefined();
  });

  it('reads valid values and falls back on invalid ones', () => {
    const cfg = loadProtectionConfig({
      API_RATE_PER_MINUTE: '10',
      CHAT_RATE_PER_HOUR: '0',
      CHAT_DAILY_CAP: 'abc',
      CHAT_MAX_MESSAGE_CHARS: '500',
      CHAT_MAX_HISTORY_MESSAGES: '-1',
      CHAT_MAX_TOTAL_CHARS: '1.5',
      TRUST_PROXY_HOPS: '2',
    });
    expect(cfg.apiRatePerMinute).toBe(10);
    expect(cfg.chatRatePerHour).toBe(20);
    expect(cfg.chatDailyCap).toBe(200);
    expect(cfg.maxMessageChars).toBe(500);
    expect(cfg.maxHistoryMessages).toBe(40);
    expect(cfg.maxTotalChars).toBe(20000);
    expect(cfg.trustedHops).toBe(2);
  });
});

describe('loadProtectionConfig access code and flags', () => {
  it('reads a real access code', () => {
    expect(loadProtectionConfig({ DEMO_ACCESS_CODE: 'sesame' }).accessCode).toBe('sesame');
  });

  it.each(['', '   ', '\t\n'])('treats blank DEMO_ACCESS_CODE %j as not set', (code) => {
    expect(loadProtectionConfig({ DEMO_ACCESS_CODE: code }).accessCode).toBeUndefined();
  });

  it.each([
    ['true', true],
    ['TRUE', false],
    ['True', false],
    ['1', false],
    ['yes', false],
    [' true', false],
    ['', false],
  ])('TRUST_PROXY=%j gives %s', (raw, expected) => {
    expect(loadProtectionConfig({ TRUST_PROXY: raw }).trustProxy).toBe(expected);
  });

  it.each([
    ['true', true],
    ['TRUE', false],
    ['1', false],
    ['false', false],
    ['', false],
  ])('DEMO_SEED=%j gives %s', (raw, expected) => {
    expect(loadProtectionConfig({ DEMO_SEED: raw }).demoSeed).toBe(expected);
  });
});

describe('loadProtectionConfig draft max age', () => {
  it('accepts a fractional number of hours', () => {
    expect(loadProtectionConfig({ DEMO_DRAFT_MAX_AGE_HOURS: '0.5' }).draftMaxAgeHours).toBe(0.5);
  });

  it.each(['0', 'x'])('falls back to 24 for %j', (raw) => {
    expect(loadProtectionConfig({ DEMO_DRAFT_MAX_AGE_HOURS: raw }).draftMaxAgeHours).toBe(24);
  });
});
