import type { Ref } from 'react';

export interface SelectionPanelProps {
  name: string;
  /** Size text from selectionSizeText.ts. */
  size: string;
  /** When given, the panel shows a "Remove" button. */
  onRemove?: () => void;
  /** Disables "Remove" while a removal request is in flight. */
  removeDisabled?: boolean;
  /** When given, the panel shows a "Tidy bed" button (beds only). */
  onTidy?: () => void;
  /** Disables "Tidy bed" (no plants, or an edit in flight). */
  tidyDisabled?: boolean;
  /** Ref to the panel element; the confirm dialog returns focus here. */
  panelRef?: Ref<HTMLDivElement>;
  /** True when the item is kept. The panel then says "Kept". */
  kept?: boolean;
  /** When given and the item is kept, the panel shows a "Stop keeping" button. */
  onStopKeeping?: () => void;
  /** Disables "Stop keeping" while an edit is in flight. */
  stopKeepingDisabled?: boolean;
  /** Shown as an alert when Remove was pressed on a kept item. */
  removeMessage?: string | null;
}

/** Name and size of the selected item, with a Remove button. */
export function SelectionPanel({
  name,
  size,
  onRemove,
  removeDisabled = false,
  onTidy,
  tidyDisabled = false,
  panelRef,
  kept = false,
  onStopKeeping,
  stopKeepingDisabled = false,
  removeMessage = null,
}: SelectionPanelProps) {
  return (
    <div
      ref={panelRef}
      tabIndex={-1}
      className="plan-view__selection-panel"
      data-testid="selection-panel"
      role="region"
      aria-label="Selected item"
    >
      <div className="plan-view__selection-name">{name}</div>
      <div className="plan-view__selection-size">{size}</div>
      {kept && (
        <div className="plan-view__selection-kept" data-testid="selection-kept">
          Kept
        </div>
      )}
      {onTidy && (
        <button type="button" className="plan-view__selection-tidy" disabled={tidyDisabled} onClick={onTidy}>
          Tidy bed
        </button>
      )}
      {onRemove && (
        <button type="button" className="plan-view__selection-remove" disabled={removeDisabled} onClick={onRemove}>
          Remove
        </button>
      )}
      {kept && onStopKeeping && (
        <button
          type="button"
          className="plan-view__selection-stop-keeping"
          disabled={stopKeepingDisabled}
          onClick={onStopKeeping}
        >
          Stop keeping
        </button>
      )}
      {removeMessage && (
        <p className="plan-view__edit-error" role="alert">
          {removeMessage}
        </p>
      )}
    </div>
  );
}
