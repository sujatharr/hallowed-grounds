// The 3D view: a row of small pills at the top edge, the drawing, and a text equivalent.
// It only reads the Design and Check_Result. It has no write path to either (Req 13.9, 13.10).
import { Component, useCallback, useMemo, useState, type ErrorInfo, type ReactNode } from 'react';
import type { CheckResult, Design, Season } from '../api/types';
import type { SeasonAction } from '../plan/season';
import { ViewToggle, type ViewMode } from '../plan/ViewToggle';
import { bedroomView, heroView, resetView, type CameraPose } from './cameraPresets';
import { buildScene } from './sceneBuilder';
import { hoverLabelFor, sceneSummaryFor } from './sceneSummary';
import type { SceneObject } from './sceneTypes';
import { ThreeRenderer } from './ThreeRenderer';
import { useThemeMode } from './useThemeMode';
import './SceneView.css';

export interface SceneViewProps {
  design: Design | null;
  checkResult: CheckResult | null;
  season: Season;
  onSeasonChange: (action: SeasonAction) => void;
  reducedMotion: boolean;
  /** When both are supplied, the 2D / 3D toggle shows at the start of the pill row. */
  viewMode?: ViewMode;
  onViewModeChange?: (mode: ViewMode) => void;
}

const NO_WINDOW_REASON = 'Add a window to the house to use this view.';
const NO_VIEW_REASON = 'This window has no view direction yet.';
const UNAVAILABLE_MESSAGE = '3D is unavailable in this browser';
const HOVER_KINDS: ReadonlySet<SceneObject['kind']> = new Set(['bed', 'structure', 'plant', 'tree', 'window']);

interface BoundaryProps {
  children: ReactNode;
  onFailure: () => void;
}

/** Catches a thrown renderer error so the pills and the summary stay on screen (Req 2.7, 14.8). */
class RendererBoundary extends Component<BoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    this.props.onFailure();
  }

  render(): ReactNode {
    if (this.state.failed) return null;
    return this.props.children;
  }
}

export function SceneView({
  design,
  checkResult,
  season,
  onSeasonChange,
  reducedMotion,
  viewMode,
  onViewModeChange,
}: SceneViewProps) {
  const { colours, palette } = useThemeMode();
  const [hovered, setHovered] = useState<SceneObject | null>(null);
  const [failed, setFailed] = useState(false);
  const [selectedWindowId, setSelectedWindowId] = useState<string | null>(null);
  const [override, setOverride] = useState<{ designId: string; pose: CameraPose } | null>(null);

  const scene = useMemo(
    () => (design ? buildScene(design, checkResult, season, colours) : null),
    [design, checkResult, season, colours],
  );

  const designId = design?.id ?? '';
  // The hero pose is fixed per design, so a scene rebuild never moves the camera (Req 3.6, 12.6).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const hero = useMemo(() => (scene ? heroView(scene.lotBoundingBox, scene.northPageAngleDeg) : null), [designId]);

  const onHover = useCallback((object: SceneObject | null) => {
    setHovered(object && HOVER_KINDS.has(object.kind) ? object : null);
  }, []);
  const onUnavailable = useCallback(() => setFailed(true), []);

  if (!design || !scene || !hero) {
    return <p className="scene-view__empty">No design to show in 3D yet.</p>;
  }

  const windows = design.windows ?? [];
  const selectedWindow = windows.find((w) => w.id === selectedWindowId) ?? windows[0];
  const windowAngle = selectedWindow ? checkResult?.windowViews?.[selectedWindow.id] : undefined;
  const windowObject = selectedWindow
    ? scene.objects.find((o) => o.kind === 'window' && o.sourceId === selectedWindow.id)
    : undefined;
  let bedroomReason: string | null = null;
  if (!selectedWindow) bedroomReason = NO_WINDOW_REASON;
  else if (windowAngle === undefined || !windowObject) bedroomReason = NO_VIEW_REASON;

  const pose = override && override.designId === design.id ? override.pose : hero;
  const setPose = (next: CameraPose) => setOverride({ designId: design.id, pose: next });
  const cameraDisabled = failed;

  const goBedroom = () => {
    if (!windowObject || windowAngle === undefined) return;
    setPose(bedroomView(windowObject.position, windowAngle));
  };

  const summary = sceneSummaryFor(design, checkResult, season);
  const label = hovered ? hoverLabelFor(hovered) : '';

  return (
    <div className="scene-view" data-testid="scene-view">
      <div className="scene-view__pills" role="group" aria-label="3D view controls">
        {viewMode !== undefined && onViewModeChange !== undefined && (
          <ViewToggle viewMode={viewMode} onViewModeChange={onViewModeChange} buttonClassName="scene-view__pill" />
        )}
        <button
          type="button"
          className="scene-view__pill"
          disabled={cameraDisabled}
          onClick={() => setPose(resetView(scene.lotBoundingBox))}
        >
          Reset view
        </button>
        <button
          type="button"
          className="scene-view__pill"
          disabled={cameraDisabled}
          onClick={() => setPose(heroView(scene.lotBoundingBox, scene.northPageAngleDeg))}
        >
          Hero view
        </button>
        <button
          type="button"
          className="scene-view__pill"
          disabled={cameraDisabled || bedroomReason !== null}
          aria-describedby={bedroomReason ? 'scene-bedroom-reason' : undefined}
          onClick={goBedroom}
        >
          From the bedroom
        </button>
        {windows.length > 0 && (
          <select
            className="scene-view__select"
            aria-label="Window"
            value={selectedWindow?.id ?? ''}
            onChange={(e) => setSelectedWindowId(e.target.value)}
          >
            {windows.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        )}
        <div className="plan-view__season-buttons" role="group" aria-label="Season">
          <button
            type="button"
            className="plan-view__season-button"
            aria-pressed={season === 'summer'}
            onClick={() => onSeasonChange({ type: 'set', season: 'summer' })}
          >
            Summer
          </button>
          <button
            type="button"
            className="plan-view__season-button"
            aria-pressed={season === 'winter'}
            onClick={() => onSeasonChange({ type: 'set', season: 'winter' })}
          >
            Winter
          </button>
        </div>
        {bedroomReason && (
          <span id="scene-bedroom-reason" className="scene-view__reason">
            {bedroomReason}
          </span>
        )}
      </div>
      <p className="scene-view__hover-label" data-testid="scene-hover-label">
        {label}
      </p>
      <div
        className="scene-view__canvas"
        {...(failed
          ? {}
          : {
              role: 'img',
              'aria-label': `3D view of ${design.name}`,
              'aria-describedby': 'scene-summary',
            })}
      >
        {failed ? (
          <p className="scene-view__unavailable" role="status">
            {UNAVAILABLE_MESSAGE}
          </p>
        ) : (
          <RendererBoundary onFailure={onUnavailable}>
            <ThreeRenderer
              scene={scene}
              palette={palette}
              cameraPose={pose}
              designId={design.id}
              reducedMotion={reducedMotion}
              onHover={onHover}
              onWebGLUnavailable={onUnavailable}
            />
          </RendererBoundary>
        )}
      </div>
      <p id="scene-summary" className="scene-view__summary">
        {summary}
      </p>
    </div>
  );
}

export default SceneView;
