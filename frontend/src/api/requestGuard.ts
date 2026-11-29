/** Identifies one request: the design it was issued for and its Request_Sequence for that request kind. */
export interface RequestTag {
  designId: string;
  sequence: number;
}

/**
 * Design_Id_Guard. True only when both the design id and the request sequence
 * match the latest issued for that request kind.
 */
export function isFreshResponse(response: RequestTag, latest: RequestTag): boolean {
  return response.designId === latest.designId && response.sequence === latest.sequence;
}
