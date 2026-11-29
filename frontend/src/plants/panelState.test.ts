import { describe, expect, it } from 'vitest'
import { INITIAL_PANEL_STATE, panelReducer, type PanelId } from './panelState'

const IDS: PanelId[] = ['chat', 'warnings', 'shopping']

describe('panelReducer', () => {
  it('starts with every panel open', () => {
    expect(INITIAL_PANEL_STATE).toEqual({ chat: true, warnings: true, shopping: true })
  })

  it.each(IDS)('toggle flips only the %s panel', (id) => {
    const closed = panelReducer(INITIAL_PANEL_STATE, { type: 'toggle', panel: id })
    for (const other of IDS) {
      expect(closed[other]).toBe(other === id ? false : true)
    }
    expect(panelReducer(closed, { type: 'toggle', panel: id })).toEqual(INITIAL_PANEL_STATE)
  })

  it.each(IDS)('open is idempotent for %s', (id) => {
    const closed = panelReducer(INITIAL_PANEL_STATE, { type: 'toggle', panel: id })
    const once = panelReducer(closed, { type: 'open', panel: id })
    const twice = panelReducer(once, { type: 'open', panel: id })
    expect(once).toEqual(INITIAL_PANEL_STATE)
    expect(twice).toEqual(once)
  })

  it('does not mutate the input state', () => {
    const state = { ...INITIAL_PANEL_STATE }
    panelReducer(state, { type: 'toggle', panel: 'chat' })
    expect(state).toEqual(INITIAL_PANEL_STATE)
  })
})
