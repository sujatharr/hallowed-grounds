// Access code store (demo-protection). Pure TypeScript, no React.
// The code lives in sessionStorage under KEY. A module-level memory value
// always holds the latest code, so it still works when storage is blocked.
// The code is never logged and never placed in a URL.

export const ACCESS_HEADER = 'X-Access-Code';

const KEY = 'hg.accessCode';

let memoryCode = '';
const listeners = new Set<() => void>();

function notify(): void {
  for (const fn of [...listeners]) fn();
}

export function getAccessCode(): string {
  try {
    const stored = window.sessionStorage.getItem(KEY);
    if (stored) return stored;
  } catch {
    // Storage blocked: use the in-memory value.
  }
  return memoryCode;
}

export function setAccessCode(code: string): void {
  memoryCode = code;
  try {
    window.sessionStorage.setItem(KEY, code);
  } catch {
    // Storage blocked: the code stays in memory for this page.
  }
  notify();
}

export function clearAccessCode(): void {
  memoryCode = '';
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // Storage blocked: memory is already cleared.
  }
  notify();
}

export function hasAccessCode(): boolean {
  return getAccessCode() !== '';
}

export function subscribeAccessCode(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
