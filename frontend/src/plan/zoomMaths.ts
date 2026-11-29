import type { BoundingBox, PanelSize } from './transform';

/**
 * The zoom and pan of the Plan_View, applied on top of the base transform.
 * A base screen point (x, y) in pixels maps to (x * zoom + panX, y * zoom + panY).
 * The zoom is about the screen origin (top-left of the panel), so `zoomAround`
 * needs no panel size. Pan is in screen pixels, y down.
 */
export interface Viewport {
  zoom: number;
  panX: number;
  panY: number;
}

export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 8;

/** Zoom 1, no pan. This is the Fit viewport, because the base transform already fits the lot. */
export const DEFAULT_VIEWPORT: Viewport = { zoom: 1, panX: 0, panY: 0 };

function clampZoom(zoom: number): number {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));
}

/**
 * Zooms by `factor` around a screen point, keeping the plan point under that
 * point at the same screen position. The result zoom is clamped to
 * [ZOOM_MIN, ZOOM_MAX]. A factor that is not a positive finite number, or a
 * non-finite point, returns the viewport unchanged.
 */
export function zoomAround(
  viewport: Viewport,
  factor: number,
  screenPoint: { x: number; y: number },
): Viewport {
  if (
    !Number.isFinite(factor) ||
    factor <= 0 ||
    !Number.isFinite(screenPoint.x) ||
    !Number.isFinite(screenPoint.y)
  ) {
    return viewport;
  }
  const zoom = clampZoom(viewport.zoom * factor);
  const ratio = zoom / viewport.zoom;
  return {
    zoom,
    panX: screenPoint.x - (screenPoint.x - viewport.panX) * ratio,
    panY: screenPoint.y - (screenPoint.y - viewport.panY) * ratio,
  };
}

/** Pans by a screen-pixel delta. A non-finite delta returns the viewport unchanged. */
export function panBy(viewport: Viewport, delta: { x: number; y: number }): Viewport {
  if (!Number.isFinite(delta.x) || !Number.isFinite(delta.y)) return viewport;
  return { zoom: viewport.zoom, panX: viewport.panX + delta.x, panY: viewport.panY + delta.y };
}

/** A rectangle in base screen pixels (before zoom and pan), y down. */
export interface ScreenBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The viewport that centres `box` (base screen pixels) in the panel and makes it
 * fill the panel inside the margin. The zoom is clamped to [ZOOM_MIN, ZOOM_MAX],
 * so a tiny box stops at ZOOM_MAX. A box with no area on one axis is fitted on
 * the other axis. Invalid input (non-finite numbers, a negative size, a panel
 * with no room inside the margin) returns `current` unchanged.
 */
export function zoomToBox(
  box: ScreenBox,
  panel: PanelSize,
  margin: number,
  current: Viewport,
): Viewport {
  const values = [box.x, box.y, box.width, box.height, panel.width, panel.height, margin];
  if (!values.every(Number.isFinite) || box.width < 0 || box.height < 0 || margin < 0) return current;
  const availW = panel.width - 2 * margin;
  const availH = panel.height - 2 * margin;
  if (availW <= 0 || availH <= 0) return current;
  const ratios: number[] = [];
  if (box.width > 0) ratios.push(availW / box.width);
  if (box.height > 0) ratios.push(availH / box.height);
  const zoom = clampZoom(ratios.length > 0 ? Math.min(...ratios) : ZOOM_MAX);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  return { zoom, panX: panel.width / 2 - cx * zoom, panY: panel.height / 2 - cy * zoom };
}

/**
 * The viewport that makes the lot box fill the panel with the margin. The base
 * transform already fits the lot with that margin, so a valid box gives
 * DEFAULT_VIEWPORT. A box with zero width or height, or a panel that is too
 * small, also gives DEFAULT_VIEWPORT. Always returns a fresh copy, so applying
 * Fit again gives the same result.
 */
export function fitViewport(_box: BoundingBox, _panel: PanelSize, _margin: number): Viewport {
  return { ...DEFAULT_VIEWPORT };
}
