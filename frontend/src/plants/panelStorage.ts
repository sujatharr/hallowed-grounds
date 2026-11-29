// Load and save the open state of the three collapsible panels.
// Pure and injectable: no React, no DOM, no window. Callers pass the storage.

import { INITIAL_PANEL_STATE, type PanelState } from './panelState'

export const PANEL_STORAGE_KEY = 'hallowed-grounds:panel-state'

export interface PanelStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export function loadPanelState(storage: PanelStorage | null | undefined): PanelState {
  try {
    if (!storage) return { ...INITIAL_PANEL_STATE }
    const raw = storage.getItem(PANEL_STORAGE_KEY)
    if (raw === null || raw === undefined) return { ...INITIAL_PANEL_STATE }
    const value: unknown = JSON.parse(raw)
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return { ...INITIAL_PANEL_STATE }
    }
    const { chat, warnings, shopping } = value as Record<string, unknown>
    if (
      typeof chat !== 'boolean' ||
      typeof warnings !== 'boolean' ||
      typeof shopping !== 'boolean'
    ) {
      return { ...INITIAL_PANEL_STATE }
    }
    return { chat, warnings, shopping }
  } catch {
    return { ...INITIAL_PANEL_STATE }
  }
}

export function savePanelState(
  storage: PanelStorage | null | undefined,
  state: PanelState,
): void {
  try {
    if (!storage) return
    const { chat, warnings, shopping } = state
    storage.setItem(PANEL_STORAGE_KEY, JSON.stringify({ chat, warnings, shopping }))
  } catch {
    // Storage may be full or blocked. The panels still work without persistence.
  }
}
