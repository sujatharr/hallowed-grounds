import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Bed, Design, Point } from '../api/types';
import { createPlanTransform, type BoundingBox, type PanelSize } from './transform';
import { pickScaleBarLength } from './scaleBar';
import './PlanView.css';

export interface PlanViewProps {
  design: Design | null;
}

const NO_DESIGN_LABEL = 'Plan view: no design loaded';
const NO_DESIGN_MESSAGE = 'Choose or create a design to see its plan.';
const FALLBACK_MARGIN_PX = 24;
const COMPASS_LENGTH_PX = 28;

/** Reads --plan-margin from the theme (e.g. "24px"); falls back to a small constant. */
function readMargin(): number {
  if (typeof document === 'undefined') return FALLBACK_MARGIN_PX;
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--plan-margin');
  const n = parseFloat(raw);
  return Number.isFinite(n) && n >= 0 ? n : FALLBACK_MARGIN_PX;
}

function boundingBox(points: Point[]): BoundingBox | null {
  if (points.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, width: maxX - minX, height: maxY - minY };
}

function toPointsAttr(points: Point[], toScreen: (p: Point) => [number, number]): string {
  return points
    .map((p) => toScreen(p))
    .map(([x, y]) => `${x},${y}`)
    .join(' ');
}

function bedLabelPosition(bed: Bed, toScreen: (p: Point) => [number, number]): [number, number] {
  const box = boundingBox(bed.polygon)!;
  return toScreen([box.minX + box.width / 2, box.minY + box.height / 2]);
}

export function PlanView({ design }: PlanViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<PanelSize>({ width: 0, height: 0 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setSize({ width: rect.width, height: rect.height });
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const { width, height } = entry.contentRect;
      setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const margin = useMemo(() => readMargin(), []);

  const outcome = useMemo(() => {
    if (!design) return null;
    const box = boundingBox(design.lotBoundary);
    if (!box) return null;
    const result = createPlanTransform(box, size, margin);
    return result.ok ? result.value : null;
  }, [design, size, margin]);

  const label = design ? `Plan view of design ${design.name}` : NO_DESIGN_LABEL;

  let content: ReactNode = null;
  if (design && outcome) {
    const { toScreen, scale } = outcome;
    const barMetres = pickScaleBarLength(size.width, scale);
    const barPx = barMetres * scale;
    const barX = margin;
    const barY = size.height - margin / 2;
    const compassX = size.width - margin - COMPASS_LENGTH_PX;
    const compassY = margin + COMPASS_LENGTH_PX + 16;

    content = (
      <>
        <polygon className="plan-view__lot" points={toPointsAttr(design.lotBoundary, toScreen)} />
        {design.beds
          .filter((bed) => bed.polygon.length >= 3)
          .map((bed) => {
            const [lx, ly] = bedLabelPosition(bed, toScreen);
            return (
              <g key={bed.id} data-testid="bed">
                <polygon
                  className={`plan-view__bed plan-view__bed--${bed.surface}`}
                  points={toPointsAttr(bed.polygon, toScreen)}
                />
                <text className="plan-view__bed-name" x={lx} y={ly}>
                  {bed.name}
                </text>
              </g>
            );
          })}
        <g data-testid="scale-bar">
          <path
            className="plan-view__scale-bar"
            d={`M ${barX} ${barY - 4} V ${barY} H ${barX + barPx} V ${barY - 4}`}
          />
          <text className="plan-view__scale-label" x={barX + barPx + 6} y={barY}>
            {`${barMetres} m`}
          </text>
        </g>
        <g transform={`translate(${compassX} ${compassY})`}>
          <g data-testid="compass-arrow" transform={`rotate(${design.northAngle})`}>
            <line
              className="plan-view__compass"
              x1={0}
              y1={COMPASS_LENGTH_PX}
              x2={0}
              y2={-COMPASS_LENGTH_PX}
            />
            <polygon
              className="plan-view__compass"
              points={`0,${-COMPASS_LENGTH_PX - 8} -5,${-COMPASS_LENGTH_PX + 2} 5,${-COMPASS_LENGTH_PX + 2}`}
            />
            <text
              className="plan-view__compass-label"
              x={0}
              y={-COMPASS_LENGTH_PX - 12}
              data-testid="compass-n"
            >
              N
            </text>
          </g>
        </g>
      </>
    );
  }

  return (
    <div className="plan-view" ref={containerRef}>
      <svg
        className="plan-view__svg"
        role="img"
        aria-label={label}
        viewBox={`0 0 ${size.width || 1} ${size.height || 1}`}
      >
        {content}
      </svg>
      {!content && (
        <div className="plan-view__message" role="status">
          {NO_DESIGN_MESSAGE}
        </div>
      )}
    </div>
  );
}
