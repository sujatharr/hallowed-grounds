// Groups identical warnings (same plant, bed and kind) for display only.
import type { Warning } from '../api/types';

export interface WarningGroup {
  /** The first warning of the group, in check_design order. Its message and detail are shown. */
  first: Warning;
  /** Number of warnings in the group, at least 1. */
  count: number;
}

export function groupWarnings(warnings: readonly Warning[]): WarningGroup[] {
  const byKey = new Map<string, WarningGroup>();
  const out: WarningGroup[] = [];
  for (const w of warnings) {
    const key = JSON.stringify([w.plantId, w.bedId, w.kind]);
    const existing = byKey.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      const group: WarningGroup = { first: w, count: 1 };
      byKey.set(key, group);
      out.push(group);
    }
  }
  return out;
}
