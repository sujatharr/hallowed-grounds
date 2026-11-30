// Requirements 9.6, 9.7, 9.9, 9.10
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { act, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readColourMap, readRendererPalette } from './sceneColours';
import { useThemeMode, type ThemeState } from './useThemeMode';

const here = dirname(fileURLToPath(import.meta.url));

let style: HTMLStyleElement;

beforeEach(() => {
  style = document.createElement('style');
  style.textContent = readFileSync(join(here, '..', 'styles', 'theme.css'), 'utf8');
  document.head.appendChild(style);
});

afterEach(() => {
  document.documentElement.removeAttribute('data-theme');
  style.remove();
});

function setTheme(theme: 'night' | 'day'): void {
  if (theme === 'day') document.documentElement.setAttribute('data-theme', 'day');
  else document.documentElement.removeAttribute('data-theme');
}

describe('useThemeMode', () => {
  it('follows data-theme flips Night -> Day -> Night with matching colours and palette', async () => {
    let latest!: ThemeState;
    function Probe() {
      latest = useThemeMode();
      return null;
    }
    render(<Probe />);

    const nightColours = readColourMap();
    const nightPalette = readRendererPalette();
    expect(latest.mode).toBe('night');
    expect(latest.colours).toEqual(nightColours);
    expect(latest.palette).toEqual(nightPalette);

    act(() => setTheme('day'));
    await waitFor(() => expect(latest.mode).toBe('day'));
    const dayColours = readColourMap();
    const dayPalette = readRendererPalette();
    expect(latest.colours).toEqual(dayColours);
    expect(latest.palette).toEqual(dayPalette);
    expect(dayPalette.fogColour).not.toBe(nightPalette.fogColour);
    expect(dayPalette.background).not.toBe(nightPalette.background);
    expect(Object.keys(dayColours).some((k) => dayColours[k] !== nightColours[k])).toBe(true);

    act(() => setTheme('night'));
    await waitFor(() => expect(latest.mode).toBe('night'));
    expect(latest.colours).toEqual(nightColours);
    expect(latest.palette).toEqual(nightPalette);
  });

  it('disconnects its MutationObserver on unmount and ignores later data-theme flips', async () => {
    const disconnectSpy = vi.spyOn(MutationObserver.prototype, 'disconnect');
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      let renders = 0;
      function Probe() {
        useThemeMode();
        renders += 1;
        return null;
      }
      const { unmount } = render(<Probe />);
      expect(disconnectSpy).not.toHaveBeenCalled();
      const rendersBeforeUnmount = renders;

      unmount();
      expect(disconnectSpy).toHaveBeenCalledTimes(1);

      act(() => setTheme('day'));
      // Let any pending mutation records be delivered.
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(renders).toBe(rendersBeforeUnmount);
      expect(errorSpy).not.toHaveBeenCalled();
    } finally {
      disconnectSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });
});
