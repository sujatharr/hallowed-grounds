// Feature: designer-polish. **Validates: Requirements 10.5, 10.6**
import { describe, expect, it } from 'vitest';
import { LABEL_CHAR_PX, LABEL_PAD_PX, estimateLabelWidth, labelVisible } from './labelLayout';

describe('estimateLabelWidth', () => {
  it('grows with the number of characters', () => {
    expect(estimateLabelWidth('abcd')).toBe(4 * LABEL_CHAR_PX);
    expect(estimateLabelWidth('')).toBe(0);
  });
});

describe('labelVisible', () => {
  const text = 100;

  it('shows a label whose text and padding fit the footprint on screen', () => {
    expect(labelVisible(text, text + 2 * LABEL_PAD_PX, true)).toBe(true);
    expect(labelVisible(text, 400, true)).toBe(true);
  });

  it('hides a label that is wider than the footprint minus padding', () => {
    expect(labelVisible(text, text + 2 * LABEL_PAD_PX - 0.5, true)).toBe(false);
    expect(labelVisible(text, 50, true)).toBe(false);
    expect(labelVisible(text, 0, true)).toBe(false);
  });

  it('hides a label whose anchor is behind the camera, however much room there is', () => {
    expect(labelVisible(text, 1000, false)).toBe(false);
  });

  it('changes with the footprint on screen: a label can appear when the camera moves closer', () => {
    expect(labelVisible(text, 80, true)).toBe(false);
    expect(labelVisible(text, 160, true)).toBe(true);
  });

  it('does not show an empty label', () => {
    expect(labelVisible(0, 500, true)).toBe(false);
  });
});
