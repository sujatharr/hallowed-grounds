import { describe, it, expect } from 'vitest'
import fc from 'fast-check'
import {
  loadPanelState,
  savePanelState,
  PANEL_STORAGE_KEY,
  type PanelStorage,
} from './panelStorage'

const ALL_OPEN = { chat: true, warnings: true, shopping: true }

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  const storage: PanelStorage = {
    getItem: (k) => (data.has(k) ? (data.get(k) as string) : null),
    setItem: (k, v) => {
      data.set(k, v)
    },
  }
  return { storage, data }
}

function storageWith(raw: string): PanelStorage {
  return fakeStorage({ [PANEL_STORAGE_KEY]: raw }).storage
}

const panelStateArb = fc.record({
  chat: fc.boolean(),
  warnings: fc.boolean(),
  shopping: fc.boolean(),
})

describe('panelStorage properties', () => {
  /** **Validates: Requirements 17.1, 17.2, 17.7, 17.8** */
  it('Property 8: load after save returns the saved state, writing only the one key', () => {
    fc.assert(
      fc.property(panelStateArb, (state) => {
        const { storage, data } = fakeStorage()
        savePanelState(storage, state)
        expect(loadPanelState(storage)).toEqual(state)
        expect([...data.keys()]).toEqual([PANEL_STORAGE_KEY])
      }),
      { numRuns: 20 },
    )
  })

  /** **Validates: Requirements 17.3, 17.4, 17.5, 17.6, 12.12** */
  it('Property 9: invalid stored values load as all open', () => {
    const invalidArb = fc.oneof(
      fc.string().filter((s) => {
        try {
          const v = JSON.parse(s)
          return typeof v !== 'object' || v === null || Array.isArray(v)
        } catch {
          return true
        }
      }),
      fc.array(fc.boolean()).map((a) => JSON.stringify(a)),
      fc.double().map((n) => JSON.stringify(n)),
      fc.constant('null'),
      fc
        .record({
          chat: fc.anything(),
          warnings: fc.anything(),
          shopping: fc.anything(),
        })
        .filter(
          (o) =>
            typeof o.chat !== 'boolean' ||
            typeof o.warnings !== 'boolean' ||
            typeof o.shopping !== 'boolean',
        )
        .map((o) => JSON.stringify(o)),
    )
    fc.assert(
      fc.property(invalidArb, (raw) => {
        expect(loadPanelState(storageWith(raw))).toEqual(ALL_OPEN)
      }),
      { numRuns: 20 },
    )
  })
})

describe('panelStorage examples', () => {
  it('missing key gives all open', () => {
    expect(loadPanelState(fakeStorage().storage)).toEqual(ALL_OPEN)
  })

  it('invalid JSON gives all open', () => {
    expect(loadPanelState(storageWith('{not json'))).toEqual(ALL_OPEN)
  })

  it('non-object values give all open', () => {
    for (const raw of ['42', '"x"', 'null', '[true,true,true]']) {
      expect(loadPanelState(storageWith(raw))).toEqual(ALL_OPEN)
    }
  })

  it('wrong field type gives all open', () => {
    expect(
      loadPanelState(storageWith('{"chat":false,"warnings":"no","shopping":false}')),
    ).toEqual(ALL_OPEN)
    expect(loadPanelState(storageWith('{"chat":false,"warnings":false}'))).toEqual(ALL_OPEN)
  })

  it('reads a valid stored state', () => {
    expect(
      loadPanelState(storageWith('{"chat":false,"warnings":true,"shopping":false}')),
    ).toEqual({ chat: false, warnings: true, shopping: false })
  })

  it('throwing getItem gives all open without throwing', () => {
    const storage: PanelStorage = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {},
    }
    expect(loadPanelState(storage)).toEqual(ALL_OPEN)
  })

  it('throwing setItem does not throw', () => {
    const storage: PanelStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('full')
      },
    }
    expect(() => savePanelState(storage, ALL_OPEN)).not.toThrow()
  })

  it('null storage is tolerated', () => {
    expect(loadPanelState(null)).toEqual(ALL_OPEN)
    expect(() => savePanelState(null, ALL_OPEN)).not.toThrow()
  })
})
