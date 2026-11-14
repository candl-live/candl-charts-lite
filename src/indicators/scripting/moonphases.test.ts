import { describe, expect, it } from 'vitest'
import type { Candle } from '../../core/types'
import { getIndicator } from '../index'
import { defaultParams } from '../runtime'

// Moon Phases follows the original script: a phase is marked on the first bar
// whose close time is past it, new moons above the bar, full moons below.
// The phase formula is a short approximation, so dates are checked to a day.

const DAY = 86_400_000
const START = Date.UTC(2024, 0, 1)
const candles: Candle[] = Array.from({ length: 366 }, (_, i) => ({ time: START + i * DAY, open: 1, high: 1, low: 1, close: 1, volume: 1 }))

// Published 2024 phases (UTC dates).
const NEW = ['01-11', '02-09', '03-10', '04-08', '05-08', '06-06', '07-05', '08-04', '09-03', '10-02', '11-01', '12-01', '12-30']
const FULL = ['01-25', '02-24', '03-25', '04-23', '05-23', '06-22', '07-21', '08-19', '09-18', '10-17', '11-15', '12-15']
const dayIndex = (mmdd: string): number => (Date.UTC(2024, Number(mmdd.slice(0, 2)) - 1, Number(mmdd.slice(3))) - START) / DAY

describe('Moon Phases', () => {
  const def = getIndicator('moonphases')!
  const markers = def.run!(candles, defaultParams(def)).shapes?.markers ?? []

  it('marks every 2024 new moon above the bar and full moon below it, within a day', () => {
    const newMoons = markers.filter((m) => m.position === 'above').map((m) => m.index)
    const fullMoons = markers.filter((m) => m.position === 'below').map((m) => m.index)
    // The first bar can't change phase, so January's new moon is the first mark.
    expect(newMoons.length).toBe(NEW.length)
    expect(fullMoons.length).toBe(FULL.length)
    NEW.forEach((d, k) => expect(Math.abs(newMoons[k] - dayIndex(d)), `new moon ${d}`).toBeLessThanOrEqual(1))
    FULL.forEach((d, k) => expect(Math.abs(fullMoons[k] - dayIndex(d)), `full moon ${d}`).toBeLessThanOrEqual(1))
  })

  it('draws its colours: half-transparent blue for new moons, white for full', () => {
    expect(markers.find((m) => m.position === 'above')?.color).toBe('rgba(33,150,243,0.5)')
    expect(markers.find((m) => m.position === 'below')?.color).toBe('rgba(255,255,255,0.5)')
  })
})
