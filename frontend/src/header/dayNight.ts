export type ThemeMode = 'day' | 'night';

export const THEME_STORAGE_KEY = 'hallowed-grounds.theme';

/** Reads the stored mode. Anything other than "day" or "night" (or no storage) means Night. */
export function readStoredTheme(): ThemeMode {
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) === 'day' ? 'day' : 'night';
  } catch {
    return 'night';
  }
}

export function storeTheme(mode: ThemeMode): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // Storage may be blocked; the choice then lasts for this page load only.
  }
}

/** Sets the data attribute that the Theme_File keys its day palette on. */
export function applyTheme(mode: ThemeMode): void {
  document.documentElement.setAttribute('data-theme', mode);
}
