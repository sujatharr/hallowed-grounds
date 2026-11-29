import { useCallback, useRef, useState } from 'react';
import type { BoundingBox, PanelSize } from './transform';
import {
  DEFAULT_VIEWPORT,
  fitViewport,
  panBy,
  zoomAround,
  type Viewport,
} from './zoomMaths';

/** The factor one press of "+" multiplies the zoom by. "−" divides by it. */
export const ZOOM_STEP = 1.25;

/** What `fit` needs to compute the Fit viewport. */
export interface FitInputs {
  box: BoundingBox;
  panel: PanelSize;
  margin: number;
}

export interface UseViewport {
  viewport: Viewport;
  /** Zooms in one fixed step around `center` (the panel centre; the origin if omitted). */
  zoomIn: (center?: { x: number; y: number }) => void;
  /** Zooms out one fixed step around `center` (the panel centre; the origin if omitted). */
  zoomOut: (center?: { x: number; y: number }) => void;
  /** Zooms by `factor` around a screen point (wheel and pinch). */
  zoomBy: (factor: number, point: { x: number; y: number }) => void;
  /** Pans by a screen-pixel delta. */
  pan: (delta: { x: number; y: number }) => void;
  /** Resets to the Fit viewport. */
  fit: () => void;
  /** Replaces the viewport with the result of `compute(current)`. Applied immediately, never animated. */
  setTo: (compute: (current: Viewport) => Viewport) => void;
}

/**
 * Holds the zoom and pan of the Plan_View. The viewport returns to Fit whenever
 * `designId` changes. `fitInputs` is optional; without it Fit is DEFAULT_VIEWPORT.
 */
export function useViewport(designId: string | null | undefined, fitInputs?: FitInputs): UseViewport {
  const [viewport, setViewport] = useState<Viewport>(DEFAULT_VIEWPORT);
  const [seenDesignId, setSeenDesignId] = useState(designId);

  const fitRef = useRef(fitInputs);
  fitRef.current = fitInputs;

  const computeFit = useCallback((): Viewport => {
    const f = fitRef.current;
    return f ? fitViewport(f.box, f.panel, f.margin) : { ...DEFAULT_VIEWPORT };
  }, []);

  // Reset during render so the old design's zoom is never painted on the new one.
  if (designId !== seenDesignId) {
    setSeenDesignId(designId);
    setViewport(computeFit());
  }

  const zoomBy = useCallback((factor: number, point: { x: number; y: number }) => {
    setViewport((v) => zoomAround(v, factor, point));
  }, []);

  const zoomIn = useCallback(
    (center: { x: number; y: number } = { x: 0, y: 0 }) => zoomBy(ZOOM_STEP, center),
    [zoomBy],
  );
  const zoomOut = useCallback(
    (center: { x: number; y: number } = { x: 0, y: 0 }) => zoomBy(1 / ZOOM_STEP, center),
    [zoomBy],
  );
  const pan = useCallback((delta: { x: number; y: number }) => {
    setViewport((v) => panBy(v, delta));
  }, []);
  const fit = useCallback(() => setViewport(computeFit()), [computeFit]);

  const setTo = useCallback((compute: (current: Viewport) => Viewport) => {
    setViewport((v) => compute(v));
  }, []);

  return { viewport, zoomIn, zoomOut, zoomBy, pan, fit, setTo };
}
