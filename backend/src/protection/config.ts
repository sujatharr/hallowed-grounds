// Demo protection configuration. Pure: reads a merged env object and returns
// a ProtectionConfig. It does not touch loadConfig in ../config.ts.

export interface ProtectionConfig {
  accessCode?: string; // undefined = Dev_Mode
  trustProxy: boolean; // TRUST_PROXY === 'true'
  trustedHops: number; // TRUST_PROXY_HOPS, default 1
  apiRatePerMinute: number; // API_RATE_PER_MINUTE, default 300
  chatRatePerHour: number; // CHAT_RATE_PER_HOUR, default 20
  chatDailyCap: number; // CHAT_DAILY_CAP, default 200
  maxMessageChars: number; // CHAT_MAX_MESSAGE_CHARS, default 2000
  maxHistoryMessages: number; // CHAT_MAX_HISTORY_MESSAGES, default 40
  maxTotalChars: number; // CHAT_MAX_TOTAL_CHARS, default 20000
  demoSeed: boolean; // DEMO_SEED === 'true'
  draftMaxAgeHours: number; // DEMO_DRAFT_MAX_AGE_HOURS, default 24
}

/** A positive whole number (`^\d+$`, value >= 1), otherwise the fallback. */
export function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined || !/^\d+$/.test(raw)) return fallback;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= 1 ? n : fallback;
}

/** A positive decimal number such as `0.5` or `24`, otherwise the fallback. */
export function parsePositiveNumber(raw: string | undefined, fallback: number): number {
  if (raw === undefined || !/^(\d+(\.\d*)?|\.\d+)$/.test(raw)) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function loadProtectionConfig(env: Record<string, string | undefined>): ProtectionConfig {
  const rawCode = env.DEMO_ACCESS_CODE;
  const accessCode = rawCode !== undefined && rawCode.trim() !== '' ? rawCode : undefined;
  return {
    accessCode,
    trustProxy: env.TRUST_PROXY === 'true',
    trustedHops: parsePositiveInt(env.TRUST_PROXY_HOPS, 1),
    apiRatePerMinute: parsePositiveInt(env.API_RATE_PER_MINUTE, 300),
    chatRatePerHour: parsePositiveInt(env.CHAT_RATE_PER_HOUR, 20),
    chatDailyCap: parsePositiveInt(env.CHAT_DAILY_CAP, 200),
    maxMessageChars: parsePositiveInt(env.CHAT_MAX_MESSAGE_CHARS, 2000),
    maxHistoryMessages: parsePositiveInt(env.CHAT_MAX_HISTORY_MESSAGES, 40),
    maxTotalChars: parsePositiveInt(env.CHAT_MAX_TOTAL_CHARS, 20000),
    demoSeed: env.DEMO_SEED === 'true',
    draftMaxAgeHours: parsePositiveNumber(env.DEMO_DRAFT_MAX_AGE_HOURS, 24),
  };
}

/**
 * Returns an error message when NODE_ENV is 'production' and no access code is
 * set, otherwise undefined. Names the variable, never a value. Pure.
 */
export function assertProductionProtected(
  env: Record<string, string | undefined>,
  config: ProtectionConfig,
): string | undefined {
  if (env.NODE_ENV === 'production' && config.accessCode === undefined) {
    return 'DEMO_ACCESS_CODE is required when NODE_ENV=production';
  }
  return undefined;
}
