// Display-only filter. The server's check_design output is unchanged. Skulls, wilt fills, the
// Warnings_Panel entries and the 3D effects all come from the warnings, so removing the pet_toxic
// warnings removes them everywhere when the design has no pets.
import type { CheckResult } from '../api/types';

/** A copy of the result without its `pet_toxic` warnings. Returns the same object when there are none. */
export function withoutPetToxic(result: CheckResult): CheckResult {
  if (!result.warnings.some((w) => w.kind === 'pet_toxic')) return result;
  return { ...result, warnings: result.warnings.filter((w) => w.kind !== 'pet_toxic') };
}

/** What the plan, the warnings panel and the 3D view show: pet_toxic warnings only when Pets is on. */
export function petFilteredResult(result: CheckResult, hasPets: boolean | undefined): CheckResult;
export function petFilteredResult(result: CheckResult | null, hasPets: boolean | undefined): CheckResult | null;
export function petFilteredResult(result: CheckResult | null, hasPets: boolean | undefined): CheckResult | null {
  if (result === null) return null;
  return hasPets === true ? result : withoutPetToxic(result);
}
