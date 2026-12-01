import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { INITIAL_SEASON, seasonReducer, type Season, type SeasonAction } from './season';
import { ViewToggle, type ViewMode } from './ViewToggle';
import { getSunMap } from '../api/client';
import type {
  SunMap,
  Bed,
  Area,
  BedEdging,
  CheckResult,
  Design,
  Point,
  Structure,
  Tree,
  Window as DesignWindow,
} from '../api/types';
import { areaDisplayName } from './areaDisplayName';
import { fitAreaLabel } from './areaLabelFit';
import { treeSymbol } from './treeSymbol';
import { styleGroupFor, structureTooltip } from './structureStyle';
import { boundingBox, planTransformForLot, withViewport, type PanelSize } from './transform';
import { useViewport } from './useViewport';
import { zoomToBox } from './zoomMaths';
import { bedsAndStructuresBox } from './fitBeds';
import { pickScaleBarLength } from './scaleBar';
import { rulerTicks } from './rulerTicks';
import { placementMark } from '../plants/warningMarks';
import { SkullMark } from '../plants/SkullMark';
import { plantFillFor } from '../plants/plantFill';
import { formFor, symbolFor } from '../plants/symbolFor';
import { hasEyes, warningTooltipText } from '../plants/warningTooltip';
import { EFFECT_ALT_TEXT, EFFECT_GLYPH, EFFECT_NAME } from '../plants/effectInfo';
import { warningToEffect, type Effect } from '../plants/warningToEffect';
import { newWarnings } from '../plants/newWarnings';
import { useReducedMotion } from './useReducedMotion';
import { legendEntriesFor } from './legendEntries';
import { northLabelPlacement } from './northLabel';
import { bedLabelAnchor } from './bedLabel';
import {
  fitLabel,
  placeOutsideLabel,
  resolveLabelOverlaps,
  type LabelFit,
  type OutsideLabelPlacement,
  type PlacedLabel,
} from './labelFitter';
import { FogLayer } from './FogLayer';
import { hitTest, selectionStillValid, type SelectionTarget } from './selection';
import { plantSizeText, sizeText } from './selectionSizeText';
import { keepUi, keptRemoveMessage } from './keepUi';
import { LouvrePills } from './LouvrePills';
import { SelectionPanel } from './SelectionPanel';
import { ConfirmDialog } from './ConfirmDialog';
import { HoverCard } from '../plants/HoverCard';
import { bedsProtectedBy, plantsInBed } from './counts';
import './PlanView.css';

export interface PlanViewProps {
  design: Design | null;
  checkResult?: CheckResult | null;
  /** Removes an item. The caller sends the request and replaces the design. */
  onRemoveItem?: (itemId: string) => void;
  /** Tidies the plants of a bed into rows. The caller sends the request and replaces the design. */
  onArrangeBed?: (bedId: string) => void;
  /** Clears every plant placement. */
  onClearPlants?: () => void;
  /** True while a removal or clear request is in flight. */
  editBusy?: boolean;
  /** Plain error message from the last failed removal or clear. */
  editError?: string | null;
  /** Turns keep off for an item. The caller sends the request and replaces the design. */
  onSetKeep?: (itemId: string, keep: boolean) => void;
  /** Opens or closes a louvred roof. The caller sends the request and replaces the design. */
  onSetLouvres?: (structureId: string, state: 'open' | 'closed') => void;
  /** Ids of louvred roofs whose request is in flight. */
  louvreBusy?: ReadonlySet<string>;
  /** Plain error message from the last failed louvre request. */
  louvreError?: string | null;
  /** Season owned by the caller. When absent (with `dispatchSeason`), PlanView keeps its own. */
  season?: Season;
  /** Dispatcher for the caller-owned Season. The caller resets it on design change. */
  dispatchSeason?: (action: SeasonAction) => void;
  /** Current 2D / 3D mode. The View_Toggle shows only when both view props are supplied. */
  viewMode?: ViewMode;
  onViewModeChange?: (mode: ViewMode) => void;
}

const NO_DESIGN_LABEL = 'Plan view: no design loaded';
const NO_DESIGN_MESSAGE = 'Choose or create a design to see its plan.';
const FALLBACK_MARGIN_PX = 24;
const COMPASS_LENGTH_PX = 28;
const FENCE_MIN_PX = 3;
const MARKER_RADIUS_PX = 7;
const HOVER_CARD_ID = 'plan-hover-card';
const NORTH_LABEL_OFFSET_PX = 12;
/** Sun hours at the top of the Sun map colour scale. */
const SUN_MAP_MAX_HOURS = 12;
const SUN_MAP_LEGEND_TEXT = 'Sun hours: few (dark blue) to many (gold)';
/** Wheel zoom: factor = exp(-deltaY * rate). */
const WHEEL_ZOOM_RATE = 0.0015;
// Estimated label character widths (px) for the sm and xs label font sizes; the Label_Fitter works from these.
const CHAR_WIDTH_SM_PX = 7;
const CHAR_WIDTH_XS_PX = 6;
const LABEL_LINE_CHARS = 2;
const SIDE_GLYPH_GAP_PX = 4;
const SIDE_GLYPH_STEP_PX = 14;
/** A pointer that moves further than this between down and click counts as a pan drag. */
const DRAG_THRESHOLD_PX = 4;
const SELECTION_GAP_PX = 3;
/** Drop shadow of canopy symbols: screen-pixel offset and blur. Colour and opacity come from the theme. */
const PLANT_SHADOW_OFFSET_PX = 2;
const PLANT_SHADOW_BLUR_PX = 2;
/** Rulers and grid: minimum screen spacing of ruler ticks and of grid lines, and ruler mark sizes. */
const RULER_MIN_SPACING_PX = 12;
const GRID_MIN_SPACING_PX = 8;
const RULER_MAJOR_TICK_PX = 6;
const RULER_MINOR_TICK_PX = 3;
const RULER_LABEL_GAP_PX = 2;

/** Props that make an SVG group selectable with the mouse (via the svg click) and the keyboard. */
function selectableProps(label: string, selected: boolean, onSelect: () => void, asGroup = false) {
  return {
    // A louvred roof has its own named toggle pill, so the drawing symbol is a focusable group, not a second button
    // with the same name.
    role: asGroup ? ('group' as const) : ('button' as const),
    tabIndex: 0,
    'aria-label': label,
    'aria-pressed': asGroup ? undefined : selected,
    'data-selected': selected ? 'true' : undefined,
    onKeyDown: (e: ReactKeyboardEvent<SVGGElement>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        onSelect();
      }
    },
  };
}
// Fallbacks match theme.css; used when the theme is not loaded (e.g. in jsdom tests).
const FALLBACK_SKULL_SIZE_PX = 18;
const FALLBACK_WARNING_MARK_SIZE_PX = 14;
const KNOWN_TYPES = new Set([
  'house', 'path', 'fence', 'water_tank', 'compost_bin', 'shed', 'patio', 'seating',
  'netted_enclosure', 'shade_house', 'glasshouse',
  'pool', 'pool_fence', 'garage', 'deck', 'gazebo', 'louvred_roof', 'lawn',
]);

/** The texture fill for a structure type, or undefined when the type has none. */
function textureFor(type: string): string | undefined {
  if (type === 'patio' || type === 'path') return 'url(#texture-paving)';
  if (type === 'house' || type === 'garage') return 'url(#texture-roof)';
  if (type === 'deck') return 'url(#texture-timber)';
  if (type === 'lawn') return 'url(#texture-lawn)';
  return undefined;
}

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

/** Gap in screen pixels between a bed's top-left corner and the start of its label. */
const BED_LABEL_INSET_PX = 4;

/** Screen position of the label's top-left (text-anchor start, hanging baseline), just inside the bed corner. */
function bedLabelPosition(bed: Bed, toScreen: (p: Point) => [number, number]): [number, number] {
  const anchor = bedLabelAnchor(bed.polygon);
  if (!anchor) {
    const box = boundingBox(bed.polygon)!;
    return toScreen([box.minX, box.minY + box.height]);
  }
  const [x, y] = toScreen(anchor);
  return [x + BED_LABEL_INSET_PX, y + BED_LABEL_INSET_PX];
}

/** Screen position of a structure label's top-left, just inside the top-left corner of the bounding box. */
function structureLabelPosition(
  box: { minX: number; minY: number; width: number; height: number },
  toScreen: (p: Point) => [number, number],
): [number, number] {
  const [x, y] = toScreen([box.minX, box.minY + box.height]);
  return [x + BED_LABEL_INSET_PX, y + BED_LABEL_INSET_PX];
}

interface FittedLabel {
  fit: LabelFit;
  /** Present for 'outside' labels that found a spot inside the panel. */
  placement?: OutsideLabelPlacement;
}

