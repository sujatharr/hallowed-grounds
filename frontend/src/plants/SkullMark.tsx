import type { CSSProperties } from 'react';
import './SkullMark.css';

export const SKULL_LABEL = 'toxic to pets';

export interface SkullMarkProps {
  /** 'plan' for use inside the plan's SVG, 'panel' for inline in HTML. */
  variant?: 'plan' | 'panel';
  /** Plan variant only: top-left position in the parent SVG's user units. */
  x?: number;
  y?: number;
  /**
   * Side length in user units. Panel variant: overrides --skull-size-panel.
   * Plan variant: the caller passes the value of --skull-size; defaults to 18.
   */
  size?: number;
}

/** Default plan size, matching --skull-size in theme.css. */
const PLAN_DEFAULT_SIZE = 18;

/** Inline SVG skull with the text alternative "toxic to pets". Colours and size come from theme variables. */
export function SkullMark({ variant = 'panel', x, y, size }: SkullMarkProps) {
  // A nested <svg> inside the plan SVG must get width and height as attributes.
  // Chrome ignores CSS width/height on nested <svg> and falls back to 100% of the
  // plan panel, which drew a panel-sized skull (the dark-red arc) off the lot.
  const geometry =
    variant === 'plan'
      ? { x, y, width: size ?? PLAN_DEFAULT_SIZE, height: size ?? PLAN_DEFAULT_SIZE }
      : {};
  const style: CSSProperties | undefined =
    variant === 'panel' && size !== undefined ? { width: size, height: size } : undefined;
  return (
    <svg
      className={`skull-mark skull-mark--${variant}`}
      role="img"
      aria-label={SKULL_LABEL}
      viewBox="0 0 16 16"
      style={style}
      {...geometry}
    >
      <title>{SKULL_LABEL}</title>
      <path
        className="skull-mark__shape"
        d="M8 1.5C4.6 1.5 2.5 3.9 2.5 7c0 1.9.8 3.1 2 3.9V13.5h7V10.9c1.2-.8 2-2 2-3.9 0-3.1-2.1-5.5-5.5-5.5z"
      />
      <circle className="skull-mark__hole" cx="5.7" cy="7.2" r="1.5" />
      <circle className="skull-mark__hole" cx="10.3" cy="7.2" r="1.5" />
      <path className="skull-mark__hole" d="M8 9l-.9 1.8h1.8z" />
      <path className="skull-mark__shape" d="M6.5 13.5v-1.7M8 13.5v-1.7M9.5 13.5v-1.7" />
    </svg>
  );
}
