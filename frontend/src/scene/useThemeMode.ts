// Tracks the document's `data-theme` and re-reads the scene colours and renderer palette when it
// changes. Touches only its own state: Design, Check_Result, Season and camera are not involved.
import { useEffect, useState } from 'react';
import { readColourMap, readRendererPalette, type RendererPalette } from './sceneColours';
import type { ColourMap } from './sceneTypes';

export type SceneThemeMode = 'night' | 'day';

export interface ThemeState {
  mode: SceneThemeMode;
  colours: ColourMap;
  palette: RendererPalette;
}

function readMode(): SceneThemeMode {
  return document.documentElement.getAttribute('data-theme') === 'day' ? 'day' : 'night';
}

function readState(): ThemeState {
  return { mode: readMode(), colours: readColourMap(), palette: readRendererPalette() };
}

export function useThemeMode(): ThemeState {
  const [state, setState] = useState<ThemeState>(readState);

  useEffect(() => {
    const observer = new MutationObserver(() => {
      const mode = readMode();
      setState((prev) => (prev.mode === mode ? prev : readState()));
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    // The attribute may have changed between first render and effect setup.
    const mode = readMode();
    setState((prev) => (prev.mode === mode ? prev : readState()));
    return () => observer.disconnect();
  }, []);

  return state;
}
