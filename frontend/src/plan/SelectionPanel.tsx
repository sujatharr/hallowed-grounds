import type { Ref } from 'react';

export interface SelectionPanelProps {
  name: string;
  /** Size text from selectionSizeText.ts. */
  size: string;
  /** When given, the panel shows a "Remove" button. */
  onRemove?: () => void;
  /** Disables "Remove" while a removal request is in flight. */
  removeDisabled?: boolean;
  /** Ref to the panel element; the confirm dialog returns focus here. */
  panelRef?: Ref<HTMLDivElement>;
}

/** Name and size of the selected item, with a Remove button. */
export function SelectionPanel({ name, size, onRemove, removeDisabled = false, panelRef }: SelectionPanelProps) {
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
      {onRemove && (
        <button type="button" className="plan-view__selection-remove" disabled={removeDisabled} onClick={onRemove}>
          Remove
        </button>
      )}
    </div>
  );
}
