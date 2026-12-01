// Pure Save_Status reducer for the header. No React.

export type SaveStatusText = '' | 'Saving…' | 'Saved';

export interface SaveStatusState {
  /** Text shown now: '', 'Saving…' or 'Saved'. */
  text: SaveStatusText;
  /** Text to restore if the in-flight request turns out not to be a Design_Change. */
  previousText: SaveStatusText;
}

export type SaveStatusAction =
  | { type: 'request_started' }
  | { type: 'request_succeeded'; isDesignChange: boolean }
  | { type: 'request_failed' }
  | { type: 'design_loaded' };

export const initialSaveStatus: SaveStatusState = { text: '', previousText: '' };

export function saveStatusReducer(
  state: SaveStatusState,
  action: SaveStatusAction,
): SaveStatusState {
  switch (action.type) {
    case 'request_started':
      return {
        text: 'Saving…',
        previousText: state.text === 'Saving…' ? state.previousText : state.text,
      };
    case 'request_succeeded':
      return action.isDesignChange
        ? { text: 'Saved', previousText: 'Saved' }
        : { text: state.previousText, previousText: state.previousText };
    case 'request_failed':
      return { text: state.previousText, previousText: state.previousText };
    case 'design_loaded':
      return { text: '', previousText: '' };
  }
}
