// Warnings panel: beds with sun hours, plant warnings, and loading / error / empty states.
import type { CheckResult } from '../api/types';
import { PanelHeader } from '../components/PanelHeader';
import { SkullMark } from './SkullMark';
import { warningToEffect } from './warningToEffect';
import { EFFECT_ALT_TEXT, EFFECT_GLYPH, EFFECT_NAME } from './effectInfo';
import { bedSunText } from './bedSunText';
import { groupWarnings } from './groupWarnings';
import './WarningsPanel.css';

export interface WarningsPanelProps {
  result: CheckResult | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  /** True while the body is shown. Defaults to open. */
  open?: boolean;
  onToggle?: () => void;
}

const NOOP = () => {};

export function WarningsPanel({ result, loading, error, onRetry, open = true, onToggle = NOOP }: WarningsPanelProps) {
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
                  <span>{bedSunText(bed)}</span>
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
              {groupWarnings(result.warnings).map(({ first: w, count }) => {
                const plantName = result.plants[w.plantId]?.commonName || w.plantId;
                const bedName = bedNames.get(w.bedId) ?? w.bedId;
                return (
                  <li key={`${w.plantId}|${w.bedId}|${w.kind}`} className="warnings-panel__warning">
                    <span className="warnings-panel__plant">{plantName}</span>
                    {' in '}
                    <span className="warnings-panel__bed-name">{bedName}</span>
                    {': '}
                    <span>{w.message}</span>
                    {count > 1 && <span className="warnings-panel__count"> × {count}</span>}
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
    <section className={open ? 'warnings-panel' : 'warnings-panel warnings-panel--collapsed'} aria-label="Warnings">
      <PanelHeader
        title="Warnings"
        bodyId="warnings-panel-body"
        open={open}
        onToggle={onToggle}
        count={result?.warnings.length ?? 0}
        headingClassName="warnings-panel__heading"
      />
      <div id="warnings-panel-body" className="warnings-panel__body" hidden={!open} inert={!open}>
        {body}
        <p className="warnings-panel__note">
          Sun hours are approximate and based on the state capital for the postcode.
        </p>
      </div>
    </section>
  );
}
