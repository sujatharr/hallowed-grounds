import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { SkullMark } from './SkullMark';

// Validates: Requirements 23.1, 23.4, 23.6

describe('SkullMark', () => {
  afterEach(cleanup);

  it('has the accessible name "toxic to pets" in the panel variant', () => {
    render(<SkullMark variant="panel" />);
    expect(screen.getByRole('img', { name: 'toxic to pets' })).toBeTruthy();
  });

  it('has the accessible name "toxic to pets" inside the plan SVG', () => {
    render(
      <svg>
        <SkullMark variant="plan" x={3} y={4} size={20} />
      </svg>,
    );
    const img = screen.getByRole('img', { name: 'toxic to pets' });
    expect(img.getAttribute('x')).toBe('3');
    expect(img.getAttribute('y')).toBe('4');
  });
});
