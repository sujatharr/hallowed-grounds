// Open/closed state of the three collapsible panels. Pure, no React.

export type PanelId = 'chat' | 'warnings' | 'shopping'

export type PanelState = Record<PanelId, boolean>

export type PanelAction =
  | { type: 'toggle'; panel: PanelId }
  | { type: 'open'; panel: PanelId }

export const INITIAL_PANEL_STATE: PanelState = {
  chat: true,
  warnings: true,
  shopping: true,
}

export function panelReducer(state: PanelState, action: PanelAction): PanelState {
  switch (action.type) {
    case 'toggle':
      return { ...state, [action.panel]: !state[action.panel] }
    case 'open':
      if (state[action.panel]) return state
      return { ...state, [action.panel]: true }
  }
}
