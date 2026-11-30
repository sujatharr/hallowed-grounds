import { formatSunHours } from './format/sunHours.js';
import type { SunVerdict } from './plants/sunVerdict.js';

export const MAX_MESSAGE_LENGTH = 200;

/** Shortens `text` to at most `max` characters, ending with an ellipsis when cut. */
function truncate(text: string, max: number): string {
  if (max <= 0) return '';
  if (text.length <= max) return text;
  if (max === 1) return '\u2026';
  return text.slice(0, max - 1) + '\u2026';
}

/** Builds a message from a fixed prefix/suffix and a name that is truncated to fit the cap. */
function withName(prefix: string, name: string, suffix: string): string {
  const room = MAX_MESSAGE_LENGTH - prefix.length - suffix.length;
  return prefix + truncate(name, room) + suffix;
}

/** Edge index and distance lead the message, so truncation can never cut them. */
export function outsideLotWarning(edgeIndex: number, distance: number): string {
  const msg = `Bed extends outside the lot boundary by ${distance.toFixed(2)} m past lot edge ${edgeIndex}; bed not added.`;
  return msg.length <= MAX_MESSAGE_LENGTH ? msg : msg.slice(0, MAX_MESSAGE_LENGTH);
}

export function structureOverlapWarning(name: string): string {
  return withName('Bed overlaps structure "', name, '"; bed not added.');
}

export function bedOverlapWarning(name: string): string {
  return withName('Bed overlaps bed "', name, '"; bed not added.');
}

export function duplicateBedNameMessage(name: string): string {
  return withName('A bed named "', name, '" already exists in the Design; bed not added.');
}

export function outsideLotStructureWarning(edgeIndex: number, distance: number): string {
  const msg = `Structure extends outside the lot boundary by ${distance.toFixed(2)} m past lot edge ${edgeIndex}; structure not added.`;
  return msg.length <= MAX_MESSAGE_LENGTH ? msg : msg.slice(0, MAX_MESSAGE_LENGTH);
}

export function duplicateStructureNameMessage(name: string): string {
  return withName('A structure named "', name, '" already exists in the Design; structure not added.');
}

export function structureBedOverlapWarning(name: string): string {
  return withName('Structure overlaps bed "', name, '"; structure not added.');
}

export function structureObstacleOverlapWarning(name: string): string {
  return withName('Structure overlaps obstacle "', name, '"; structure not added.');
}

export function structureEnclosureOverlapWarning(name: string): string {
  return withName('Structure overlaps enclosure "', name, '"; structure not added.');
}

export function enclosureObstacleOverlapWarning(name: string): string {
  return withName('Enclosure overlaps obstacle "', name, '"; enclosure not added.');
}

export function enclosureEnclosureOverlapWarning(name: string): string {
  return withName('Enclosure overlaps enclosure "', name, '"; enclosure not added.');
}

export function enclosurePartialCoverWarning(name: string): string {
  return withName(
    'Enclosure partly covers bed "',
    name,
    '"; enclosure not added. It must fully cover the bed or not touch its interior.',
  );
}

export function bedPartialCoverByEnclosureWarning(name: string): string {
  return withName(
    'Bed partly overlaps enclosure "',
    name,
    '"; bed not added. A bed must sit fully inside it or fully outside it.',
  );
}

export function placePlantBedNotFoundMessage(bedId: string, bedIds: string[]): string {
  const suffix = '; plant not placed.';
  const prefix = 'No bed with bed_id "';
  const mid = `" exists in the Design. Bed ids: `;
  const room = MAX_MESSAGE_LENGTH - prefix.length - mid.length - suffix.length;
  const idRoom = Math.max(8, Math.floor(room / 2));
  const list = bedIds.length === 0 ? '(none)' : bedIds.join(', ');
  return prefix + truncate(bedId, idRoom) + mid + truncate(list, room - Math.min(bedId.length, idRoom)) + suffix;
}

