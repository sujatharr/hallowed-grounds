import type { Warning, WarningKind } from '../api/types';
import { warningToEffect } from './warningToEffect';

/** Tooltip text for a placement: every warning's message, followed by its detail when present. */
export function warningTooltipText(warnings: readonly Pick<Warning, 'message' | 'detail'>[]): string {
  return warnings
    .map((w) => (w.detail ? `${w.message} ${w.detail}` : w.message))
    .join('\n');
}

/** True when any warning on the placement has the `eyes` effect. */
export function hasEyes(warnings: readonly { kind: WarningKind }[]): boolean {
  return warnings.some((w) => warningToEffect(w.kind) === 'eyes');
}
