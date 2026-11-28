import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Bed, CheckResult, Design, Point, Structure } from '../api/types';
import { styleGroupFor, structureTooltip } from './structureStyle';
import { boundingBox, planTransformForLot, type PanelSize } from './transform';
import { pickScaleBarLength } from './scaleBar';
import { placementMark } from '../plants/warningMarks';
import { SkullMark } from '../plants/SkullMark';
import './PlanView.css';

export interface PlanViewProps {
  design: Design | null;
  checkResult?: CheckResult | null;
}

const NO_DESIGN_LABEL = 'Plan view: no design loaded';
const NO_DESIGN_MESSAGE = 'Choose or create a design to see its plan.';
const FALLBACK_MARGIN_PX = 24;
const COMPASS_LENGTH_PX = 28;
const FENCE_MIN_PX = 3;
const MARKER_RADIUS_PX = 7;
const PLANT_LABEL_MAX = 12;
// Fallbacks match theme.css; used when the theme is not loaded (e.g. in jsdom tests).
const FALLBACK_SKULL_SIZE_PX = 18;
const FALLBACK_WARNING_MARK_SIZE_PX = 14;
const KNOWN_TYPES = new Set([
  'house', 'path', 'fence', 'water_tank', 'compost_bin', 'shed', 'patio', 'seating',
  'netted_enclosure', 'shade_house', 'glasshouse',
]);

function typeSuffix(type: string): string {
  return KNOWN_TYPES.has(type) ? type : 'fallback';
}

/** Reads a pixel length such as "24px" from a theme variable; falls back when it is missing or invalid. */
function readThemePx(name: string, fallback: number, allowZero = true): number {
  if (typeof document === 'undefined') return fallback;
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name);
  const n = parseFloat(raw);
  return Number.isFinite(n) && (allowZero ? n >= 0 : n > 0) ? n : fallback;
}

/** Sizes of everything drawn in screen pixels. These never depend on the plan scale. */
interface PixelSizes {
  margin: number;
  /** Side of the Skull_Mark square, from --skull-size. */
  skull: number;
  /** Diameter of the "!" Warning_Mark badge, from --warning-mark-size. */
  warningMark: number;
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
export function PlanView({ design, checkResult = null }: PlanViewProps) {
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

  const px = useMemo<PixelSizes>(
    () => ({
      margin: readThemePx('--plan-margin', FALLBACK_MARGIN_PX),
      skull: readThemePx('--skull-size', FALLBACK_SKULL_SIZE_PX, false),
      warningMark: readThemePx('--warning-mark-size', FALLBACK_WARNING_MARK_SIZE_PX, false),
    }),
    [],
  );
  const margin = px.margin;

  // Fit the lot only. Placements, marks and labels must not change the scale (see planTransformForLot).
  const lotBoundary = design?.lotBoundary;
  const outcome = useMemo(() => {
    if (!lotBoundary) return null;
    const result = planTransformForLot({ lotBoundary }, size, margin);
    return result.ok ? result.value : null;
  }, [lotBoundary, size, margin]);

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
        {design.plantPlacements.map((p) => {
          const [cx, cy] = toScreen(p.position);
          const radius = (p.spread * scale) / 2;
          const info = checkResult?.plants[p.plantId];
          const label = info ? Array.from(info.commonName).slice(0, PLANT_LABEL_MAX).join('') : p.plantId;
          const placementWarnings = checkResult
            ? checkResult.warnings.filter((w) => w.placementId === p.id)
            : [];
          const warningCount = placementWarnings.length;
          const mark = placementMark(placementWarnings);
          const warned = warningCount > 0;
          const warningText = `${warningCount} ${warningCount === 1 ? 'warning' : 'warnings'}`;
          const tooltip = info
            ? `${info.commonName} (${info.botanicalName}), spread ${p.spread} m`
            : `${p.plantId}, spread ${p.spread} m`;
          return (
            <g
              key={p.id}
              data-testid="plant"
              className={warned ? 'plan-view__plant plan-view__plant--warning' : 'plan-view__plant'}
              data-warning-count={warned ? warningCount : undefined}
            >
              <title>{warned ? `${tooltip}. ${warningText}` : tooltip}</title>
              <circle className="plan-view__plant-circle" cx={cx} cy={cy} r={radius} />
              <text className="plan-view__plant-label" x={cx} y={cy}>
                {label}
              </text>
              {warned && (
                // The mark is centred on toScreen(position) and sized in screen pixels only.
                // Nothing inside this group is in metres, so the mark keeps its size at every zoom.
                <g
                  className="plan-view__plant-warning-mark"
                  data-testid="plant-warning"
                  role="img"
                  aria-label={warningText}
                  transform={`translate(${cx} ${cy})`}
                >
                  {mark === 'skull' ? (
                    <SkullMark variant="plan" x={-px.skull / 2} y={-px.skull / 2} size={px.skull} />
                  ) : (
                    <>
                      <circle className="plan-view__plant-warning-badge" r={px.warningMark / 2} />
                      <text className="plan-view__plant-warning-glyph" x={0} y={0}>
                        !
                      </text>
                    </>
                  )}
                  <text className="plan-view__plant-warning-text">{warningText}</text>
                </g>
              )}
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
