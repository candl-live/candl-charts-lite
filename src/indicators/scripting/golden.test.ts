import { describe, expect, it } from 'vitest'
import type { Candle } from '../../core/types'
import candleColumns from '../__fixtures__/candles-1500.json'
import { getIndicator } from '../index'
import { defaultParams } from '../runtime'


// Golden values from an independent implementation of each formula (or a port of
// the usual formula where implementations differ). Every built-in that
// has a golden file is run through the script runtime and compared after its
// warm-up, at the file's relative tolerance.

interface Golden {
  id: string
  params: Record<string, number>
  warmup: number
  tolerance: number
  oracle: string
  note?: string
  ignore?: [number, number][]
  outputs: Record<string, (number | null)[]>
  colors?: Record<string, (string | null)[]>
  /** Expected shapes, compared in order: markers [index, position], lines [i1, p1, i2, p2], labels [index, price, text]. */
  shapes?: {
    markers?: [number, string][]
    lines?: [number, number, number, number][]
    labels?: [number, number, string][]
  }
}

const files = import.meta.glob<Golden>('../__fixtures__/golden/*.json', { eager: true, import: 'default' })
const goldens = Object.values(files).sort((a, b) => a.id.localeCompare(b.id))

const cols = candleColumns as Record<'time' | 'open' | 'high' | 'low' | 'close' | 'volume', number[]>
const candles: Candle[] = cols.close.map((close, i) => ({
  time: cols.time[i], open: cols.open[i], high: cols.high[i], low: cols.low[i], close, volume: cols.volume[i],
}))

describe('built-in scripts match their golden values', () => {
  for (const golden of goldens) {
    it(`${golden.id} (${golden.oracle})`, () => {
      const def = getIndicator(golden.id)
      expect(def, `no built-in "${golden.id}"`).toBeDefined()
      const params = { ...defaultParams(def!), ...golden.params }
      const result = def!.run!(candles, params)
      const ignored = (i: number): boolean => (golden.ignore ?? []).some(([a, b]) => i >= a && i <= b)
      for (const [name, want] of Object.entries(golden.outputs)) {
        const output = result.outputs.find((candidate) => candidate.name === name)
        expect(output, `${golden.id}: no plot named "${name}" (has ${result.outputs.map((o) => o.name).join(', ')})`).toBeDefined()
        const mismatches: string[] = []
        for (let i = golden.warmup; i < want.length; i++) {
          if (ignored(i)) continue
          const got = output!.values[i]
          const a = got !== null && Number.isFinite(got) ? got : null
          const b = want[i]
          const bad = a === null || b === null
            ? a !== b
            : Math.abs(a - b) > golden.tolerance * Math.max(1, Math.abs(b))
          if (bad && mismatches.length < 5) mismatches.push(`[${i}] got ${a} want ${b}`)
        }
        expect(mismatches, `${golden.id}.${name}`).toEqual([])
      }
      for (const [name, want] of Object.entries(golden.colors ?? {})) {
        const output = result.outputs.find((candidate) => candidate.name === name)
        const mismatches: string[] = []
        for (let i = golden.warmup; i < want.length; i++) {
          if (ignored(i) || want[i] === null) continue
          const got = output?.colors?.[i] ?? null
          if (got?.toLowerCase() !== want[i]!.toLowerCase() && mismatches.length < 5) mismatches.push(`[${i}] got ${got} want ${want[i]}`)
        }
        expect(mismatches, `${golden.id}.${name} colors`).toEqual([])
      }
      const close = (a: number, b: number): boolean => Math.abs(a - b) <= golden.tolerance * Math.max(1, Math.abs(b))
      if (golden.shapes?.markers) {
        expect((result.shapes?.markers ?? []).map((m) => [m.index, m.position]), `${golden.id} markers`).toEqual(golden.shapes.markers)
      }
      if (golden.shapes?.lines) {
        const got = result.shapes?.lines ?? []
        expect(got.length, `${golden.id} line count`).toBe(golden.shapes.lines.length)
        golden.shapes.lines.forEach(([i1, p1, i2, p2], k) => {
          const line = got[k]
          expect(line.i1 === i1 && line.i2 === i2 && close(line.p1, p1) && close(line.p2, p2), `${golden.id} line ${k}: got ${JSON.stringify(line)} want ${[i1, p1, i2, p2]}`).toBe(true)
        })
      }
      if (golden.shapes?.labels) {
        const got = result.shapes?.labels ?? []
        expect(got.length, `${golden.id} label count`).toBe(golden.shapes.labels.length)
        golden.shapes.labels.forEach(([index, price, text], k) => {
          const label = got[k]
          expect(label.index === index && close(label.price, price) && label.text === text, `${golden.id} label ${k}: got ${JSON.stringify(label)} want ${[index, price, text]}`).toBe(true)
        })
      }
    })
  }
})