interface LabelRequest {
  id: string;
  /** Text offered to the Label_Fitter. */
  fullLabel: string;
  centre: [number, number];
  /** When true, `centre` is the label's top-left corner rather than its centre. */
  startAligned?: boolean;
  itemSizePx: { width: number; height: number };
  /** Screen-pixel bounding box of the item's shape, used to place an outside label. */
  shapeBoxPx: { x: number; y: number; width: number; height: number };
  charWidthPx: number;
}

/** Used for structures that draw no label (fences). */
const FULL_FIT: FittedLabel = { fit: 'full' };

/**
 * Fits every label. Labels that do not fit inside get an outside placement. All visible boxes (inside and
 * outside) then go through one overlap pass, which hides the label of the smaller item.
 */
function fitAllLabels(requests: LabelRequest[], panelSizePx: { width: number; height: number }): Map<string, FittedLabel> {
  const fitted = new Map<string, FittedLabel>();
  const placed: PlacedLabel[] = [];
  for (const r of requests) {
    const { fit } = fitLabel({ fullLabel: r.fullLabel, itemSizePx: r.itemSizePx, charWidthPx: r.charWidthPx });
    const itemAreaPx = r.itemSizePx.width * r.itemSizePx.height;
    if (fit === 'hidden' || r.fullLabel.length === 0) {
      fitted.set(r.id, { fit: 'hidden' });
      continue;
    }
    if (fit === 'outside') {
      const placement = placeOutsideLabel({
        id: r.id,
        fullLabel: r.fullLabel,
        shapeBoxPx: r.shapeBoxPx,
        charWidthPx: r.charWidthPx,
        panelSizePx,
      });
      if (!placement) {
        fitted.set(r.id, { fit: 'hidden' });
        continue;
      }
      fitted.set(r.id, { fit: 'outside', placement });
      placed.push({ id: r.id, itemAreaPx, boxPx: placement.boxPx });
      continue;
    }
    fitted.set(r.id, { fit: 'full' });
    const width = r.fullLabel.length * r.charWidthPx;
    const height = r.charWidthPx * LABEL_LINE_CHARS;
    placed.push({
      id: r.id,
      itemAreaPx,
      boxPx: r.startAligned
        ? { x: r.centre[0], y: r.centre[1], width, height }
        : { x: r.centre[0] - width / 2, y: r.centre[1] - height / 2, width, height },
    });
  }
  for (const id of resolveLabelOverlaps(placed)) fitted.set(id, { fit: 'hidden' });
  return fitted;
}

/**
 * Draws a fitted label. An outside label shows the full name next to the shape (with a leader line when it
 * does not touch it). A hidden label shows only the Hover_Name. Every reduced label keeps the full name in a
 * tooltip and an accessible name.
 */
function renderFittedLabel(
  className: string,
  x: number,
  y: number,
  fullName: string,
  fitted: FittedLabel,
): ReactNode {
  if (fitted.fit === 'hidden') {
    return (
      <g className="plan-view__label-group plan-view__label-group--reduced" data-label-fit="hidden" role="img" aria-label={fullName}>
        <title>{fullName}</title>
      </g>
    );
  }
  if (fitted.fit === 'full' || !fitted.placement) {
    return (
      <text className={className} x={x} y={y} data-label-fit="full">
        {fullName}
      </text>
    );
  }
  const { textPx, leaderPx } = fitted.placement;
  return (
    <g className="plan-view__label-group plan-view__label-group--reduced" data-label-fit="outside">
      <title>{fullName}</title>
      {leaderPx && (
        <line
          className="plan-view__leader-line"
          x1={leaderPx.fromPx.x}
          y1={leaderPx.fromPx.y}
          x2={leaderPx.toPx.x}
          y2={leaderPx.toPx.y}
        />
      )}
      <text className={className} x={textPx.x} y={textPx.y} aria-label={fullName}>
        {fullName}
      </text>
    </g>
  );
}

