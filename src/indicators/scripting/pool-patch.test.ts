import { describe, expect, it } from 'vitest'
import type { Candle } from '../../core/types'
import { INDICATORS } from '../index'
import { defaultParams } from '../runtime'
import { candlesToColumns, COLUMN_KEYS, compileScript, runScript, type ScriptColumns } from './engine'
import { ScriptDataset, ScriptPool } from './pool'
import { validateOutputs } from './validate'

// a live tick changes the newest bar, or adds one. The dataset takes in only that (not every bar again), and a
// worker a few versions behind is sent only that, not the whole series; the columns they end up with are exactly the
// ones a full rebuild gives.

const MINUTE = 60_000
const T0 = Date.UTC(2026, 9, 22)

function bar(index: number, tweak = 0): Candle {
  const open = 100 + Math.sin(index / 7) * 10 + tweak
  const close = open + Math.cos(index / 3) * 2
  return { time: T0 + index * MINUTE, open, high: Math.max(open, close) + 1, low: Math.min(open, close) - 1, close, volume: 10 + (index % 5), ...(index % 4 === 0 ? { buyVolume: 4 + (index % 3) } : {}) }
}
const series = (count: number): Candle[] => Array.from({ length: count }, (_, index) => bar(index))

function expectColumnsOf(dataset: ScriptDataset, candles: readonly Candle[]): void {
  const full = candlesToColumns(candles)
  for (const key of COLUMN_KEYS) expect(dataset.columns[key], key).toEqual(full[key])
  expect(dataset.length).toBe(candles.length)
}

describe('every built-in indicator over a dataset that took in only the newest bars', () => {
  /** Each built-in's plots over `columns`, as the worker runs them. */
  const valuesOf = (columns: ScriptColumns) => INDICATORS.filter((definition) => definition.script).map((definition) => {
    const result = runScript(compileScript(definition.script!.source), defaultParams(definition), columns)
    return [definition.id, validateOutputs(result.outputs, columns.close.length, true).map((output) => output.values)]
  })

  it('gives exactly what a dataset built whole gives: after a live change to the last bar, a new bar and a run of 1,000 ticks', () => {
    const candles = series(1_200)
    const dataset = new ScriptDataset()
    dataset.update(candles)
    const sameAsWhole = (): void => {
      const whole = new ScriptDataset()
      whole.update(candles)
      expect(valuesOf(dataset.columns)).toEqual(valuesOf(whole.columns))
    }
    candles[candles.length - 1] = bar(candles.length - 1, 2)
    dataset.updateTail(candles)
    sameAsWhole()
    candles.push(bar(candles.length))
    dataset.updateTail(candles)
    sameAsWhole()
    for (let tick = 0; tick < 1_000; tick++) {
      if (tick % 3 === 0) candles.push(bar(candles.length))
      else candles[candles.length - 1] = bar(candles.length - 1, tick % 7)
      dataset.updateTail(candles)
    }
    sameAsWhole()
    expect(valuesOf(dataset.columns).length).toBeGreaterThan(100)
  })
})

