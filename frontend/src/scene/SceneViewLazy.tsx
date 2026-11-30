// Loads the 3D view on demand so `three` stays out of the main bundle (Req 2.3-2.6).
// This file must not statically import SceneView, ThreeRenderer or `three`.
import { Component, Suspense, lazy, useCallback, useState, type ReactNode } from 'react';
import type { SceneViewProps } from './SceneView';

const loadSceneView = () => lazy(() => import('./SceneView'));

interface BoundaryProps {
  children: ReactNode;
  onRetry: () => void;
}

/** Catches a failed chunk load and shows a plain message with a Retry control. */
class ChunkLoadBoundary extends Component<BoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  render(): ReactNode {
    if (this.state.failed) {
      return (
        <div role="alert">
          <p>The 3D view could not be loaded.</p>
          <button type="button" onClick={this.props.onRetry}>
            Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function SceneViewLazy(props: SceneViewProps) {
  // React.lazy caches a rejected promise, so Retry builds a fresh lazy component
  // (a new import() call) and remounts the boundary through a new key.
  const [attempt, setAttempt] = useState<{ id: number; View: ReturnType<typeof loadSceneView> }>(() => ({
    id: 0,
    View: loadSceneView(),
  }));
  const retry = useCallback(() => {
    setAttempt((prev) => ({ id: prev.id + 1, View: loadSceneView() }));
  }, []);
  const { View } = attempt;

  return (
    <ChunkLoadBoundary key={attempt.id} onRetry={retry}>
      <Suspense fallback={<p role="status">Loading 3D view…</p>}>
        <View {...props} />
      </Suspense>
    </ChunkLoadBoundary>
  );
}

export default SceneViewLazy;
