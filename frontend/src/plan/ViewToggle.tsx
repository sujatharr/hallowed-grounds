// The 2D / 3D pill pair. Shared by the plan's pill row and the 3D view's pill row.
// Each button exposes its state with aria-pressed and is a native button, so Tab, Enter and Space work.

export type ViewMode = '2d' | '3d';

export interface ViewToggleProps {
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  /** Class of each pill button. Defaults to the plan's zoom pill style. */
  buttonClassName?: string;
}

export function ViewToggle({ viewMode, onViewModeChange, buttonClassName = 'plan-view__zoom-button' }: ViewToggleProps) {
  return (
    <div role="group" aria-label="View" data-testid="view-toggle" style={{ display: 'contents' }}>
      <button
        type="button"
        className={buttonClassName}
        aria-pressed={viewMode === '2d'}
        onClick={() => onViewModeChange('2d')}
      >
        2D
      </button>
      <button
        type="button"
        className={buttonClassName}
        aria-pressed={viewMode === '3d'}
        onClick={() => onViewModeChange('3d')}
      >
        3D
      </button>
    </div>
  );
}