describe('a dataset taking in only the newest bars', () => {
  it('gives the columns a full rebuild gives, through ticks that replace the last bar, add one, or add several', () => {
    const candles = series(500)
    const dataset = new ScriptDataset()
    dataset.update(candles)
    const start = dataset.version
    // The last bar changes with a live price.
    candles[499] = bar(499, 3)
    dataset.updateTail(candles)
    expectColumnsOf(dataset, candles)
    // Then a new bar.
    candles.push(bar(500))
    dataset.updateTail(candles)
    expectColumnsOf(dataset, candles)
    // A bar replaced and three added at once (a catch-up).
    candles[500] = bar(500, 1)
    candles.push(bar(501), bar(502), bar(503))
    dataset.updateTail(candles)
    expectColumnsOf(dataset, candles)
    expect(dataset.version).toBe(start + 3)
  })

  it('holds up through a thousand ticks and more bars than its room, as a rebuild would', () => {
    const candles = series(100)
    const dataset = new ScriptDataset()
    dataset.update(candles)
    for (let tick = 0; tick < 1_000; tick++) {
      if (tick % 3 === 0) candles.push(bar(candles.length))
      else candles[candles.length - 1] = bar(candles.length - 1, tick % 7)
      dataset.updateTail(candles)
    }
    expectColumnsOf(dataset, candles)
  })

  it('does not move the candles it was given, and a column is a view the right length, however much room is behind it', () => {
    const dataset = new ScriptDataset()
    const candles = series(10)
    dataset.update(candles)
    candles.push(bar(10))
    dataset.updateTail(candles)
    for (const key of COLUMN_KEYS) expect(dataset.columns[key]).toHaveLength(11)
    expect(candles).toHaveLength(11)
  })

  it('is a new dataset, not a patch, when more than the newest bars changed', () => {
    const dataset = new ScriptDataset()
    const candles = series(300)
    dataset.update(candles)
    // History paged in ahead of the first bar.
    const longer = [...series(400).slice(0, 100), ...candles.slice(0)].map((entry, index) => ({ ...entry, time: T0 + (index - 100) * MINUTE }))
    dataset.updateTail(longer)
    expectColumnsOf(dataset, longer)
    expect(dataset.patchesBetween(0, dataset.version)).toBeNull()
    // Fewer bars (a replay cut).
    const cut = series(120)
    dataset.updateTail(cut.map((entry) => ({ ...entry, time: longer[0].time + (entry.time - T0) })))
    expect(dataset.length).toBe(120)
    // One of the last three bars is another bar.
    const other = series(60)
    dataset.update(other)
    const changed = other.slice()
    changed[58] = { ...changed[58], time: changed[58].time + 1 }
    changed.push(bar(60))
    dataset.updateTail(changed)
    expectColumnsOf(dataset, changed)
    // A last bar that is another bar, not the live one changing.
    const again = changed.slice()
    again[60] = { ...again[60], time: again[60].time + 1 }
    dataset.updateTail(again)
    expectColumnsOf(dataset, again)
    // Many more bars than a tick brings.
    const many = [...again, ...Array.from({ length: 40 }, (_, k) => bar(61 + k))]
    dataset.updateTail(many)
    expectColumnsOf(dataset, many)
  })

  it('keeps the patches from one version to the next, in order, for a worker a few versions behind', () => {
    const dataset = new ScriptDataset()
    const candles = series(50)
    dataset.update(candles)
    const first = dataset.version
    for (let k = 0; k < 5; k++) {
      candles.push(bar(candles.length))
      dataset.updateTail(candles)
    }
    const chain = dataset.patchesBetween(first + 2, first + 5)!
    expect(chain.map((patch) => patch.version)).toEqual([first + 3, first + 4, first + 5])
    expect(chain[0].from).toBe(51)
    // A copy at the latest version needs nothing; one from before a rebuild, or too old, can't be caught up.
    expect(dataset.patchesBetween(first + 5, first + 5)).toBeNull()
    for (let k = 0; k < 70; k++) {
      candles.push(bar(candles.length))
      dataset.updateTail(candles)
    }
    expect(dataset.patchesBetween(first, dataset.version)).toBeNull()
    expect(dataset.patchesBetween(dataset.version - 10, dataset.version)).toHaveLength(10)
    dataset.update(candles)
    expect(dataset.patchesBetween(dataset.version - 1, dataset.version)).toBeNull()
  })
})

