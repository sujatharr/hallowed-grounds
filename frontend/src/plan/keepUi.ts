/** What the selection panel shows for an item that may be kept. Pure, no React. */
export interface KeepUi {
  kept: boolean;
  /** True when Remove must not send a request. */
  removeBlocked: boolean;
}

export function keepUi(item: { keep?: boolean } | null | undefined): KeepUi {
  const kept = item?.keep === true;
  return { kept, removeBlocked: kept };
}

/** Shown when Remove is pressed on a kept item. */
export function keptRemoveMessage(name: string): string {
  return `${name} is kept, so it cannot be removed. Stop keeping it first.`;
}
