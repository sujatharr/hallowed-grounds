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
