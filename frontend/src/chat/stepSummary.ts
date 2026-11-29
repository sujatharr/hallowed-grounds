// Summary of the tool steps for one assistant reply. Pure, no React.
import type { ToolCallRecord } from '../api/types';

/** "1 step" for 1, "N steps" otherwise. */
export function stepCountText(count: number): string {
  return count === 1 ? '1 step' : `${count} steps`;
}

export interface StepSummaryInfo {
  text: string;
  lastFailed: boolean;
}

/** Null for an empty list. lastFailed is true only when the last step has status 'error'. */
export function summariseSteps(steps: readonly ToolCallRecord[]): StepSummaryInfo | null {
  if (steps.length === 0) return null;
  return {
    text: stepCountText(steps.length),
    lastFailed: steps[steps.length - 1].status === 'error',
  };
}
