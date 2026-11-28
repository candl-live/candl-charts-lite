import { describe, expect, it } from 'vitest'
import type { ChartChrome } from '../chrome'
import type { MenuEntry, MenuItem } from './menu'
import { chartMenuEntries } from './menu-entries'

// The chart's right-click menu, built for each mix of drawings and indicators: items that
// don't apply are left out, and no group is left empty.

interface Mix { drawings?: number; indicators?: number; tools?: boolean; clipboard?: boolean; locked?: boolean }

function chrome({ drawings = 0, indicators = 0, tools = true, clipboard = false, locked = false }: Mix = {}): ChartChrome {
  const layer = {
    getClearableDrawingCount: () => drawings,
    hasClipboard: () => clipboard,
    pasteClipboard: () => undefined,
    cursorLockTime: () => (locked ? 1 : null),
    setCursorLock: () => undefined,
    timeAtX: () => 1,
  }
  const chart = {
    getIndicators: () => Array.from({ length: indicators }, (_, i) => ({ id: `i${i}` })),
    setRightBar: () => undefined,
    clearDrawings: () => undefined,
    removeIndicator: () => undefined,
    openChartSettings: () => undefined,
  }
  return { host: { chart, drawings: () => (tools ? layer : null), surface: { resetView: () => undefined } }, options: {} } as unknown as ChartChrome
}

/** The menu as its labels, "—" for a separator. */
const labels = (entries: MenuEntry[]): string[] => entries.map((entry) => ('separator' in entry ? '—' : entry.label))
const menu = (mix: Mix = {}, price: string | null = '97,000.0'): MenuEntry[] => chartMenuEntries(chrome(mix), price, 100)
const items = (entries: MenuEntry[]): MenuItem[] => entries.filter((entry): entry is MenuItem => !('separator' in entry))

describe('the chart\'s right-click menu', () => {
  it('on a bare chart: no Remove items', () => {
    expect(labels(menu())).toEqual([
      'Reset chart view', '—',
      'Copy price 97,000.0', 'Paste', '—',
      'Lock vertical cursor line by time', '—',
      'Object tree', '—',
      'Settings…',
    ])
  })

  it('with drawings and indicators: Remove each, drawings first, counted in words', () => {
    expect(labels(menu({ drawings: 3, indicators: 1 })).slice(-6)).toEqual(['Object tree', '—', 'Remove 3 drawings', 'Remove 1 indicator', '—', 'Settings…'])
    expect(labels(menu({ drawings: 1 }))).toContain('Remove 1 drawing')
    expect(labels(menu({ indicators: 4 })).filter((label) => label.startsWith('Remove'))).toEqual(['Remove 4 indicators'])
    expect(labels(menu({ indicators: 2 })).filter((label) => label.startsWith('Remove'))).toEqual(['Remove 2 indicators'])
  })

  it('off the price chart (an indicator pane): no Copy price, and no empty group', () => {
    const found = labels(menu({}, null))
    expect(found.some((label) => label.startsWith('Copy price'))).toBe(false)
    expect(found.join('|')).not.toContain('—|—')
    expect(found[0]).not.toBe('—')
    expect(found.at(-1)).not.toBe('—')
  })

  it('the lock\'s tick; Paste only when there\'s something to paste', () => {
    const item = (entries: MenuEntry[], label: string) => items(entries).find((entry) => entry.label.startsWith(label))!
    const locked = menu({ locked: true, clipboard: true })
    expect(item(locked, 'Lock vertical cursor line by time').checked).toBe(true)
    expect(item(locked, 'Paste').disabled).toBe(false)
    expect(item(menu(), 'Paste').disabled).toBe(true)
    expect(item(menu(), 'Lock vertical cursor line by time').checked).toBe(false)
  })

  it('before the drawing tools load: no Paste or cursor lock', () => {
    expect(labels(menu({ tools: false }))).toEqual(['Reset chart view', '—', 'Copy price 97,000.0', '—', 'Object tree', '—', 'Settings…'])
  })
})