class FakeWorker {
  sent: Array<Record<string, unknown>> = []
  private readonly listeners: Array<(event: { data: unknown }) => void> = []
  constructor() {
    queueMicrotask(() => this.emit({ v: 1, type: 'ready' }))
  }
  addEventListener(type: string, listener: (event: { data: unknown }) => void): void {
    if (type === 'message') this.listeners.push(listener)
  }
  postMessage(message: Record<string, unknown>): void {
    this.sent.push(message)
    if (message.type === 'run') queueMicrotask(() => this.emit({ v: 1, requestId: message.requestId, ok: true, outputs: [] }))
  }
  terminate(): void {
    /* nothing to stop */
  }
  private emit(data: unknown): void {
    for (const listener of this.listeners) listener({ data })
  }
  get kinds(): string[] {
    return this.sent.map((message) => String(message.type))
  }
}

describe('what a worker is sent', () => {
  function pool(size = 1): { pool: ScriptPool; workers: FakeWorker[] } {
    const workers: FakeWorker[] = []
    return { pool: new ScriptPool(size, () => { const worker = new FakeWorker(); workers.push(worker); return worker as unknown as Worker }, 5_000), workers }
  }
  const run = (target: ScriptPool, dataset: ScriptDataset) => target.run('owner', 'plot(close)', {}, dataset, 'hash')

  it('the whole series once, then only what changed', async () => {
    const { pool: target, workers } = pool()
    const dataset = new ScriptDataset()
    const candles = series(2_000)
    dataset.update(candles)
    await run(target, dataset)
    expect(workers[0].kinds).toEqual(['data', 'run'])
    expect((workers[0].sent[0].columns as { close: Float64Array }).close).toHaveLength(2_000)

    candles[1_999] = bar(1_999, 2)
    dataset.updateTail(candles)
    await run(target, dataset)
    candles.push(bar(2_000))
    dataset.updateTail(candles)
    await run(target, dataset)
    expect(workers[0].kinds).toEqual(['data', 'run', 'patch', 'run', 'patch', 'run'])
    const [replace, append] = [workers[0].sent[2], workers[0].sent[4]]
    expect(replace).toMatchObject({ v: 1, type: 'patch', datasetId: dataset.id, from: 1_999 })
    expect((replace.rows as Float64Array)).toHaveLength(7)
    expect(append).toMatchObject({ from: 1_999 })
    // The bar that was last (it may have changed) and the new one.
    expect((append.rows as Float64Array)).toHaveLength(14)
    expect(append.version).toBe(dataset.version)
  })

  it('a worker that missed some versions is sent each of them in order', async () => {
    const { pool: target, workers } = pool()
    const dataset = new ScriptDataset()
    const candles = series(300)
    dataset.update(candles)
    await run(target, dataset)
    for (let k = 0; k < 3; k++) {
      candles.push(bar(candles.length))
      dataset.updateTail(candles)
    }
    await run(target, dataset)
    const patches = workers[0].sent.filter((message) => message.type === 'patch')
    expect(patches.map((patch) => patch.version)).toEqual([dataset.version - 2, dataset.version - 1, dataset.version])
  })

  it('the whole series again when the dataset was rebuilt, or the worker is too far behind, or has not held it', async () => {
    const { pool: target, workers } = pool(2)
    const dataset = new ScriptDataset()
    const candles = series(300)
    dataset.update(candles)
    await run(target, dataset)
    // Rebuilt.
    dataset.update(series(310))
    await run(target, dataset)
    expect(workers[0].kinds).toEqual(['data', 'run', 'data', 'run'])
    // Too far behind.
    const more = series(310)
    for (let k = 0; k < 80; k++) {
      more.push(bar(more.length))
      dataset.updateTail(more)
    }
    await run(target, dataset)
    expect(workers[0].kinds.slice(-2)).toEqual(['data', 'run'])
    // A second worker that never held it is sent all of it.
    const [a, b] = await Promise.all([run(target, dataset), run(target, dataset)])
    expect(a).toBeDefined()
    expect(b).toBeDefined()
    expect(workers.length).toBe(2)
    expect(workers[1].kinds.filter((kind) => kind === 'data')).toHaveLength(1)
    expect(workers[1].kinds.filter((kind) => kind === 'patch')).toHaveLength(0)
  })
})
