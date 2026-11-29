// Requirements 23.2, 23.7.
// Pure detection of design-changing tool calls. No React, no network.
import type { ToolCallRecord } from '../api/types';

export const DESIGN_CHANGING_TOOLS = [
  'create_design',
  'add_bed',
  'add_structure',
  'place_plant',
  'remove_item',
  'set_pets',
] as const;

/** True iff at least one record has status 'ok' and a name in DESIGN_CHANGING_TOOLS. */
export function changedDesign(toolCalls: readonly ToolCallRecord[]): boolean {
  return toolCalls.some(
    (call) => call.status === 'ok' && (DESIGN_CHANGING_TOOLS as readonly string[]).includes(call.name),
  );
}
