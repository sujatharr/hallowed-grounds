import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Bed, Design, Point, Structure } from '../api/types';
import { styleGroupFor, structureTooltip } from './structureStyle';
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
const FENCE_MIN_PX = 3;
const MARKER_RADIUS_PX = 7;
const KNOWN_TYPES = new Set([
  'house', 'path', 'fence', 'water_tank', 'compost_bin', 'shed', 'patio', 'seating',
  'netted_enclosure', 'shade_house', 'glasshouse',
]);

function typeSuffix(type: string): string {
  return KNOWN_TYPES.has(type) ? type : 'fallback';
}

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

function renderStructure(
  s: Structure,
  toScreen: (p: Point) => [number, number],
  scale: number,
) {
  const group = styleGroupFor(s.type);
  const suffix = typeSuffix(s.type);
  const points = toPointsAttr(s.polygon, toScreen);
  const box = boundingBox(s.polygon)!;
  const [lx, ly] = toScreen([box.minX + box.width / 2, box.minY + box.height / 2]);
  const className = `plan-view__structure plan-view__structure--${suffix}`;
  let polygon: ReactNode;
  if (group === 'fence') {
    polygon = (
      <polygon
        className={className}
        points={points}
        style={{ strokeWidth: Math.max(scale * 0.1, FENCE_MIN_PX) }}
      />
    );
  } else if (group === 'enclosure') {
    polygon = <polygon className={className} points={points} fill="url(#enclosure-mesh)" />;
  } else {
    polygon = <polygon className={className} points={points} />;
  }
  return (
    <g key={s.id} data-testid="structure" data-style-group={group}>
      <title>{structureTooltip(s)}</title>
      {polygon}
      {group !== 'fence' && (
        <text className="plan-view__structure-name" x={lx} y={ly}>
          {s.name}
        </text>
      )}
    </g>
  );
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

  const legendTypes: string[] = [];
  const hasProtected = !!design && design.beds.some((b) => !!b.enclosureId);
  if (design) {
    for (const s of design.structures) {
      if (s.polygon.length < 3) continue;
      const key = typeSuffix(s.type);
      if (!legendTypes.includes(key)) legendTypes.push(key);
    }
  }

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
    const drawable = design.structures.filter((s) => s.polygon.length >= 3);
    const obstacles = drawable.filter((s) => styleGroupFor(s.type) !== 'enclosure');
    const enclosures = drawable.filter((s) => styleGroupFor(s.type) === 'enclosure');
    const protectedBeds = design.beds.filter((b) => b.enclosureId && b.polygon.length >= 3);

    content = (
      <>
        <defs>
          <pattern id="enclosure-mesh" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="8" className="plan-view__mesh-line" />
          </pattern>
        </defs>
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
        {obstacles.map((s) => renderStructure(s, toScreen, scale))}
        {enclosures.map((s) => renderStructure(s, toScreen, scale))}
        {protectedBeds.map((bed) => {
          const box = boundingBox(bed.polygon)!;
          const [mx, my] = toScreen([box.minX + box.width, box.minY + box.height]);
          return (
            <g key={`protected-${bed.id}`} data-testid="protected-marker" transform={`translate(${mx - MARKER_RADIUS_PX} ${my + MARKER_RADIUS_PX})`}>
              <title>protected</title>
              <circle className="plan-view__protected-marker" r={MARKER_RADIUS_PX} />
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
      {content && (legendTypes.length > 0 || hasProtected) && (
        <div className="plan-view__legend">
          {legendTypes.map((key) => (
            <div key={key} className="plan-view__legend-item">
              <span className={`plan-view__swatch plan-view__structure--${key}`} />
              <span>{key.replace(/_/g, ' ')}</span>
            </div>
          ))}
          {hasProtected && (
            <div className="plan-view__legend-item">
              <span className="plan-view__swatch plan-view__swatch--protected" />
              <span>Protected</span>
            </div>
          )}
        </div>
      )}
      {!content && (
        <div className="plan-view__message" role="status">
          {NO_DESIGN_MESSAGE}
        </div>
      )}
    </div>
  );
}
