import { useRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ConfirmDialog } from './ConfirmDialog';

// Validates: Requirements 19.7, 19.13

afterEach(cleanup);

describe('ConfirmDialog', () => {
  it('shows a labelled modal dialog with the title and message', () => {
    render(<ConfirmDialog title="Remove bed?" message="Remove Herb Bed? No plants will be removed." onConfirm={() => {}} onCancel={() => {}} />);
    const dialog = screen.getByRole('dialog', { name: 'Remove bed?' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.textContent).toContain('Remove Herb Bed? No plants will be removed.');
  });

  it('moves focus into the dialog on open (the Cancel button)', () => {
    render(<ConfirmDialog title="T" message="M" onConfirm={() => {}} onCancel={() => {}} />);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }));
  });

  it('calls onConfirm and onCancel from the buttons', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<ConfirmDialog title="T" message="M" confirmLabel="Clear plants" onConfirm={onConfirm} onCancel={onCancel} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear plants' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('cancels on Escape without confirming', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<ConfirmDialog title="T" message="M" onConfirm={onConfirm} onCancel={onCancel} />);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('keeps Tab inside the dialog', () => {
    render(<ConfirmDialog title="T" message="M" onConfirm={() => {}} onCancel={() => {}} />);
    const confirm = screen.getByRole('button', { name: 'Remove' });
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    confirm.focus();
    fireEvent.keyDown(confirm, { key: 'Tab' });
    expect(document.activeElement).toBe(cancel);
    fireEvent.keyDown(cancel, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(confirm);
  });

  it('returns focus to the given element when it closes', () => {
    function Host() {
      const [open, setOpen] = useState(true);
      const panelRef = useRef<HTMLDivElement>(null);
      return (
        <div>
          <div ref={panelRef} tabIndex={-1} data-testid="panel">
            panel
          </div>
          {open && <ConfirmDialog title="T" message="M" returnFocusRef={panelRef} onConfirm={() => setOpen(false)} onCancel={() => setOpen(false)} />}
        </div>
      );
    }
    render(<Host />);
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId('panel'));
  });
});
