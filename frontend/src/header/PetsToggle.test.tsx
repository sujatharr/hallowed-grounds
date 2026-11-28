import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Design } from '../api/types';
import { PetsToggle } from './PetsToggle';

function design(hasPets?: boolean): Design {
  return {
    id: 'a',
    name: 'A',
    postcode: '2000',
    northAngle: 0,
    lotBoundary: [],
    structures: [],
    beds: [],
    plantPlacements: [],
    hasPets,
  } as Design;
}

const box = () => screen.getByRole('checkbox', { name: 'Pets' }) as HTMLInputElement;

describe('PetsToggle', () => {
  afterEach(cleanup);

  it('reflects hasPets and is disabled with no Design', () => {
    const { rerender } = render(<PetsToggle design={null} onChange={vi.fn()} />);
    expect(box().disabled).toBe(true);
    expect(box().checked).toBe(false);
    rerender(<PetsToggle design={design(true)} onChange={vi.fn()} />);
    expect(box().checked).toBe(true);
    expect(box().disabled).toBe(false);
    rerender(<PetsToggle design={design(undefined)} onChange={vi.fn()} />);
    expect(box().checked).toBe(false);
  });

  it('calls the handler with the new value, is disabled while pending, then enabled again', async () => {
    let resolve!: () => void;
    const onChange = vi.fn(() => new Promise<void>((r) => (resolve = r)));
    render(<PetsToggle design={design(false)} onChange={onChange} />);
    fireEvent.click(box());
    expect(onChange).toHaveBeenCalledWith(true);
    await waitFor(() => expect(box().disabled).toBe(true));
    resolve();
    await waitFor(() => expect(box().disabled).toBe(false));
    expect(box().checked).toBe(false);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps the displayed value and shows an error on failure', async () => {
    const onChange = vi.fn().mockRejectedValue(new Error('Could not save pets.'));
    render(<PetsToggle design={design(false)} onChange={onChange} />);
    fireEvent.click(box());
    expect((await screen.findByRole('alert')).textContent).toBe('Could not save pets.');
    expect(box().checked).toBe(false);
    expect(box().disabled).toBe(false);
  });
});
