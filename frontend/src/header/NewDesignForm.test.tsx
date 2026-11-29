import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ApiError } from '../api/errors';
import type { Design } from '../api/types';

vi.mock('../api/client', () => ({ createDesign: vi.fn() }));

import { createDesign } from '../api/client';
import { NewDesignForm } from './NewDesignForm';

const mockCreate = vi.mocked(createDesign);

const design: Design = {
  id: 'd1',
  name: 'Front yard',
  postcode: '3000',
  northAngle: 90,
  lotBoundary: [],
  structures: [],
  beds: [],
  plantPlacements: [],
};

const valid = {
  Name: 'Front yard',
  Postcode: '3000',
  'Lot width (m)': '12.5',
  'Lot depth (m)': '30',
  'North angle (°)': '90',
};

function fill(values: Record<string, string>) {
  for (const [label, value] of Object.entries(values)) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
}

function submit() {
  fireEvent.click(screen.getByRole('button', { name: /create design/i }));
}

describe('NewDesignForm', () => {
  let onCreated: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockCreate.mockReset();
    onCreated = vi.fn();
    render(<NewDesignForm onCreated={onCreated} />);
  });

  afterEach(() => cleanup());

  const invalidCases: [string, Record<string, string>, RegExp][] = [
    ['blank name', { Name: '   ' }, /name/i],
    ['postcode not 4 digits', { Postcode: '300' }, /postcode/i],
    ['postcode with letters', { Postcode: '30a0' }, /postcode/i],
    ['lot width zero', { 'Lot width (m)': '0' }, /lot width/i],
    ['lot width not a number', { 'Lot width (m)': 'abc' }, /lot width/i],
    ['lot depth negative', { 'Lot depth (m)': '-5' }, /lot depth/i],
    ['lot depth blank', { 'Lot depth (m)': '' }, /lot depth/i],
    ['north angle 360', { 'North angle (°)': '360' }, /north angle/i],
    ['north angle negative', { 'North angle (°)': '-1' }, /north angle/i],
  ];

  it.each(invalidCases)('%s blocks the request and names the field', (_n, override, pattern) => {
    fill({ ...valid, ...override });
    submit();
    expect(mockCreate).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(pattern);
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('sends the expected body for valid values and calls onCreated', async () => {
    mockCreate.mockResolvedValue(design);
    fill(valid);
    submit();
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(design));
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockCreate).toHaveBeenCalledWith({
      name: 'Front yard',
      postcode: '3000',
      lotWidth: 12.5,
      lotDepth: 30,
      northAngle: 90,
    });
  });

  it('resets every field and clears messages after a successful create', async () => {
    mockCreate.mockRejectedValueOnce(new ApiError({ kind: 'bad_request', message: 'Postcode unknown' }));
    fill(valid);
    submit();
    await screen.findByRole('alert');
    mockCreate.mockResolvedValueOnce(design);
    submit();
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(design));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    const expected = { Name: '', Postcode: '', 'Lot width (m)': '', 'Lot depth (m)': '', 'North angle (°)': '0' };
    for (const [label, value] of Object.entries(expected)) {
      expect((screen.getByLabelText(label) as HTMLInputElement).value).toBe(value);
    }
  });

  it('shows the error and keeps entered values when the request fails', async () => {
    mockCreate.mockRejectedValue(new ApiError({ kind: 'bad_request', message: 'Postcode unknown' }));
    fill(valid);
    submit();
    expect((await screen.findByRole('alert')).textContent).toBe('Postcode unknown');
    expect(onCreated).not.toHaveBeenCalled();
    for (const [label, value] of Object.entries(valid)) {
      expect((screen.getByLabelText(label) as HTMLInputElement).value).toBe(value);
    }
    expect((screen.getByRole('button', { name: /create design/i }) as HTMLButtonElement).disabled).toBe(false);
  });
});
