import { describe, expect, it } from 'vitest';
import { initialSaveStatus, saveStatusReducer, type SaveStatusState } from './saveStatus';

describe('saveStatusReducer', () => {
  const saved: SaveStatusState = { text: 'Saved', previousText: 'Saved' };

  it('shows "Saving…" during a request', () => {
    expect(saveStatusReducer(initialSaveStatus, { type: 'request_started' }).text).toBe('Saving…');
  });

  it('shows "Saved" after a successful design change', () => {
    const s = saveStatusReducer(initialSaveStatus, { type: 'request_started' });
    expect(saveStatusReducer(s, { type: 'request_succeeded', isDesignChange: true }).text).toBe('Saved');
  });

  it('restores the earlier text after a success with no design change', () => {
    const s = saveStatusReducer(saved, { type: 'request_started' });
    expect(saveStatusReducer(s, { type: 'request_succeeded', isDesignChange: false }).text).toBe('Saved');
  });

  it('restores the earlier text after a failed request', () => {
    const s = saveStatusReducer(saved, { type: 'request_started' });
    expect(saveStatusReducer(s, { type: 'request_failed' }).text).toBe('Saved');
  });

  it('keeps the original previousText when a second request starts while saving', () => {
    const first = saveStatusReducer(saved, { type: 'request_started' });
    const second = saveStatusReducer(first, { type: 'request_started' });
    expect(second).toEqual({ text: 'Saving…', previousText: 'Saved' });
    expect(saveStatusReducer(second, { type: 'request_failed' }).text).toBe('Saved');
    expect(saveStatusReducer(second, { type: 'request_succeeded', isDesignChange: false }).text).toBe('Saved');
  });
});
