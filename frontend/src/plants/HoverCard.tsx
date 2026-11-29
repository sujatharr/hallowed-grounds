import { useLayoutEffect, useRef, useState } from 'react';
import { useReducedMotion } from '../plan/useReducedMotion';
import type { Effect } from './warningToEffect';
import './HoverCard.css';

export interface HoverCardProps {
  /** Element id, the target of the plant's aria-describedby. */
  id: string;
  /** Common name, or the plantId when the Check_Result has no entry for the plant. */
  name: string;
  botanicalName?: string;
  /** Spread in metres. */
  spread: number;
  warnings: { effect: Effect; glyph: string; name: string; message: string }[];
  /** Plant position in plan-panel pixels. */
  anchor: { x: number; y: number };
  /** Size of the plan panel in pixels. */
  panelBounds: { width: number; height: number };
}

/** Distance in pixels between the anchor and the card. */
const OFFSET_PX = 12;
/** Size used for the first placement, before the card has been measured. */
const FALLBACK_SIZE = { width: 220, height: 96 };

/**
 * Top-left of a card of `size` placed beside `anchor`, moved so the card lies fully inside `bounds`.
 * A card larger than the panel is pinned to the top-left corner.
 */
export function clampCardPosition(
  anchor: { x: number; y: number },
  size: { width: number; height: number },
  bounds: { width: number; height: number },
): { left: number; top: number } {
  const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), Math.max(0, max));
  const rawLeft = Number.isFinite(anchor.x) ? anchor.x + OFFSET_PX : 0;
  const rawTop = Number.isFinite(anchor.y) ? anchor.y + OFFSET_PX : 0;
  return {
    left: clamp(rawLeft, bounds.width - size.width),
    top: clamp(rawTop, bounds.height - size.height),
  };
}

function formatMetres(value: number): string {
  return Number.isFinite(value) ? `${Math.round(value * 100) / 100} m` : '';
}

export function HoverCard({ id, name, botanicalName, spread, warnings, anchor, panelBounds }: HoverCardProps) {
  const reducedMotion = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(FALLBACK_SIZE);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const width = el.offsetWidth;
    const height = el.offsetHeight;
    // jsdom reports 0; keep the estimate then.
    if (width > 0 && height > 0) {
      setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    }
  });

  const { left, top } = clampCardPosition(anchor, size, panelBounds);
  const spreadText = formatMetres(spread);

  return (
    <div
      ref={ref}
      id={id}
      role="tooltip"
      className={`hover-card${reducedMotion ? '' : ' hover-card--animated'}`}
      data-testid="hover-card"
      style={{ left, top }}
    >
      <div className="hover-card__name">{name}</div>
      {botanicalName && <div className="hover-card__botanical">{botanicalName}</div>}
      {spreadText && <div className="hover-card__spread">Spread {spreadText}</div>}
      {warnings.length > 0 && (
        <ul className="hover-card__warnings" data-testid="hover-card-warnings">
          {warnings.map((w, i) => (
            <li key={i} className="hover-card__warning" data-effect={w.effect}>
              <span className="hover-card__glyph" aria-hidden="true">
                {w.glyph}
              </span>
              <span className="hover-card__effect-name">{w.name}</span>
              <span className="hover-card__message">{w.message}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
