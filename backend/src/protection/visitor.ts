// Visitor key and hashing for demo protection. The key identifies a visitor for
// rate limits; only a salted hash of it may ever reach a log.

import { createHmac, randomBytes } from 'node:crypto';
import type { Context } from 'hono';
import type { ProtectionConfig } from './config.js';

// Created once per process, so hashes are stable within a run and differ between runs.
const processSalt = randomBytes(16);

interface NodeBindings {
  incoming?: { socket?: { remoteAddress?: string } };
}

function socketAddress(c: Context): string {
  const env = c.env as NodeBindings | undefined;
  return env?.incoming?.socket?.remoteAddress ?? 'unknown';
}

/**
 * The key that identifies a visitor. Without a trusted proxy it is the socket address.
 * With one, it is the entry `trustedHops` places from the end of X-Forwarded-For (the
 * part the client cannot control), or the socket address when there are too few entries.
 */
export function visitorKey(c: Context, cfg: ProtectionConfig): string {
  const socket = socketAddress(c);
  if (!cfg.trustProxy) return socket;
  const entries = (c.req.header('x-forwarded-for') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '');
  if (entries.length < cfg.trustedHops) return socket;
  return entries[entries.length - cfg.trustedHops];
}

/** HMAC-SHA256 of the key with a per-process random salt, as 12 hex characters. */
export function hashVisitor(key: string): string {
  return createHmac('sha256', processSalt).update(key).digest('hex').slice(0, 12);
}