/** Screen-pixel box of a polygon. */
function screenBox(polygon: Point[], toScreen: (p: Point) => [number, number]) {
  const pts = polygon.map((p) => toScreen(p));
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** Pool ripples, louvre slats and path joints are spaced in screen pixels. */
const RIPPLE_STEP_PX = 14;
const LOUVRE_STEP_PX = 7;
const GAZEBO_POST_RADIUS_PX = 3;
const GATE_MIN_PX = 8;
const GATE_WIDTH_M = 0.9;
const STONE_MIN_COUNT = 2;
const JOINT_STEP_M = 1.5;

/** The structure's drawing tier: lower tiers are drawn first. */
function layerOf(type: string): number {
  if (type === 'lawn') return 0;
  if (type === 'pool' || type === 'pool_fence') return 1;
  if (type === 'patio' || type === 'deck' || type === 'path') return 2;
  if (type === 'louvred_roof') return 3;
  return 4;
}

function pathTexture(s: Structure): string | undefined {
  if (s.material === 'gravel') return 'url(#texture-gravel)';
  if (s.material === 'stepping_stones' || s.material === 'concrete') return undefined;
  return 'url(#texture-paving)';
}

const KEEP_MARKER_HALF_PX = 6;
const KEEP_MARKER_INSET_PX = 8;
const WINDOW_LENGTH_M = 1;
const WINDOW_MIN_LENGTH_PX = 10;
const WINDOW_THICKNESS_PX = 4;
const TREE_MIN_RADIUS_PX = 3;
const TREE_SHADOW_OFFSET_PX = 2;
const EDGING_MATERIALS: Exclude<BedEdging, 'none'>[] = ['steel', 'brick', 'timber', 'stone'];
const TREE_KINDS: Tree['kind'][] = ['palm', 'broadleaf', 'conifer'];

/** A small diamond marker with the text alternative "keep", centred on (x, y) in screen pixels. */
function renderKeepMarker(x: number, y: number): ReactNode {
  const h = KEEP_MARKER_HALF_PX;
  return (
    <g data-testid="keep-marker" role="img" aria-label="keep" transform={`translate(${x} ${y})`} pointerEvents="none">
      <polygon className="plan-view__keep-marker" points={`0,${-h} ${h},0 0,${h} ${-h},0`} />
    </g>
  );
}

function treeTooltip(t: Tree): string {
  return `${t.name} (${t.kind}), height ${t.height} m, spread ${t.spread} m`;
}

/** A tree drawn top-down as a landscape-plan symbol, sized from its canopy diameter. */
function renderTree(t: Tree, toScreen: (p: Point) => [number, number], scale: number): ReactNode {
  const [cx, cy] = toScreen(t.position);
  const r = Math.max((t.spread * scale) / 2, TREE_MIN_RADIUS_PX);
  const sym = treeSymbol(t.kind, r);
  return (
    <g
      key={t.id}
      data-testid="tree"
      className="plan-view__tree"
      role="img"
      aria-label={t.name}
      data-tree-kind={t.kind}
      data-spread-m={String(t.spread)}
    >
      <title>{treeTooltip(t)}</title>
      <g transform={`translate(${cx} ${cy})`}>
        <path
          className="plan-view__tree-shadow"
          data-testid="tree-shadow"
          d={sym.shadow}
          transform={`translate(${TREE_SHADOW_OFFSET_PX} ${TREE_SHADOW_OFFSET_PX})`}
          filter="url(#plant-shadow-blur)"
          aria-hidden="true"
        />
        <path className="plan-view__tree-outline" data-testid="tree-outline" d={sym.outline} />
        <path className="plan-view__tree-canopy" data-testid="tree-canopy" d={sym.canopy} />
        {sym.fronds.map((d, i) => (
          <path key={`f${i}`} className="plan-view__tree-frond" data-testid="tree-fronds" d={d} />
        ))}
        {sym.layers.map((d, i) => (
          <path key={`l${i}`} className="plan-view__tree-layer" data-testid="tree-layers" d={d} />
        ))}
        <path className="plan-view__tree-sunlit" data-testid="tree-sunlit" d={sym.sunlit} />
        <path className="plan-view__tree-branches" data-testid="tree-branches" d={sym.branches} />
        <path className="plan-view__tree-highlights" data-testid="tree-highlights" d={sym.highlights} />
        {t.keep && renderKeepMarker(r * 0.7, -r * 0.7)}
      </g>
    </g>
  );
}

/** A small blue mark on the house wall nearest the window, lying along that wall. */
function renderWindow(
  w: DesignWindow,
  house: Structure | undefined,
  toScreen: (p: Point) => [number, number],
  scale: number,
): ReactNode {
  const [x, y] = toScreen(w.position);
  let angle = 0;
  if (house && house.polygon.length >= 3) {
    let bestDist = Infinity;
    house.polygon.forEach((p, i) => {
      const [ax, ay] = toScreen(p);
      const [bx, by] = toScreen(house.polygon[(i + 1) % house.polygon.length]);
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy;
      if (len2 === 0) return;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
      const dist = Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
      if (dist < bestDist) {
        bestDist = dist;
        angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      }
    });
  }
  const length = Math.max(WINDOW_MIN_LENGTH_PX, WINDOW_LENGTH_M * scale);
  return (
    <g key={w.id} data-testid="window" role="img" aria-label={w.name} transform={`translate(${x} ${y}) rotate(${angle})`}>
      <title>{`${w.name} (facing ${w.facing})`}</title>
      <rect
        className="plan-view__window-mark"
        x={-length / 2}
        y={-WINDOW_THICKNESS_PX / 2}
        width={length}
        height={WINDOW_THICKNESS_PX}
      />
    </g>
  );
}

function renderStructure(
  s: Structure,
  toScreen: (p: Point) => [number, number],
  scale: number,
  selected: boolean,
  onSelect: () => void,
) {
  const group = styleGroupFor(s.type);
  const suffix = typeSuffix(s.type);
  const points = toPointsAttr(s.polygon, toScreen);
  const className = `plan-view__structure plan-view__structure--${suffix}`;
  const box = screenBox(s.polygon, toScreen);
  const clipId = `clip-structure-${s.id}`;
  const clip = (
    <clipPath id={clipId}>
      <polygon points={points} />
    </clipPath>
  );
  let polygon: ReactNode;
  if (s.type === 'pool') {
    const lines: ReactNode[] = [];
    for (let y = box.y + RIPPLE_STEP_PX / 2; y < box.y + box.height; y += RIPPLE_STEP_PX) {
      const w = Math.max(box.width / 8, 4);
      let d = `M ${box.x} ${y}`;
      for (let x = box.x; x < box.x + box.width; x += w * 2) d += ` q ${w / 2} -3 ${w} 0 t ${w} 0`;
      lines.push(<path key={y} className="plan-view__pool-ripple" d={d} />);
    }
    if (lines.length === 0) {
      lines.push(
        <path key="r" className="plan-view__pool-ripple" d={`M ${box.x} ${box.y + box.height / 2} h ${box.width}`} />,
      );
    }
    polygon = (
      <>
        {clip}
        <polygon className={className} data-testid="pool-water" points={points} />
        <g data-testid="pool-ripples" clipPath={`url(#${clipId})`} aria-hidden="true" pointerEvents="none">
          {lines}
        </g>
        <polygon className="plan-view__pool-coping" data-testid="pool-coping" points={points} aria-hidden="true" />
      </>
    );
  } else if (s.type === 'pool_fence') {
    let gate: ReactNode = null;
    if (s.gate && s.polygon.length >= 3) {
      const [gx, gy] = toScreen(s.gate);
      let best = { dist: Infinity, ux: 1, uy: 0 };
      s.polygon.forEach((p, i) => {
        const [ax, ay] = toScreen(p);
        const [bx, by] = toScreen(s.polygon[(i + 1) % s.polygon.length]);
        const dx = bx - ax;
        const dy = by - ay;
        const len2 = dx * dx + dy * dy;
        const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((gx - ax) * dx + (gy - ay) * dy) / len2));
        const dist = Math.hypot(gx - (ax + t * dx), gy - (ay + t * dy));
        if (dist < best.dist && len2 > 0) best = { dist, ux: dx / Math.sqrt(len2), uy: dy / Math.sqrt(len2) };
      });
      const half = Math.max(GATE_MIN_PX, (GATE_WIDTH_M * scale) / 2);
      gate = (
        <line
          className="plan-view__gate"
          data-testid="gate"
          x1={gx - best.ux * half}
          y1={gy - best.uy * half}
          x2={gx + best.ux * half}
          y2={gy + best.uy * half}
        >
          <title>gate</title>
        </line>
      );
    }
    polygon = (
      <>
        <polygon
          className={`${className} plan-view__railing`}
          data-testid="fence-railing"
          data-dashed="true"
          points={points}
        />
        {gate}
      </>
    );
  } else if (s.type === 'gazebo') {
    polygon = (
      <>
        <polygon className={className} points={points} />
        {s.polygon.map((p, i) => {
          const [cx, cy] = toScreen(p);
          return (
            <circle
              key={i}
              className="plan-view__gazebo-post"
              data-testid="gazebo-post"
              cx={cx}
              cy={cy}
              r={GAZEBO_POST_RADIUS_PX}
              aria-hidden="true"
            />
          );
        })}
      </>
    );
  } else if (s.type === 'louvred_roof') {
    const slats: ReactNode[] = [];
    if (s.louvreState === 'closed') {
      for (let y = box.y + LOUVRE_STEP_PX / 2; y < box.y + box.height; y += LOUVRE_STEP_PX) {
        slats.push(<line key={y} className="plan-view__louvre-slat" x1={box.x} y1={y} x2={box.x + box.width} y2={y} />);
      }
      if (slats.length === 0) {
        const y = box.y + box.height / 2;
        slats.push(<line key="s" className="plan-view__louvre-slat" x1={box.x} y1={y} x2={box.x + box.width} y2={y} />);
      }
    }
    polygon = (
      <>
        {clip}
        <polygon className={className} points={points} />
        {slats.length > 0 && (
          <g data-testid="louvre-slats" clipPath={`url(#${clipId})`} aria-hidden="true" pointerEvents="none">
            {slats}
          </g>
        )}
      </>
    );
  } else if (s.type === 'path' && s.material === 'stepping_stones') {
    const horizontal = box.width >= box.height;
    const long = horizontal ? box.width : box.height;
    const short = horizontal ? box.height : box.width;
    const stone = Math.max(Math.min(short * 0.7, 18), 3);
    const count = Math.max(STONE_MIN_COUNT, Math.floor(long / (stone * 1.5)));
    const step = long / count;
    const stones: ReactNode[] = [];
    for (let i = 0; i < count; i++) {
      const along = (horizontal ? box.x : box.y) + step * (i + 0.5);
      const cx = horizontal ? along : box.x + box.width / 2;
      const cy = horizontal ? box.y + box.height / 2 : along;
      stones.push(
        <ellipse
          key={i}
          className="plan-view__path-stone"
          data-testid="path-stone"
          cx={cx}
          cy={cy}
          rx={stone / 2}
          ry={stone / 2.4}
        />,
      );
    }
    polygon = (
      <>
        <polygon className={className} points={points} fillOpacity={0.25} strokeOpacity={0.4} />
        {stones}
      </>
    );
  } else if (s.type === 'path' && s.material === 'concrete') {
    const horizontal = box.width >= box.height;
    const stepPx = Math.max(JOINT_STEP_M * scale, 6);
    let d = '';
    if (horizontal) for (let x = box.x + stepPx; x < box.x + box.width; x += stepPx) d += `M ${x} ${box.y} V ${box.y + box.height} `;
    else for (let y = box.y + stepPx; y < box.y + box.height; y += stepPx) d += `M ${box.x} ${y} H ${box.x + box.width} `;
    if (d === '') d = horizontal ? `M ${box.x + box.width / 2} ${box.y} V ${box.y + box.height}` : `M ${box.x} ${box.y + box.height / 2} H ${box.x + box.width}`;
    polygon = (
      <>
        {clip}
        <polygon className={className} points={points} />
        <path
          className="plan-view__path-joint"
          data-testid="path-joints"
          d={d}
          clipPath={`url(#${clipId})`}
          aria-hidden="true"
          pointerEvents="none"
        />
      </>
    );
  } else if (group === 'fence') {
    polygon = (
      <polygon
        className={className}
        points={points}
        style={{ strokeWidth: FENCE_MIN_PX }}
      />
    );
  } else if (group === 'enclosure') {
    polygon = <polygon className={className} points={points} fill="url(#enclosure-mesh)" />;
  } else {
    const texture = s.type === 'path' ? pathTexture(s) : textureFor(s.type);
    polygon = texture ? (
      <>
        <polygon className={className} points={points} />
        <polygon
          className="plan-view__texture"
          data-testid="structure-texture"
          points={points}
          fill={texture}
          aria-hidden="true"
          pointerEvents="none"
        />
      </>
    ) : (
      <polygon className={className} points={points} />
    );
  }
  return (
    <g
      key={s.id}
      data-testid="structure"
      data-style-group={group}
      className="plan-view__selectable"
      {...selectableProps(s.name, selected, onSelect, s.type === 'louvred_roof')}
    >
      <title>{structureTooltip(s)}</title>
      {polygon}
      {s.keep && renderKeepMarker(box.x + box.width - KEEP_MARKER_INSET_PX, box.y + KEEP_MARKER_INSET_PX)}
    </g>
  );
}
export function PlanView({
  design,
  checkResult = null,
  onRemoveItem,
  onArrangeBed,
  onClearPlants,
  editBusy = false,
  editError = null,
  onSetKeep,
  onSetLouvres,
  louvreBusy,
  louvreError = null,
  season: seasonProp,
  dispatchSeason: dispatchSeasonProp,
  viewMode,
  onViewModeChange,
}: PlanViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [ownSeason, dispatchOwnSeason] = useReducer(seasonReducer, INITIAL_SEASON);
  const seasonControlled = seasonProp !== undefined && dispatchSeasonProp !== undefined;
  const season: Season = seasonControlled ? seasonProp : ownSeason;
  const dispatchSeason: (action: SeasonAction) => void = seasonControlled ? dispatchSeasonProp : dispatchOwnSeason;
  const designId = design?.id;
  // A different design always starts on Summer. When App owns the Season, App does the reset.
  useLayoutEffect(() => {
    if (!seasonControlled) dispatchOwnSeason({ type: 'design_changed' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designId]);
  const winterShadows = checkResult?.winterShadows;

  // Reveal of new Effects. Only a change of Check_Result for the same design reveals anything.
  // After a design change the first new Check_Result is the baseline and reveals nothing.
  // `stale` is the Check_Result on screen at the switch, which may still belong to the old design.
  const reducedMotion = useReducedMotion();
  const [revealState, setRevealState] = useState<{
    designId: string | undefined;
    seen: CheckResult | null;
    ref: CheckResult | null;
    stale: CheckResult | null;
    keys: ReadonlySet<string>;
  }>(() => ({ designId, seen: checkResult, ref: null, stale: checkResult, keys: new Set() }));
  let reveal = revealState;
  if (designId !== reveal.designId) {
    reveal = { designId, seen: checkResult, ref: null, stale: checkResult, keys: new Set() };
    setRevealState(reveal);
  } else if (checkResult !== reveal.seen) {
    if (checkResult === null) {
      reveal = { ...reveal, seen: null, keys: new Set() };
    } else if (reveal.ref === null) {
      reveal =
        checkResult === reveal.stale
          ? { ...reveal, seen: checkResult }
          : { ...reveal, seen: checkResult, ref: checkResult, keys: new Set() };
    } else {
      const fresh = newWarnings(reveal.ref.warnings, checkResult.warnings);
      reveal = {
        ...reveal,
        seen: checkResult,
        ref: checkResult,
        keys: new Set(fresh.map((w) => JSON.stringify([w.placementId, warningToEffect(w.kind)]))),
      };
    }
    setRevealState(reveal);
  }
  const revealed = (placementId: string, effect: Effect) =>
    !reducedMotion && reveal.keys.has(JSON.stringify([placementId, effect]));
  const [size, setSize] = useState<PanelSize>({ width: 0, height: 0 });
  const { viewport, zoomIn, zoomOut, zoomBy, pan, fit, setTo } = useViewport(designId);
  const panelCentre = { x: size.width / 2, y: size.height / 2 };

  // Selection: cleared on a design change, when the item is gone, on an empty click and on Escape.
  const [selection, setSelection] = useState<SelectionTarget | null>(null);
  useLayoutEffect(() => {
    setSelection(null);
  }, [designId]);
  useEffect(() => {
    if (selection && (!design || !selectionStillValid(design, selection))) setSelection(null);
  }, [design, selection]);
  // A confirm dialog is open for a removal or for clearing plants; null when none is open.
  const [dialog, setDialog] = useState<
    { kind: 'remove'; itemId: string; title: string; message: string } | { kind: 'clear'; message: string } | null
  >(null);
  useLayoutEffect(() => {
    setDialog(null);
  }, [designId]);
  const selectionPanelRef = useRef<HTMLDivElement | null>(null);
  const clearButtonRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    // The dialog handles its own Escape; it must cancel without clearing the Selection.
    if (!selection || dialog) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelection(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selection, dialog]);
  // Hover and focus: one Hover_Card at a time, from the focused plant first and the hovered plant second.
  const [gridOn, setGridOn] = useState(false);
  // Sun map overlay: off by default. While on, fetch the map for the current design and season.
  const [sunMapOn, setSunMapOn] = useState(false);
  const [sunMap, setSunMap] = useState<SunMap | null>(null);
  useEffect(() => {
    if (!sunMapOn || !designId) {
      setSunMap(null);
      return;
    }
    let cancelled = false;
    getSunMap(designId, season)
      .then((m) => {
        if (!cancelled) setSunMap(m);
      })
      .catch(() => {
        if (!cancelled) setSunMap(null);
      });
    return () => {
      cancelled = true;
    };
  }, [sunMapOn, designId, season]);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  useLayoutEffect(() => {
    setHoveredId(null);
    setFocusedId(null);
  }, [designId]);
  const select = (target: SelectionTarget) =>
    setSelection((prev) => (prev && prev.kind === target.kind && prev.id === target.id ? prev : target));
  const isSelected = (kind: SelectionTarget['kind'], id: string) =>
    selection !== null && selection.kind === kind && selection.id === id;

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

  // Zoom and pan sit on top of the base transform; the base scale stays in transform.ts.
  const composed = useMemo(() => (outcome ? withViewport(outcome, viewport) : null), [outcome, viewport]);

  // Wheel zoom needs a non-passive listener so the page does not scroll.
  const svgRef = useRef<SVGSVGElement | null>(null);
  const hasPlan = composed !== null && design !== null;
  useEffect(() => {
    const el = svgRef.current;
    if (!el || !hasPlan) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const factor = Math.exp(-e.deltaY * WHEEL_ZOOM_RATE);
      zoomBy(factor, { x: e.clientX - rect.left, y: e.clientY - rect.top });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [hasPlan, zoomBy]);

  // Drag pans; two pointers pinch-zoom around their midpoint.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const [panning, setPanning] = useState(false);
  const shownPlantId = panning ? null : (focusedId ?? hoveredId);
  useEffect(() => {
    if (shownPlantId === null || selection) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setHoveredId(null);
        setFocusedId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shownPlantId, selection]);
  // A drag that pans must not change the Selection: remember whether the pointer moved since it went down.
  const dragStart = useRef<{ x: number; y: number } | null>(null);
  const dragged = useRef(false);
  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (pointers.current.size === 0) {
      dragStart.current = { x: e.clientX, y: e.clientY };
      dragged.current = false;
    } else {
      dragged.current = true;
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setPanning(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const next = { x: e.clientX, y: e.clientY };
    if (
      dragStart.current &&
      Math.hypot(next.x - dragStart.current.x, next.y - dragStart.current.y) > DRAG_THRESHOLD_PX
    ) {
      dragged.current = true;
    }
    if (pointers.current.size >= 2) {
      const [a, b] = Array.from(pointers.current.values());
      const other = pointers.current.get(e.pointerId) === a ? b : a;
      const before = Math.hypot(prev.x - other.x, prev.y - other.y);
      const after = Math.hypot(next.x - other.x, next.y - other.y);
      pointers.current.set(e.pointerId, next);
      if (before > 0 && after > 0) {
        const rect = e.currentTarget.getBoundingClientRect();
        zoomBy(after / before, {
          x: (next.x + other.x) / 2 - rect.left,
          y: (next.y + other.y) / 2 - rect.top,
        });
      }
      return;
    }
    pointers.current.set(e.pointerId, next);
    pan({ x: next.x - prev.x, y: next.y - prev.y });
  };
  const onPointerEnd = (e: ReactPointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) setPanning(false);
  };

  const onSvgClick = (e: ReactMouseEvent<SVGSVGElement>) => {
    if (dragged.current) {
      dragged.current = false;
      return;
    }
    if (!design || !composed) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const target = hitTest(design, composed.toPlan([e.clientX - rect.left, e.clientY - rect.top]));
    setSelection(target);
  };

  // Double-click a bed: set the viewport so the bed fills the panel with a margin.
  // The change is a plain state update with no transition, so it is immediate under reduced motion too.
  const zoomToBed = (bed: Bed) => {
    if (!outcome || bed.polygon.length < 3) return;
    const pts = bed.polygon.map((p) => outcome.toScreen(p));
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    const box = { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
    setTo((current) => zoomToBox(box, size, margin, current));
  };

  // Fit beds: zoom to the union of beds and structures; with none, behave as Fit.
  const fitBeds = () => {
    const box = outcome && design ? bedsAndStructuresBox(design, outcome.toScreen) : null;
    if (!box) {
      fit();
      return;
    }
    setTo((current) => zoomToBox(box, size, margin, current));
  };

  // The selected item's geometry, name and size text, or null when nothing valid is selected.
  type SelectedItem =
    | { kind: 'plant'; position: Point; spread: number; name: string; size: string; keep?: boolean }
    | { kind: 'bed' | 'structure'; polygon: Point[]; name: string; size: string; keep?: boolean };
  let selectedItem: SelectedItem | null = null;
  if (design && selection) {
    if (selection.kind === 'plant') {
      const p = design.plantPlacements.find((x) => x.id === selection.id);
      if (p) {
        const info = checkResult?.plants[p.plantId];
        selectedItem = {
          kind: 'plant',
          position: p.position,
          spread: p.spread,
          name: info ? info.commonName : p.plantId,
          size: plantSizeText(p.spread),
          keep: p.keep,
        };
      }
    } else {
      const item =
        selection.kind === 'bed'
          ? design.beds.find((x) => x.id === selection.id)
          : design.structures.find((x) => x.id === selection.id);
      if (item) {
        selectedItem = {
          kind: selection.kind,
          polygon: item.polygon,
          name: item.name,
          size: sizeText(item.polygon),
          keep: item.keep,
        };
      }
    }
  }

  // The id of the kept item whose Remove was pressed, so the panel can explain. Cleared when the selection moves.
  const [keptNotice, setKeptNotice] = useState<string | null>(null);
  const selectedId = selection?.id ?? null;
  useEffect(() => {
    setKeptNotice(null);
  }, [selectedId, designId]);

  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

  // Remove the Selection: a plant or non-enclosure structure goes straight away; a bed or an enclosure asks first.
  const requestRemove = () => {
    if (!design || !selection || !selectedItem || !onRemoveItem || editBusy || dialog) return;
    const itemId = selection.id;
    if (keepUi(selectedItem).removeBlocked) {
      // A kept item is never sent to the remove route. The panel says why and offers Stop keeping.
      setKeptNotice(itemId);
      return;
    }
    if (selection.kind === 'plant') {
      onRemoveItem(itemId);
      return;
    }
    if (selection.kind === 'bed') {
      const n = plantsInBed(design, itemId);
      setDialog({
        kind: 'remove',
        itemId,
        title: 'Remove bed?',
        message:
          n === 0
            ? `Remove ${selectedItem.name}? No plants will be removed.`
            : `Remove ${selectedItem.name}? ${plural(n, 'plant', 'plants')} in this bed will also be removed.`,
      });
      return;
    }
    const structure = design.structures.find((s) => s.id === itemId);
    if (structure && styleGroupFor(structure.type) === 'enclosure') {
      const n = bedsProtectedBy(design, itemId);
      setDialog({
        kind: 'remove',
        itemId,
        title: 'Remove enclosure?',
        message:
          n === 0
            ? `Remove ${selectedItem.name}? No beds lose protection.`
            : `Remove ${selectedItem.name}? ${plural(n, 'bed', 'beds')} lose${n === 1 ? 's' : ''} protection.`,
      });
      return;
    }
    onRemoveItem(itemId);
  };

  const plantCount = design?.plantPlacements.length ?? 0;
  const requestClear = () => {
    if (!design || !onClearPlants || editBusy || dialog || plantCount === 0) return;
    setDialog({
      kind: 'clear',
      message: `Remove ${plural(plantCount, 'plant', 'plants')}? Beds and structures stay.`,
    });
  };

  // Delete key = Remove, unless focus is in a text field. Reads the latest closure through a ref.
  const requestRemoveRef = useRef(requestRemove);
  requestRemoveRef.current = requestRemove;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Delete') return;
      const t = e.target;
      if (
        t instanceof HTMLElement &&
        (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      requestRemoveRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const confirmDialog = () => {
    const d = dialog;
    setDialog(null);
    if (!d) return;
    if (d.kind === 'remove') onRemoveItem?.(d.itemId);
    else onClearPlants?.();
  };

  const legendTypes: string[] = [];
  const hasProtected = !!design && design.beds.some((b) => !!b.enclosureId);
  if (design) {
    for (const s of design.structures) {
      if (s.polygon.length < 3) continue;
      const key = typeSuffix(s.type);
      if (!legendTypes.includes(key)) legendTypes.push(key);
    }
  }

  const hasKeep =
    !!design &&
    (design.structures.some((s) => s.keep) ||
      design.beds.some((b) => b.keep) ||
      design.plantPlacements.some((p) => p.keep) ||
      (design.trees ?? []).some((t) => t.keep));
  const legendEdgings = design ? EDGING_MATERIALS.filter((m) => design.beds.some((b) => b.edging === m)) : [];
  const legendTreeKinds = design ? TREE_KINDS.filter((k) => (design.trees ?? []).some((t) => t.kind === k)) : [];
  const hasNewLegend = hasKeep || legendEdgings.length > 0 || legendTreeKinds.length > 0;

  const showShadowLegend = season === 'winter' && winterShadows !== undefined;
  const effectEntries = checkResult ? legendEntriesFor(checkResult.warnings) : [];

  const label = design ? `Plan view of design ${design.name}` : NO_DESIGN_LABEL;

  let content: ReactNode = null;
  let hoverCard: ReactNode = null;
  if (design && composed) {
    const { toScreen, scale } = composed;
    const barMetres = pickScaleBarLength(size.width, scale);
    const barPx = barMetres * scale;
    const barX = margin;
    const barY = size.height - margin / 2;
    const compassX = size.width - margin - COMPASS_LENGTH_PX;
    const compassY = margin + COMPASS_LENGTH_PX + 16;
    const drawable = design.structures.filter((s) => s.polygon.length >= 3);
    const byLayer = (a: Structure, b: Structure) => layerOf(a.type) - layerOf(b.type);
    const obstacles = drawable.filter((s) => styleGroupFor(s.type) !== 'enclosure').sort(byLayer);
    const lawns = obstacles.filter((s) => s.type === 'lawn');
    const hasLawn = lawns.length > 0;
    const groundTiers = obstacles.filter((s) => s.type !== 'lawn');
    const drawStructure = (s: Structure) =>
      renderStructure(s, toScreen, scale, isSelected('structure', s.id), () =>
        select({ kind: 'structure', id: s.id }),
      );
    const enclosures = drawable.filter((s) => styleGroupFor(s.type) === 'enclosure');
    const protectedBeds = design.beds.filter((b) => b.enclosureId && b.polygon.length >= 3);
    const drawableAreas = (design.areas ?? []).filter((a) => a.width > 0 && a.depth > 0);
    const areaPolygon = (a: Area): Point[] => [
      [a.x, a.y],
      [a.x + a.width, a.y],
      [a.x + a.width, a.y + a.depth],
      [a.x, a.y + a.depth],
    ];

    const northLabel = northLabelPlacement(design.northAngle, COMPASS_LENGTH_PX, NORTH_LABEL_OFFSET_PX);

    // Fit every bed and structure label together. Plant labels are not fitted; plants show a Hover_Card instead.
    const drawableBeds = design.beds.filter((bed) => bed.polygon.length >= 3);
    const labelRequests: LabelRequest[] = [];
    const itemSize = (polygon: Point[]) => {
      const box = boundingBox(polygon)!;
      return { width: box.width * scale, height: box.height * scale };
    };
    for (const bed of drawableBeds) {
      labelRequests.push({
        id: `bed:${bed.id}`,
        fullLabel: bed.name,
        centre: bedLabelPosition(bed, toScreen),
        startAligned: true,
        itemSizePx: itemSize(bed.polygon),
        shapeBoxPx: screenBox(bed.polygon, toScreen),
        charWidthPx: CHAR_WIDTH_SM_PX,
      });
    }
    for (const s of drawable) {
      // Fences draw no label, and an enclosure's name shows in its hover tooltip, not inside the bed (16.18).
      if (styleGroupFor(s.type) === 'fence' || styleGroupFor(s.type) === 'enclosure') continue;
      const box = boundingBox(s.polygon)!;
      labelRequests.push({
        id: `structure:${s.id}`,
        fullLabel: s.name,
        centre: structureLabelPosition(box, toScreen),
        startAligned: true,
        itemSizePx: itemSize(s.polygon),
        shapeBoxPx: screenBox(s.polygon, toScreen),
        charWidthPx: CHAR_WIDTH_XS_PX,
      });
    }
    const fittedLabels = fitAllLabels(labelRequests, size);

    // Rulers and grid come from the plan transform only. They are not label requests, hit-test targets or card anchors.
    const lotBox = boundingBox(design.lotBoundary);
    const rulerXTicks = lotBox ? rulerTicks(lotBox.width, scale, RULER_MIN_SPACING_PX) : [];
    const rulerYTicks = lotBox ? rulerTicks(lotBox.height, scale, RULER_MIN_SPACING_PX) : [];
    const gridXTicks = lotBox ? rulerTicks(lotBox.width, scale, GRID_MIN_SPACING_PX) : [];
    const gridYTicks = lotBox ? rulerTicks(lotBox.height, scale, GRID_MIN_SPACING_PX) : [];
    const [lotLeft, lotBottom] = lotBox ? toScreen([lotBox.minX, lotBox.minY]) : [0, 0];
    const [lotRight, lotTop] = lotBox ? toScreen([lotBox.minX + lotBox.width, lotBox.minY + lotBox.height]) : [0, 0];

    const shownPlacement = shownPlantId ? design.plantPlacements.find((x) => x.id === shownPlantId) : undefined;
    if (shownPlacement) {
      const info = checkResult?.plants[shownPlacement.plantId];
      const [ax, ay] = toScreen(shownPlacement.position);
      hoverCard = (
        <HoverCard
          id={HOVER_CARD_ID}
          name={info ? info.commonName : shownPlacement.plantId}
          botanicalName={info?.botanicalName}
          spread={shownPlacement.spread}
          warnings={(checkResult?.warnings ?? [])
            .filter((w) => w.placementId === shownPlacement.id)
            .map((w) => {
              const effect = warningToEffect(w.kind);
              return { effect, glyph: EFFECT_GLYPH[effect], name: EFFECT_NAME[effect], message: w.message };
            })}
          anchor={{ x: ax, y: ay }}
          panelBounds={size}
        />
      );
    }

    content = (
      <>
        <FogLayer width={size.width} height={size.height} />
        <defs>
          <pattern id="enclosure-mesh" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="8" className="plan-view__mesh-line" />
          </pattern>
          <filter id="plant-shadow-blur" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation={PLANT_SHADOW_BLUR_PX} />
          </filter>
          {/* Textures are in screen pixels (userSpaceOnUse), so the cell size does not change with zoom. */}
          <pattern id="texture-lawn" width="8" height="8" patternUnits="userSpaceOnUse">
            <path className="plan-view__texture-lawn-line" d="M1 7 L3 3 M5 8 L7 4" />
          </pattern>
          <pattern id="texture-bed" width="10" height="10" patternUnits="userSpaceOnUse">
            <circle className="plan-view__texture-bed-dot" cx="2" cy="3" r="0.9" />
            <circle className="plan-view__texture-bed-dot" cx="7" cy="2" r="0.7" />
            <circle className="plan-view__texture-bed-dot" cx="5" cy="7" r="1" />
            <circle className="plan-view__texture-bed-dot" cx="9" cy="8" r="0.7" />
          </pattern>
          <pattern id="texture-paving" width="12" height="12" patternUnits="userSpaceOnUse">
            <path className="plan-view__texture-paving-line" d="M0 0 H12 M0 0 V12" />
          </pattern>
          <pattern id="texture-roof" width="8" height="8" patternUnits="userSpaceOnUse">
            <path className="plan-view__texture-roof-line" d="M0 8 L8 0" />
          </pattern>
          <pattern id="texture-timber" width="16" height="6" patternUnits="userSpaceOnUse">
            <path className="plan-view__texture-timber-line" d="M0 0.5 H16 M8 0.5 V6" />
          </pattern>
          <pattern id="texture-gravel" width="10" height="10" patternUnits="userSpaceOnUse">
            <circle className="plan-view__texture-gravel-dot" cx="2" cy="2" r="0.8" />
            <circle className="plan-view__texture-gravel-dot" cx="7" cy="4" r="0.6" />
            <circle className="plan-view__texture-gravel-dot" cx="4" cy="8" r="0.9" />
            <circle className="plan-view__texture-gravel-dot" cx="9" cy="9" r="0.6" />
          </pattern>
          <clipPath id="grid-clip">
            <polygon points={toPointsAttr(design.lotBoundary, toScreen)} />
          </clipPath>
        </defs>
        <polygon className="plan-view__lot" points={toPointsAttr(design.lotBoundary, toScreen)} />
        {!hasLawn && (
          <polygon
            className="plan-view__texture"
            data-testid="texture-lawn"
            points={toPointsAttr(design.lotBoundary, toScreen)}
            fill="url(#texture-lawn)"
            aria-hidden="true"
            pointerEvents="none"
          />
        )}
        {lawns.map(drawStructure)}
        {drawableAreas.map((a) => (
          <g key={a.id} data-testid="area" role="img" aria-label={areaDisplayName(a.name)} pointerEvents="none">
            <polygon className="plan-view__area" points={toPointsAttr(areaPolygon(a), toScreen)} />
          </g>
        ))}
        {drawableBeds.map((bed) => (
          <g
            key={bed.id}
            data-testid="bed"
            className="plan-view__selectable"
            onDoubleClick={() => zoomToBed(bed)}
            {...selectableProps(bed.name, isSelected('bed', bed.id), () => select({ kind: 'bed', id: bed.id }))}
          >
            <polygon
              className={`plan-view__bed plan-view__bed--${bed.surface}`}
              points={toPointsAttr(bed.polygon, toScreen)}
            />
            {bed.surface === 'mulch' && (
              <polygon
                className="plan-view__texture"
                data-testid="texture-bed"
                points={toPointsAttr(bed.polygon, toScreen)}
                fill="url(#texture-bed)"
                aria-hidden="true"
                pointerEvents="none"
              />
            )}
            {bed.edging && bed.edging !== 'none' && (
              <polygon
                className={`plan-view__bed-edging plan-view__bed-edging--${bed.edging}`}
                data-testid="bed-edging"
                data-edging={bed.edging}
                points={toPointsAttr(bed.polygon, toScreen)}
                aria-hidden="true"
                pointerEvents="none"
              />
            )}
            {bed.keep && (() => {
              const b = screenBox(bed.polygon, toScreen);
              return renderKeepMarker(b.x + b.width - KEEP_MARKER_INSET_PX, b.y + KEEP_MARKER_INSET_PX);
            })()}
          </g>
        ))}
        {season === 'winter' && winterShadows && (
          <g className="plan-view__shadow-layer" data-testid="shadow-layer" aria-hidden="true" pointerEvents="none">
            {winterShadows.map((shadow) =>
              shadow.polygon.length >= 3 ? (
                <polygon
                  key={shadow.structureId}
                  className="plan-view__shadow"
                  data-structure-id={shadow.structureId}
                  points={toPointsAttr(shadow.polygon, toScreen)}
                />
              ) : null,
            )}
          </g>
        )}
        {sunMapOn && sunMap && (
          <g className="plan-view__sun-map-layer" data-testid="sun-map-layer" aria-hidden="true" pointerEvents="none">
            {sunMap.cells.map((c, i) => {
              const [x0, y0] = toScreen([c.x - sunMap.cellSize / 2, c.y + sunMap.cellSize / 2]);
              const share = Math.round(Math.max(0, Math.min(1, c.hours / SUN_MAP_MAX_HOURS)) * 100);
              return (
                <rect
                  key={i}
                  className="plan-view__sun-map-cell"
                  data-testid="sun-map-cell"
                  x={x0}
                  y={y0}
                  width={sunMap.cellSize * scale}
                  height={sunMap.cellSize * scale}
                  fill={`color-mix(in srgb, var(--color-sun-high) ${share}%, var(--color-sun-low))`}
                />
              );
            })}
          </g>
        )}
        {groundTiers.map(drawStructure)}
        {(design.windows ?? []).map((w) =>
          renderWindow(w, design.structures.find((s) => s.id === w.structureId), toScreen, scale),
        )}
        {(design.trees ?? []).map((t) => renderTree(t, toScreen, scale))}
        {enclosures.map(drawStructure)}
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
        {gridOn && lotBox && (
          <g
            className="plan-view__grid"
            data-testid="grid"
            aria-hidden="true"
            pointerEvents="none"
            clipPath="url(#grid-clip)"
          >
            {gridXTicks.map((t) => (
              <line
                key={`gx-${t.value}`}
                className="plan-view__grid-line"
                x1={lotLeft + t.position}
                y1={lotTop}
                x2={lotLeft + t.position}
                y2={lotBottom}
              />
            ))}
            {gridYTicks.map((t) => (
              <line
                key={`gy-${t.value}`}
                className="plan-view__grid-line"
                x1={lotLeft}
                y1={lotBottom - t.position}
                x2={lotRight}
                y2={lotBottom - t.position}
              />
            ))}
          </g>
        )}
        {design.plantPlacements.map((p) => {
          const [cx, cy] = toScreen(p.position);
          const radius = (p.spread * scale) / 2;
          const info = checkResult?.plants[p.plantId];
          const placementWarnings = checkResult
            ? checkResult.warnings.filter((w) => w.placementId === p.id)
            : [];
          const warningCount = placementWarnings.length;
          const mark = placementMark(placementWarnings);
          const fill = plantFillFor(placementWarnings.map((w) => w.kind));
          const eyes = hasEyes(placementWarnings);
          const warned = warningCount > 0;
          const cardShown = shownPlantId === p.id;
          const warningText = `${warningCount} ${warningCount === 1 ? 'warning' : 'warnings'}`;
          const tooltip = info
            ? `${info.commonName} (${info.botanicalName}), spread ${p.spread} m`
            : `${p.plantId}, spread ${p.spread} m`;
          // Side glyphs: the fill Effect (wilt or ghost) and the eyes Effect, beside the plant.
          const sideEffects: Effect[] = [];
          if (fill === 'brown') sideEffects.push('wilt');
          if (fill === 'ghost') sideEffects.push('ghost');
          if (eyes) sideEffects.push('eyes');
          const fillClass = fill === 'normal' ? '' : ` plan-view__plant-symbol--${fill}`;
          const form = formFor(info?.form, info?.category);
          const symbol = symbolFor(form, p.spread, p.id);
          return (
            <g
              key={p.id}
              data-testid="plant"
              className={`${warned ? 'plan-view__plant plan-view__plant--warning' : 'plan-view__plant'} plan-view__selectable`}
              data-warning-count={warned ? warningCount : undefined}
              data-fill={fill}
              {...selectableProps(info ? info.commonName : p.plantId, isSelected('plant', p.id), () =>
                select({ kind: 'plant', id: p.id }),
              )}
              aria-describedby={cardShown ? HOVER_CARD_ID : undefined}
              onPointerEnter={() => setHoveredId(p.id)}
              onPointerLeave={() => setHoveredId((cur) => (cur === p.id ? null : cur))}
              onFocus={() => setFocusedId(p.id)}
              onBlur={() => setFocusedId((cur) => (cur === p.id ? null : cur))}
            >
              <title>
                {warned
                  ? `${tooltip}. ${warningText}\n${warningTooltipText(placementWarnings)}`
                  : tooltip}
              </title>
              {symbol.outline !== '' && (
                <g
                  className="plan-view__plant-shadow"
                  transform={`translate(${cx + PLANT_SHADOW_OFFSET_PX} ${cy + PLANT_SHADOW_OFFSET_PX})`}
                  filter="url(#plant-shadow-blur)"
                  aria-hidden="true"
                  pointerEvents="none"
                >
                  <g transform={`scale(${scale})`}>
                    <path d={symbol.outline} />
                  </g>
                </g>
              )}
              <g
                className={`plan-view__plant-symbol plan-view__plant-symbol--${form}${fillClass}${
                  (fill === 'brown' && revealed(p.id, 'wilt')) || (fill === 'ghost' && revealed(p.id, 'ghost'))
                    ? ' plan-view__effect--reveal'
                    : ''
                }`}
                transform={`translate(${cx} ${cy}) scale(${scale})`}
              >
                {symbol.outline !== '' && <path className="plan-view__plant-symbol-outline" d={symbol.outline} />}
                {symbol.canopy !== '' && <path className="plan-view__plant-symbol-canopy" d={symbol.canopy} />}
                {symbol.sunlit !== '' && <path className="plan-view__plant-symbol-sunlit" d={symbol.sunlit} />}
                {symbol.branches !== '' && <path className="plan-view__plant-symbol-branches" d={symbol.branches} />}
                {symbol.highlights !== '' && <path className="plan-view__plant-symbol-highlights" d={symbol.highlights} />}
              </g>
              {sideEffects.map((effect, i) => (
                <g
                  key={effect}
                  data-testid={`effect-${effect}`}
                  className={`plan-view__effect plan-view__effect--${effect}${
                    revealed(p.id, effect) ? ' plan-view__effect--reveal' : ''
                  }`}
                  role="img"
                  aria-label={EFFECT_ALT_TEXT[effect]}
                  transform={`translate(${cx + radius + SIDE_GLYPH_GAP_PX + i * SIDE_GLYPH_STEP_PX} ${cy})`}
                >
                  <text className="plan-view__effect-glyph" aria-hidden="true">
                    {EFFECT_GLYPH[effect]}
                  </text>
                </g>
              ))}
              {p.keep && renderKeepMarker(cx + radius * 0.7, cy - radius * 0.7)}
              {cardShown && (
                <circle
                  className="plan-view__highlight"
                  data-testid="plant-highlight"
                  cx={cx}
                  cy={cy}
                  r={radius + SELECTION_GAP_PX}
                  aria-hidden="true"
                  pointerEvents="none"
                />
              )}
              {warned && (
                // The mark is centred on toScreen(position) and sized in screen pixels only.
                // Nothing inside this group is in metres, so the mark keeps its size at every zoom.
                <g
                  className={`plan-view__plant-warning-mark${
                    mark !== 'none' && revealed(p.id, mark) ? ' plan-view__effect--reveal' : ''
                  }`}
                  data-testid="plant-warning"
                  role="img"
                  aria-label={warningText}
                  transform={`translate(${cx} ${cy})`}
                >
                  {mark === 'skull' ? (
                    <SkullMark variant="plan" x={-px.skull / 2} y={-px.skull / 2} size={px.skull} />
                  ) : mark === 'bang' ? (
                    <>
                      <circle className="plan-view__plant-warning-badge" r={px.warningMark / 2} />
                      <text className="plan-view__plant-warning-glyph" x={0} y={0}>
                        !
                      </text>
                    </>
                  ) : null}
                  <text className="plan-view__plant-warning-text">{warningText}</text>
                </g>
              )}
            </g>
          );
        })}
        <g className="plan-view__label-layer" data-testid="label-layer" pointerEvents="none">
          <g data-testid="bed-labels">
            {drawableBeds.map((bed) => {
              const [lx, ly] = bedLabelPosition(bed, toScreen);
              return (
                <g key={bed.id}>
                  {renderFittedLabel('plan-view__bed-name', lx, ly, bed.name, fittedLabels.get(`bed:${bed.id}`)!)}
                </g>
              );
            })}
          </g>
          <g data-testid="structure-labels">
            {obstacles.map((s) => {
              if (styleGroupFor(s.type) === 'fence') return null;
              const box = boundingBox(s.polygon)!;
              const [lx, ly] = structureLabelPosition(box, toScreen);
              return (
                <g key={s.id}>
                  {renderFittedLabel('plan-view__structure-name', lx, ly, s.name, fittedLabels.get(`structure:${s.id}`) ?? FULL_FIT)}
                </g>
              );
            })}
          </g>
          <g data-testid="area-labels">
            {drawableAreas.map((a) => {
              const [ax, ay] = toScreen([a.x, a.y]);
              const name = areaDisplayName(a.name);
              // The label is moved or wrapped so that all of it stays inside the lot, never cut off.
              const fit = fitAreaLabel(
                name,
                ax + BED_LABEL_INSET_PX,
                lotBox ? lotLeft : 0,
                lotBox ? lotRight : size.width,
                CHAR_WIDTH_SM_PX,
              );
              const lineHeight = CHAR_WIDTH_SM_PX * LABEL_LINE_CHARS;
              const firstY = ay - BED_LABEL_INSET_PX - (fit.lines.length - 1) * lineHeight;
              return (
                <text
                  key={a.id}
                  className="plan-view__area-name"
                  data-testid="area-label"
                  aria-label={name}
                  x={fit.x}
                  y={firstY}
                >
                  {fit.lines.map((line, i) => (
                    <tspan key={i} x={fit.x} dy={i === 0 ? 0 : lineHeight}>
                      {line}
                      {i < fit.lines.length - 1 ? ' ' : ''}
                    </tspan>
                  ))}
                </text>
              );
            })}
          </g>
        {lotBox && (
          <g className="plan-view__ruler" data-testid="rulers" aria-hidden="true" pointerEvents="none">
            <g data-testid="ruler-top">
              {rulerXTicks.map((t) => {
                const x = lotLeft + t.position;
                const len = t.major ? RULER_MAJOR_TICK_PX : RULER_MINOR_TICK_PX;
                return (
                  <g key={`rt-${t.value}`} data-value={t.value} data-major={t.major ? 'true' : 'false'}>
                    <line className="plan-view__ruler-tick" x1={x} y1={lotTop - len} x2={x} y2={lotTop} />
                    {t.major && (
                      <text
                        className="plan-view__ruler-label"
                        x={x}
                        y={lotTop - len - RULER_LABEL_GAP_PX}
                        textAnchor="middle"
                      >{`${t.value} m`}</text>
                    )}
                  </g>
                );
              })}
            </g>
            <g data-testid="ruler-left">
              {rulerYTicks.map((t) => {
                const y = lotBottom - t.position;
                const len = t.major ? RULER_MAJOR_TICK_PX : RULER_MINOR_TICK_PX;
                return (
                  <g key={`rl-${t.value}`} data-value={t.value} data-major={t.major ? 'true' : 'false'}>
                    <line className="plan-view__ruler-tick" x1={lotLeft - len} y1={y} x2={lotLeft} y2={y} />
                    {t.major && (
                      <text
                        className="plan-view__ruler-label"
                        x={lotLeft - len - RULER_LABEL_GAP_PX}
                        y={y}
                        textAnchor="end"
                        dominantBaseline="middle"
                      >{`${t.value} m`}</text>
                    )}
                  </g>
                );
              })}
            </g>
          </g>
        )}
        </g>
        {selectedItem && (
          <g data-testid="selection-outline" aria-hidden="true" pointerEvents="none">
            {selectedItem.kind === 'plant' ? (
              <circle
                className="plan-view__selection-outline"
                cx={toScreen(selectedItem.position)[0]}
                cy={toScreen(selectedItem.position)[1]}
                r={(selectedItem.spread * scale) / 2 + SELECTION_GAP_PX}
              />
            ) : (
              <polygon className="plan-view__selection-outline" points={toPointsAttr(selectedItem.polygon, toScreen)} />
            )}
          </g>
        )}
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
          </g>
          {/* Outside the rotated group so the "N" stays upright at every northAngle. */}
          <text
            className="plan-view__compass-label"
            x={northLabel.x}
            y={northLabel.y}
            data-testid="compass-n"
          >
            N
          </text>
        </g>
      </>
    );
  }

  return (
    <div className="plan-view" ref={containerRef}>
      <svg
        ref={svgRef}
        className={`plan-view__svg${content ? ' plan-view__svg--pannable' : ''}${panning ? ' plan-view__svg--panning' : ''}`}
        role="img"
        aria-label={label}
        viewBox={`0 0 ${size.width || 1} ${size.height || 1}`}
        onPointerDown={content ? onPointerDown : undefined}
        onPointerMove={content ? onPointerMove : undefined}
        onPointerUp={content ? onPointerEnd : undefined}
        onPointerCancel={content ? onPointerEnd : undefined}
        onClick={content ? onSvgClick : undefined}
      >
        {content}
      </svg>
      {hoverCard}
      {content && selectedItem && (
        <SelectionPanel
          name={selectedItem.name}
          size={selectedItem.size}
          onRemove={onRemoveItem ? requestRemove : undefined}
          removeDisabled={editBusy}
          onTidy={onArrangeBed && design && selection?.kind === 'bed' ? () => { if (!editBusy) onArrangeBed(selection.id); } : undefined}
          tidyDisabled={editBusy || !design || selection?.kind !== 'bed' || plantsInBed(design, selection.id) === 0}
          panelRef={selectionPanelRef}
          kept={keepUi(selectedItem).kept}
          onStopKeeping={onSetKeep && selection ? () => { if (!editBusy) onSetKeep(selection.id, false); } : undefined}
          stopKeepingDisabled={editBusy}
          removeMessage={selection && keptNotice === selection.id ? keptRemoveMessage(selectedItem.name) : null}
        />
      )}
      {content && (onClearPlants || editError) && (
        <div className="plan-view__edit">
          {onClearPlants && (
            <button
              ref={clearButtonRef}
              type="button"
              className="plan-view__clear-plants"
              disabled={plantCount === 0 || editBusy}
              onClick={requestClear}
            >
              Clear plants
            </button>
          )}
          {editError && (
            <p className="plan-view__edit-error" role="alert">
              {editError}
            </p>
          )}
        </div>
      )}
      {content && dialog && (
        <ConfirmDialog
          title={dialog.kind === 'remove' ? dialog.title : 'Clear plants?'}
          message={dialog.message}
          confirmLabel={dialog.kind === 'remove' ? 'Remove' : 'Clear plants'}
          onConfirm={confirmDialog}
          onCancel={() => setDialog(null)}
          returnFocusRef={dialog.kind === 'remove' ? selectionPanelRef : clearButtonRef}
        />
      )}
      {content && (
        <div className="plan-view__zoom" data-testid="zoom-controls" role="group" aria-label="Zoom">
          <button type="button" className="plan-view__zoom-button" aria-label="Zoom in" onClick={() => zoomIn(panelCentre)}>
            +
          </button>
          <button type="button" className="plan-view__zoom-button" aria-label="Zoom out" onClick={() => zoomOut(panelCentre)}>
            −
          </button>
          <button type="button" className="plan-view__zoom-button" aria-label="Fit" onClick={fit}>
            Fit
          </button>
          <button type="button" className="plan-view__zoom-button" aria-label="Fit beds" onClick={fitBeds}>
            Fit beds
          </button>
          {viewMode !== undefined && onViewModeChange !== undefined && (
            <ViewToggle viewMode={viewMode} onViewModeChange={onViewModeChange} />
          )}
        </div>
      )}
      {content && (
        <div className="plan-view__season" data-testid="season-toggle">
          <div className="plan-view__season-buttons" role="group" aria-label="Season">
            <button
              type="button"
              className="plan-view__season-button"
              aria-pressed={season === 'summer'}
              onClick={() => dispatchSeason({ type: 'set', season: 'summer' })}
            >
              Summer
            </button>
            <button
              type="button"
              className="plan-view__season-button"
              aria-pressed={season === 'winter'}
              onClick={() => dispatchSeason({ type: 'set', season: 'winter' })}
            >
              Winter
            </button>
          </div>
          <button
            type="button"
            className="plan-view__grid-toggle"
            data-testid="grid-toggle"
            aria-pressed={gridOn}
            onClick={() => setGridOn((on) => !on)}
          >
            Grid
          </button>
          <button
            type="button"
            className="plan-view__sun-map-pill"
            data-testid="sun-map-toggle"
            aria-pressed={sunMapOn}
            onClick={() => setSunMapOn((on) => !on)}
          >
            Sun map
          </button>
          <LouvrePills design={design} onSetLouvres={onSetLouvres} louvreBusy={louvreBusy} louvreError={louvreError} />
          {season === 'winter' && winterShadows === undefined && (
            <p className="plan-view__season-note" role="status">
              Winter shadows are unavailable.
            </p>
          )}
        </div>
      )}
      {content && (legendTypes.length > 0 || hasProtected || hasNewLegend || effectEntries.length > 0 || showShadowLegend || sunMapOn) && (
        <details className="plan-view__legend" open>
          <summary className="plan-view__legend-summary">Legend</summary>
          <div className="plan-view__legend-body">
          {legendTypes.map((key) => (
            <div key={key} className="plan-view__legend-item">
              {/* The swatch reuses the Plan_View classes and the same mesh pattern, so both change together. */}
              <svg className="plan-view__swatch" aria-hidden="true" focusable="false" viewBox="0 0 16 12">
                {styleGroupFor(key) === 'fence' ? (
                  <line className={`plan-view__structure plan-view__structure--${key}`} x1="1" y1="6" x2="15" y2="6" />
                ) : (
                  <>
                    <rect
                      className={`plan-view__structure plan-view__structure--${key}`}
                      x="1"
                      y="1"
                      width="14"
                      height="10"
                      fill={styleGroupFor(key) === 'enclosure' ? 'url(#enclosure-mesh)' : undefined}
                    />
                    {textureFor(key) && (
                      <rect
                        className="plan-view__texture"
                        x="1"
                        y="1"
                        width="14"
                        height="10"
                        fill={textureFor(key)}
                      />
                    )}
                  </>
                )}
              </svg>
              <span>{key.replace(/_/g, ' ')}</span>
            </div>
          ))}
          {hasProtected && (
            <div className="plan-view__legend-item">
              <svg className="plan-view__swatch" aria-hidden="true" focusable="false" viewBox="0 0 16 12">
                <circle className="plan-view__protected-marker" cx="8" cy="6" r="4.5" />
              </svg>
              <span>Protected by an enclosure</span>
            </div>
          )}
          {hasKeep && (
            <div className="plan-view__legend-item" data-testid="legend-keep">
              <svg className="plan-view__swatch" aria-hidden="true" focusable="false" viewBox="0 0 16 12">
                <polygon className="plan-view__keep-marker" points="8,1 13,6 8,11 3,6" />
              </svg>
              <span>Kept item</span>
            </div>
          )}
          {legendEdgings.map((m) => (
            <div key={m} className="plan-view__legend-item" data-testid={`legend-edging-${m}`}>
              <svg className="plan-view__swatch" aria-hidden="true" focusable="false" viewBox="0 0 16 12">
                <rect className={`plan-view__bed-edging plan-view__bed-edging--${m}`} x="2" y="2" width="12" height="8" />
              </svg>
              <span>{`${m} edging`}</span>
            </div>
          ))}
          {legendTreeKinds.map((k) => (
            <div key={k} className="plan-view__legend-item" data-testid={`legend-tree-${k}`}>
              <svg className="plan-view__swatch" aria-hidden="true" focusable="false" viewBox="0 0 16 12">
                <circle className="plan-view__tree-outline" cx="8" cy="6" r="5" />
                <circle className="plan-view__tree-canopy" cx="8" cy="6" r="4" />
              </svg>
              <span>{`${k} tree`}</span>
            </div>
          ))}
          {showShadowLegend && (
            <div className="plan-view__legend-item" data-testid="legend-winter-shadow">
              <svg className="plan-view__swatch" aria-hidden="true" focusable="false" viewBox="0 0 16 12">
                <rect className="plan-view__shadow" x="1" y="1" width="14" height="10" />
              </svg>
              <span>21 June, around midday</span>
            </div>
          )}
          {sunMapOn && (
            <div className="plan-view__legend-item" data-testid="legend-sun-map">
              <span className="plan-view__sun-map-scale" aria-hidden="true" />
              <span>{SUN_MAP_LEGEND_TEXT}</span>
            </div>
          )}
          {effectEntries.map((entry) => (
            <div key={entry.effect} className="plan-view__legend-item" data-testid={`legend-effect-${entry.effect}`}>
              <span
                className={`plan-view__legend-glyph plan-view__legend-glyph--${entry.effect}`}
                aria-hidden="true"
              >
                {EFFECT_GLYPH[entry.effect]}
              </span>
              <span>{entry.text}</span>
            </div>
          ))}
          </div>
        </details>
      )}
      {!content && (
        <div className="plan-view__message" role="status">
          {NO_DESIGN_MESSAGE}
        </div>
      )}
    </div>
  );
}
