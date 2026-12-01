// Tests for the header access code field (demo-protection task 14.1).
// Requirements: 1.11, 1.12, 1.13, 5.12
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { clearAccessCode, getAccessCode } from '../access/accessCode';
import { AccessCodeField } from './AccessCodeField';

const CODE = 'open-sesame-123';

function type(value: string): void {
  fireEvent.change(screen.getByPlaceholderText('Enter access code'), { target: { value } });
}

function save(): void {
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
}

beforeEach(() => {
  clearAccessCode();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  clearAccessCode();
  window.sessionStorage.clear();
});

describe('AccessCodeField', () => {
  it('shows a masked field with the placeholder and a Save button when no code is stored', () => {
    render(<AccessCodeField />);
    const input = screen.getByPlaceholderText('Enter access code') as HTMLInputElement;
    expect(input.type).toBe('password');
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
    expect(screen.queryByText('Access code set')).toBeNull();
  });

  it('stores the code on Save and then shows "Access code set" with a Clear button, never the code', () => {
    const { container } = render(<AccessCodeField />);
    type(CODE);
    save();

    expect(getAccessCode()).toBe(CODE);
    expect(screen.getByText('Access code set')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Clear' })).toBeTruthy();
    expect(screen.queryByPlaceholderText('Enter access code')).toBeNull();
    expect(container.textContent).not.toContain(CODE);
    expect(container.innerHTML).not.toContain(CODE);
  });

  it('removes the code on Clear and shows the empty field again', () => {
    render(<AccessCodeField />);
    type(CODE);
    save();
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));

    expect(getAccessCode()).toBe('');
    const input = screen.getByPlaceholderText('Enter access code') as HTMLInputElement;
    expect(input.value).toBe('');
    expect(screen.queryByText('Access code set')).toBeNull();
  });

  it('starts in the "set" state when a code is already stored', () => {
    window.sessionStorage.setItem('hg.accessCode', CODE);
    const { container } = render(<AccessCodeField />);
    expect(screen.getByText('Access code set')).toBeTruthy();
    expect(container.innerHTML).not.toContain(CODE);
  });

  it('works when sessionStorage throws (code kept in memory)', () => {
    const boom = () => {
      throw new Error('storage blocked');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(boom);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(boom);
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(boom);

    const { container } = render(<AccessCodeField />);
    type(CODE);
    save();
    expect(getAccessCode()).toBe(CODE);
    expect(screen.getByText('Access code set')).toBeTruthy();
    expect(container.innerHTML).not.toContain(CODE);

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(getAccessCode()).toBe('');
    expect(screen.getByPlaceholderText('Enter access code')).toBeTruthy();
  });
});
