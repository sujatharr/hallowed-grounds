import type { Design } from '../api/types';

export interface LouvrePillsProps {
  design: Design | null;
  onSetLouvres?: (structureId: string, state: 'open' | 'closed') => void;
  /** Ids of louvred roofs whose request is in flight. */
  louvreBusy?: ReadonlySet<string>;
  /** Plain error message from the last failed louvre request. */
  louvreError?: string | null;
  /** Class names, so the 3D pill row can reuse its own pill style. The defaults are the 2D classes. */
  className?: string;
  pillClassName?: string;
}

/** One toggle pill per louvred roof. Shown only when the design has a louvred roof or a louvre error. */
export function LouvrePills({
  design,
  onSetLouvres,
  louvreBusy,
  louvreError = null,
  className = 'plan-view__louvres',
  pillClassName = 'plan-view__louvre-pill',
}: LouvrePillsProps) {
  const roofs = design?.structures.filter((s) => s.type === 'louvred_roof') ?? [];
  if (roofs.length === 0 && !louvreError) return null;
  return (
    <div className={className} data-testid="louvre-pills">
      {roofs.map((s) => {
        const closed = s.louvreState === 'closed';
        const next = closed ? 'open' : 'closed';
        return (
          <button
            key={s.id}
            type="button"
            className={pillClassName}
            data-testid="louvre-pill"
            aria-pressed={closed}
            aria-label={`${s.name} is ${closed ? 'closed' : 'open'}. ${closed ? 'Open' : 'Close'} it`}
            disabled={louvreBusy?.has(s.id) ?? false}
            onClick={() => onSetLouvres?.(s.id, next)}
          >
            {s.name}: {closed ? 'Open' : 'Close'}
          </button>
        );
      })}
      {louvreError && (
        <p className="plan-view__edit-error" role="alert">
          {louvreError}
        </p>
      )}
    </div>
  );
}