export function placePlantNotFoundMessage(plantId: string): string {
  return withName('No plant with plant_id "', plantId, '" exists in the Catalogue; plant not placed.');
}

/** Overshoot leads the message after the bed name; the name is truncated to fit. */
export function plantOutsideBedMessage(bedName: string, overshoot: number): string {
  return withName('Plant circle extends outside bed "', bedName, `" by ${overshoot.toFixed(2)} m; plant not placed.`);
}

export function plantTooLargeForBedMessage(
  bedName: string,
  matureSpread: number,
  inscribedDiameter: number,
): string {
  return withName(
    'Plant matureSpread ' + matureSpread.toFixed(2) + ' m is too large for bed "',
    bedName,
    `" (largest inscribed circle ${inscribedDiameter.toFixed(2)} m); plant not placed.`,
  );
}

export function plantOverlapMessage(plantName: string, overlapFraction: number): string {
  return withName(
    'Plant overlaps plant "',
    plantName,
    `" by ${Math.round(overlapFraction * 100)}% (maximum 20%); plant not placed.`,
  );
}

/** A structure that overlaps a pool; the pool is named. */
export function structurePoolOverlapWarning(poolName: string): string {
  return withName('Structure overlaps pool "', poolName, '"; structure not added.');
}

/** A new pool that overlaps another structure; that structure is named. */
export function poolObstacleOverlapWarning(name: string): string {
  return withName('Pool overlaps structure "', name, '"; pool not added.');
}

export function fenceMustContainPoolWarning(poolName: string): string {
  return withName(
    'Pool fence must fully contain pool "',
    poolName,
    '" or not touch its interior; pool fence not added.',
  );
}

export function fenceCrossesBedWarning(bedName: string): string {
  return withName('Pool fence crosses bed "', bedName, '"; pool fence not added.');
}

export function fenceCrossesStructureWarning(name: string): string {
  return withName('Pool fence crosses structure "', name, '"; pool fence not added.');
}

export function structureCrossesFenceWarning(fenceName: string): string {
  return withName('Structure crosses pool fence "', fenceName, '"; structure not added.');
}

export function bedCrossesFenceWarning(fenceName: string): string {
  return withName('Bed crosses pool fence "', fenceName, '"; bed not added.');
}

export function gateOffFenceLineMessage(): string {
  return 'The pool fence gate must lie on the fence line (within 0.05 m); pool fence not added.';
}

export function treeOutsideLotMessage(): string {
  return 'Tree position is outside the lot boundary; tree not added.';
}

export function treeInsideStructureMessage(name: string): string {
  return withName('Tree position is inside structure "', name, '"; tree not added.');
}

export function duplicateTreeNameMessage(name: string): string {
  return withName('The name "', name, '" is already used by a tree; tree not added.');
}

export function areaOutsideLotMessage(): string {
  return 'Area is not fully inside the lot boundary; area not added.';
}

export function duplicateAreaNameMessage(name: string): string {
  return withName('The name "', name, '" is already used by an area; area not added.');
}

export function duplicateWindowNameMessage(name: string): string {
  return withName('The name "', name, '" is already used by a window; window not added.');
}

export function windowStructureNotFoundMessage(): string {
  return 'No structure with the given structure_id exists in the Design; window not added.';
}

export function windowNotOnHouseMessage(name: string): string {
  return withName('Structure "', name, '" is not a house; windows go on a house; window not added.');
}

export function windowNotOnWallMessage(houseName: string): string {
  return withName(
    'Window position must lie on a wall of house "',
    houseName,
    '" (within 0.05 m); window not added.',
  );
}

export function notALouvredRoofMessage(name: string): string {
  return withName('Structure "', name, '" is not a louvred roof; louvres not changed.');
}

export function bedNotFoundMessage(): string {
  return 'No bed with the given bed_id exists in the Design; edging not changed.';
}

export function keepItemNotFoundMessage(): string {
  return 'No bed, structure, tree or plant placement with the given item_id exists in the Design.';
}

