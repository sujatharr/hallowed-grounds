import { describe, expect, it } from 'vitest';
import { mapErrorMessage } from './errorMessage';

const DEMO_MESSAGE = 'This is a demo design; make a draft to change it';

describe('mapErrorMessage 403', () => {
  it('uses the demo message when the body is empty', () => {
    expect(mapErrorMessage(403, '')).toBe(DEMO_MESSAGE);
  });

  it('uses the demo message for whitespace or missing body text', () => {
    expect(mapErrorMessage(403, '   \n\t')).toBe(DEMO_MESSAGE);
    expect(mapErrorMessage(403, null)).toBe(DEMO_MESSAGE);
    expect(mapErrorMessage(403, undefined)).toBe(DEMO_MESSAGE);
  });

  it('still prefers backend text when present', () => {
    expect(mapErrorMessage(403, 'Custom backend text')).toBe('Custom backend text');
  });
});
