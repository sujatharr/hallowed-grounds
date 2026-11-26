import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

// Vitest globals are off, so RTL's automatic cleanup is not registered. Do it here.
afterEach(() => {
  cleanup();
});

// jsdom has no ResizeObserver. This stub never fires callbacks; tests that need
// a panel size can replace it with their own implementation.
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
}
