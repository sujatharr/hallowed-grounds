// Warnings panel: beds with sun hours, plant warnings, and loading / error / empty states.
import type { CheckResult } from '../api/types';
import { SkullMark } from './SkullMark';
import { warningToEffect } from './warningToEffect';
import { EFFECT_ALT_TEXT, EFFECT_GLYPH, EFFECT_NAME } from './effectInfo';
import './WarningsPanel.css';

export interface WarningsPanelProps {
  result: CheckResult | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

export function WarningsPanel({ result, loading, error, onRetry }: WarningsPanelProps) {
  let body;
  if (loading) {
    body = (
      <p className="warnings-panel__loading" role="status">
        Checking the design…
      </p>
    );
  } else if (error) {
    body = (
      <div className="warnings-panel__error" role="alert">
        <p>{error}</p>
        <button type="button" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  } else if (result) {
    const bedNames = new Map(result.beds.map((b) => [b.id, b.name]));
    body = (
      <>
        <section aria-labelledby="warnings-beds-heading">
          <h3 id="warnings-beds-heading" className="warnings-panel__subheading">
            Beds
          </h3>
          {result.beds.length === 0 ? (
            <p className="warnings-panel__muted">No beds yet.</p>
          ) : (
            <ul className="warnings-panel__list">
              {result.beds.map((bed) => (
                <li key={bed.id} className="warnings-panel__bed">
                  <span className="warnings-panel__bed-name">{bed.name}</span>
                  <span>
                    Summer {bed.summerHours.toFixed(1)} h, Winter {bed.winterHours.toFixed(1)} h
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-labelledby="warnings-list-heading">
          <h3 id="warnings-list-heading" className="warnings-panel__subheading">
            Warnings
          </h3>
          {result.warnings.length === 0 ? (
            <p className="warnings-panel__muted">No warnings found.</p>
          ) : (
            <ul className="warnings-panel__list">
              {result.warnings.map((w, i) => {
                const plantName = result.plants[w.plantId]?.commonName || w.plantId;
                const bedName = bedNames.get(w.bedId) ?? w.bedId;
                return (
                  <li key={`${w.placementId}-${w.kind}-${i}`} className="warnings-panel__warning">
                    <span className="warnings-panel__plant">{plantName}</span>
                    {' in '}
                    <span className="warnings-panel__bed-name">{bedName}</span>
                    {': '}
                    <span>{w.message}</span>
                    {' '}
                    <span
                      className="warnings-panel__effect"
                      data-effect={warningToEffect(w.kind)}
                      title={EFFECT_ALT_TEXT[warningToEffect(w.kind)]}
                    >
                      {warningToEffect(w.kind) === 'skull' ? (
                        <SkullMark variant="panel" />
                      ) : (
                        <span aria-hidden="true">{EFFECT_GLYPH[warningToEffect(w.kind)]}</span>
                      )}
                      <span>{EFFECT_NAME[warningToEffect(w.kind)]}</span>
                    </span>
                    {w.detail && <p className="warnings-panel__detail">{w.detail}</p>}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </>
    );
  } else {
    body = null;
  }

  return (
    <section className="warnings-panel" aria-label="Warnings">
      <h2 className="warnings-panel__heading">Warnings</h2>
      {body}
      <p className="warnings-panel__note">
        Sun hours are approximate and based on the state capital for the postcode.
      </p>
    </section>
  );
}