export function itemKeptMessage(name: string): string {
  return withName('"', name, '" is marked keep and was not removed; use set_keep with keep false first.');
}

/**
 * A bed whose plants do not all fit in rows. Names the bed, states for each requested plant how
 * many fit, and suggests removing plants or enlarging the bed. A plant missing from `fits` counts as 0.
 */
export function fitShortfallMessage(
  bedName: string,
  requested: Record<string, number>,
  fits: Record<string, number>,
): string {
  const prefix = 'The plants in "';
  const mid = '" do not all fit. Fit: ';
  const suffix = '. Remove some plants or enlarge the bed.';
  const parts = Object.keys(requested)
    .sort()
    .map((id) => `${id} ${Math.min(fits[id] ?? 0, requested[id])} of ${requested[id]}`);
  const list = parts.join(', ') || 'none';
  // Keep the counts readable: the name gets at most 60 characters, the counts the rest.
  const name = truncate(bedName, 60);
  const room = MAX_MESSAGE_LENGTH - prefix.length - name.length - mid.length - suffix.length;
  return prefix + name + mid + truncate(list, room) + suffix;
}

/** One plant that would scorch or sulk in one bed of a layout. */
export interface SunMismatch {
  plantName: string;
  bedName: string;
  verdict: SunVerdict;
}

const NAME_MAX = 40;

function mismatchFull(e: SunMismatch): string {
  const plant = truncate(e.plantName, NAME_MAX);
  const bed = truncate(e.bedName, NAME_MAX);
  const hours = formatSunHours(e.verdict.hours);
  return e.verdict.kind === 'scorch'
    ? `${plant} in "${bed}" would scorch: ${hours} h of summer sun, over its ${e.verdict.limit} h limit.`
    : `${plant} in "${bed}" would sulk: only ${hours} h of sun, it needs ${e.verdict.need} h.`;
}

function mismatchShort(e: SunMismatch): string {
  const hours = formatSunHours(e.verdict.hours);
  return `${truncate(e.plantName, NAME_MAX)} in "${truncate(e.bedName, NAME_MAX)}" (${hours} h, ${e.verdict.kind})`;
}

/**
 * apply_layout rejected plants that would scorch or sulk. Names each plant, bed and the sun hours
 * (one decimal). The first entry is always written in full. More entries are shortened, and as many
 * as fit in 200 characters are listed, then "and N more". The advice sentence is dropped first.
 */
export function plantSunMismatchMessage(entries: SunMismatch[]): string {
  const prefix = 'Not applied: ';
  const advice = ' Pick plants with suggest_plants.';
  const first = mismatchFull(entries[0]!);
  if (entries.length === 1) {
    const withAdvice = prefix + first + advice;
    return withAdvice.length <= MAX_MESSAGE_LENGTH ? withAdvice : truncate(prefix + first, MAX_MESSAGE_LENGTH);
  }
  const reserve = ' and 999 more.'.length;
  const listed: string[] = [first];
  let text = prefix + first;
  for (let i = 1; i < entries.length; i++) {
    const item = mismatchShort(entries[i]!);
    const next = `${text}; ${item}`;
    const remaining = entries.length - (i + 1);
    const needs = remaining > 0 ? reserve : 0;
    if (next.length + needs > MAX_MESSAGE_LENGTH) break;
    listed.push(item);
    text = next;
  }
  const more = entries.length - listed.length;
  if (more > 0) return truncate(`${text}; and ${more} more.`, MAX_MESSAGE_LENGTH);
  const withAdvice = `${text}.${advice}`;
  return withAdvice.length <= MAX_MESSAGE_LENGTH ? withAdvice : truncate(`${text}.`, MAX_MESSAGE_LENGTH);
}

export function bedHoldsKeptPlantMessage(bedName: string, placementId: string): string {
  return withName(
    'Bed "',
    bedName,
    `" holds plant placement ${placementId}, which is marked keep; nothing was removed. Use set_keep with keep false first.`,
  );
}
