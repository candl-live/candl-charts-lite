import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyDrawingTemplate, extractDrawingSettings } from '../templates/drawing-template'
import { newDrawingOf } from './drawing-settings'
import { rememberToolStyle, sanitizeToolDefaults, TOOL_DEFAULTS_KEY } from './tool-defaults'
import { DRAWING_TOOLS } from './tools'
import { PITCHFORK_SETTINGS } from './tools/pitchfork-shared'
import type { DrawingKind, PitchforkDrawing } from './types'

// Every tool's remembered style is one the stored document reads back as it was written,
// and a drawing whose Style select changed its kind is kept under that kind.

let storage: Map<string, string>

beforeEach(() => {
  storage = new Map()
  vi.stubGlobal('localStorage', {
    get length() { return storage.size },
    key: (index: number) => [...storage.keys()][index] ?? null,
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
    removeItem: (key: string) => void storage.delete(key),
  })
})
afterEach(() => vi.unstubAllGlobals())

const stored = (): Record<string, unknown> => JSON.parse(storage.get(TOOL_DEFAULTS_KEY) ?? '{}') as Record<string, unknown>
/** What a reader takes back, but for the ids a level is given afresh on reading. */
const withoutIds = (value: unknown): unknown => JSON.parse(JSON.stringify(value, (key, inner: unknown) => (key === 'id' ? undefined : inner)))
const readsBack = (): void => expect(withoutIds(sanitizeToolDefaults(stored()))).toEqual(withoutIds(stored()))

describe('the stored document, for every tool', () => {
  it('every tool’s id is a plain key: lower case words joined by dashes, at most 64 characters', () => {
    for (const kind of Object.keys(DRAWING_TOOLS)) expect(kind, kind).toMatch(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/)
    for (const kind of Object.keys(DRAWING_TOOLS)) expect(kind.length).toBeLessThanOrEqual(64)
  })

  it('every tool’s style, with its values changed, its switches flipped, reads back as it was kept', () => {
    const kinds = Object.keys(DRAWING_TOOLS) as DrawingKind[]
    let kept = 0
    for (const kind of kinds) {
      const drawing = newDrawingOf(kind)
      const payload = drawing && extractDrawingSettings(drawing)
      if (!drawing || !payload) continue
      // Each colour another one, each switch the other way: as far from the built-in style as a tool goes.
      const settings = Object.fromEntries(Object.entries(payload.settings).map(([name, value]) => [name,
        typeof value === 'boolean' ? !value : typeof value === 'string' && /^(#|rgb|hsl)/i.test(value) ? '#43a047' : value]))
      const changed = applyDrawingTemplate(drawing, { ...payload, settings } as typeof payload) ?? drawing
      if (rememberToolStyle(changed)) kept += 1
      expect(Object.keys(sanitizeToolDefaults(stored())), kind).toEqual(Object.keys(stored()))
      readsBack()
    }
    expect(kept).toBeGreaterThan(kinds.length / 2)
  })

  it('a pitchfork its Style select turned into a Schiff one is kept under that kind', () => {
    const fork = newDrawingOf('pitchfork') as PitchforkDrawing
    const variant = PITCHFORK_SETTINGS.style!.find((row) => 'id' in row && row.id === 'variant') as unknown as { value: { set: (drawing: PitchforkDrawing, value: string) => void } }
    variant.value.set(fork, 'schiff-pitchfork')
    fork.lineColor = '#e53935'
    expect(rememberToolStyle(fork)).toBe(true)
    readsBack()
    expect(stored()).toEqual({ 'schiff-pitchfork': expect.objectContaining({ family: 'tool', drawingKind: 'schiff-pitchfork' }) })
  })
})
