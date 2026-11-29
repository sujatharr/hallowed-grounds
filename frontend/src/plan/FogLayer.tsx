import { useReducedMotion } from './useReducedMotion';

export interface FogLayerProps {
  width: number;
  height: number;
}

// Wisp positions and sizes as fractions of the panel. Delays are negative so the wisps start out of step.
const WISPS = [
  { cx: 0.25, cy: 0.3, rx: 0.5, ry: 0.28, delay: '0s' },
  { cx: 0.7, cy: 0.55, rx: 0.55, ry: 0.3, delay: '-9s' },
  { cx: 0.4, cy: 0.85, rx: 0.5, ry: 0.25, delay: '-18s' },
];

/**
 * Faint fog drawn behind everything else in the Plan_View. It ignores pointer events and is hidden from
 * assistive technology. The drift animation lives in PlanView.css under `prefers-reduced-motion: no-preference`,
 * so with reduced motion the fog is a static layer without any code branch. `data-reduced-motion` only reports it.
 */
export function FogLayer({ width, height }: FogLayerProps) {
  const reduced = useReducedMotion();
  const w = width || 1;
  const h = height || 1;
  return (
    <g
      className="plan-view__fog"
      data-testid="fog-layer"
      data-reduced-motion={reduced ? 'true' : 'false'}
      aria-hidden="true"
      pointerEvents="none"
    >
      <defs>
        <radialGradient id="fog-gradient">
          <stop offset="0" className="plan-view__fog-stop plan-view__fog-stop--core" />
          <stop offset="1" className="plan-view__fog-stop plan-view__fog-stop--edge" />
        </radialGradient>
      </defs>
      {WISPS.map((wisp, i) => (
        <ellipse
          key={i}
          className="plan-view__fog-wisp"
          cx={wisp.cx * w}
          cy={wisp.cy * h}
          rx={wisp.rx * w}
          ry={wisp.ry * h}
          fill="url(#fog-gradient)"
          style={{ animationDelay: wisp.delay }}
        />
      ))}
    </g>
  );
}
