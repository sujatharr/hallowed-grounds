import type { ReactNode } from 'react';
import './PanelHeader.css';

export interface PanelHeaderProps {
  /** Visible heading text, also used for the toggle's accessible name. */
  title: string;
  /** Id of the panel body that the toggle controls (aria-controls). */
  bodyId: string;
  /** True while the panel body is shown (aria-expanded). */
  open: boolean;
  onToggle: () => void;
  /** Item_Count; shown beside the title, also while collapsed. Omitted when undefined. */
  count?: number;
  /** Id for the heading element, so a region can be labelled by it. */
  headingId?: string;
  /** Extra class for the heading element, so a panel keeps its own heading style. */
  headingClassName?: string;
  /** Heading level element to render. Defaults to h2. */
  as?: 'h2' | 'h3';
  /** Extra header content after the count. */
  children?: ReactNode;
}

/** Shared header for the collapsible panels: heading, optional Item_Count and the Panel_Toggle. */
export function PanelHeader({
  title,
  bodyId,
  open,
  onToggle,
  count,
  headingId,
  headingClassName,
  as: Heading = 'h2',
  children,
}: PanelHeaderProps) {
  return (
    <div className="panel-header">
      <Heading
        id={headingId}
        className={headingClassName ? `panel-header__title ${headingClassName}` : 'panel-header__title'}
      >
        {title}
      </Heading>
      {count !== undefined && (
        <span className="panel-header__count" data-testid="panel-item-count">
          {count}
        </span>
      )}
      {children}
      <button
        type="button"
        className="panel-toggle"
        aria-expanded={open}
        aria-controls={bodyId}
        aria-label={`Toggle ${title}`}
        onClick={onToggle}
      >
        <span className="panel-toggle__icon" aria-hidden="true">
          ▾
        </span>
      </button>
    </div>
  );
}
