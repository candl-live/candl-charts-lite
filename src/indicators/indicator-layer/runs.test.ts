import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Candle } from '../../core/types'
import * as scriptRuntime from '../script-runtime'
import { presetScriptRuntime } from '../script-runtime-slot'
import { ScriptPool } from '../scripting/pool'
import { IndicatorLayer } from './index'

// The layer's runs against workers that answer after a set time, on a clock the test turns: what a slow script,
// a busy pool and steady ticks do to what gets drawn.

/** How long a script "takes": the number after `// ms:` in its source. */
const costOf = (source: string): number => Number(/\/\/ ms:(\d+)/.exec(source)?.[1] ?? 20)

interface Started { source: string; version: number; params: Record<string, number> }

/** Answers each run after its cost, with one plot whose first value is the dataset version it ran on. */
class TimedWorker extends EventTarget {
  static started: Started[] = []
  static terminated = 0
  constructor() {
    super()
    setTimeout(() => this.answer({ type: 'ready' }), 0)
  }
  postMessage(message: Record<string, unknown>): void {
    if (message.type !== 'run') return
    const source = String(message.source)
    TimedWorker.started.push({ source, version: Number(message.version), params: message.params as Record<string, number> })
    setTimeout(() => this.answer({
      v: 1, requestId: message.requestId, ok: true,
      outputs: [{ name: 'p', values: [Number(message.version)], color: '#ffffff' }], levels: [], fills: [],
    }), costOf(source))
  }
  terminate(): void {
    TimedWorker.terminated += 1
  }
  private answer(data: unknown): void {
    this.dispatchEvent(Object.assign(new Event('message'), { data }))
  }
}

const T0 = 1_700_000_000_000
const bar = (i: number, close = 100 + i): Candle => ({ time: T0 + i * 60_000, open: close, high: close + 1, low: close - 1, close, volume: 5 })

function setUp(workers: number, budgetMs = 2_000) {
  const pool = new ScriptPool(workers, () => new TimedWorker() as unknown as Worker, budgetMs)
  presetScriptRuntime({ ...scriptRuntime, retainScriptPool: () => pool, releaseScriptPool: () => pool.shutdown() })
  const layer = new IndicatorLayer()
  const candles = Array.from({ length: 50 }, (_, i) => bar(i))
  /** A live tick as the candle layer makes it: the same array, its last bar replaced. */
  const tick = (): void => {
    const last = candles[candles.length - 1]
    candles[candles.length - 1] = { ...last, close: last.close + 1 }
    layer.setCandles(candles)
  }
  const scripts = (sources: Record<string, string>): void => {
    layer.setCustomScripts(Object.entries(sources).map(([id, source]) => ({ id, name: id, placement: 'pane' as const, source, updatedAt: 0 })))
  }
  /** The dataset version each indicator's result on the chart was run on (undefined: none yet). */
  const drawn = (): Record<string, number | undefined> =>
    Object.fromEntries(layer.instances.map((instance) => [instance.uid, layer.results.get(instance.uid)?.outputs[0]?.values[0] ?? undefined]))
  const instance = (id: string, extra: Record<string, unknown> = {}) => ({ uid: id, id: `custom:${id}`, params: {}, ...extra })
  return { layer, candles, tick, scripts, drawn, instance }
}

/** Ticks every `everyMs` for `forMs`, the clock turning in between. */
async function tickFor(tick: () => void, forMs: number, everyMs = 250): Promise<void> {
  for (let at = 0; at < forMs; at += everyMs) {
    tick()
    await vi.advanceTimersByTimeAsync(everyMs)
  }
}

describe('the indicator layer’s runs', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    TimedWorker.started = []
    TimedWorker.terminated = 0
  })
  afterEach(() => {
    vi.useRealTimers()
    presetScriptRuntime(scriptRuntime)
  })

  it('a script slower than the tick throttle is drawn under steady ticks, one run at a time', async () => {
    const { layer, candles, tick, scripts, drawn, instance } = setUp(4)
    scripts({ slow: '// ms:1400\nplot(close)', fast: 'plot(close)' })
    layer.setCandles(candles)
    layer.setInstances([instance('slow'), instance('fast')])
    const seen = new Set<number>()
    let overlapping = 0
    let running = 0
    for (let at = 0; at < 12_000; at += 250) {
      tick()
      await vi.advanceTimersByTimeAsync(250)
      const version = drawn().slow
      if (version !== undefined) seen.add(version)
      running = TimedWorker.started.filter((run) => run.source.includes('1400')).length
      overlapping = Math.max(overlapping, running - seen.size)
    }
    // 12 s of 1.4 s runs back to back: about eight of them, each drawn when it lands.
    expect(seen.size).toBeGreaterThanOrEqual(7)
    expect(running).toBeLessThanOrEqual(9)
    // Never more than the one on its way beyond those already drawn.
    expect(overlapping).toBeLessThanOrEqual(1)
    expect(drawn().fast).toBeDefined()
    layer.destroy()
  })

  it('with one worker and more scripts than fit in a second, every one is drawn', async () => {
    const { layer, candles, tick, scripts, drawn, instance } = setUp(1)
    const ids = Array.from({ length: 12 }, (_, i) => `s${i}`)
    scripts(Object.fromEntries(ids.map((id) => [id, `// ms:100\nplot(close) // ${id}`])))
    layer.setCandles(candles)
    layer.setInstances(ids.map((id) => instance(id)))
    await tickFor(tick, 6_000)
    expect(ids.filter((id) => drawn()[id] === undefined)).toEqual([])
    layer.destroy()
  })

  it('an input change runs that indicator alone; the others keep their results', async () => {
    const { layer, candles, scripts, instance } = setUp(4)
    scripts({ a: 'plot(close) // a', b: 'plot(close) // b', c: 'plot(close) // c' })
    layer.setCandles(candles)
    layer.setInstances([instance('a'), instance('b'), instance('c')])
    await vi.advanceTimersByTimeAsync(200)
    expect(TimedWorker.started).toHaveLength(3)
    const before = layer.results.get('a')?.outputs
    layer.setInstances([instance('a'), instance('b', { params: { length: 5 } }), instance('c')])
    await vi.advanceTimersByTimeAsync(200)
    expect(TimedWorker.started.slice(3).map((run) => run.source)).toEqual(['plot(close) // b'])
    expect(TimedWorker.started[3].params).toEqual({ length: 5 })
    expect(layer.results.get('a')?.outputs).toBe(before)
    // One added: only it runs.
    scripts({ a: 'plot(close) // a', b: 'plot(close) // b', c: 'plot(close) // c', d: 'plot(close) // d' })
    layer.setInstances([instance('a'), instance('b', { params: { length: 5 } }), instance('c'), instance('d')])
    await vi.advanceTimersByTimeAsync(200)
    expect(TimedWorker.started.slice(4).map((run) => run.source)).toEqual(['plot(close) // d'])
    layer.destroy()
  })

  it('a hidden indicator rests on ticks and runs when shown again', async () => {
    const { layer, candles, tick, scripts, drawn, instance } = setUp(4)
    scripts({ shown: 'plot(close) // shown', resting: 'plot(close) // resting' })
    layer.setCandles(candles)
    layer.setInstances([instance('shown'), instance('resting')])
    await vi.advanceTimersByTimeAsync(200)
    layer.setInstances([instance('shown'), instance('resting', { hidden: true })])
    const first = drawn().resting
    const runsBefore = TimedWorker.started.length
    await tickFor(tick, 4_000)
    const during = TimedWorker.started.slice(runsBefore).map((run) => run.source)
    expect(during.length).toBeGreaterThanOrEqual(3)
    expect(new Set(during)).toEqual(new Set(['plot(close) // shown']))
    expect(drawn().resting).toBe(first)
    expect(layer.legendRows().find((row) => row.id === 'resting')?.values).toBe('')
    layer.setInstances([instance('shown'), instance('resting')])
    await vi.advanceTimersByTimeAsync(200)
    expect(drawn().resting).toBeGreaterThan(first as number)
    layer.destroy()
  })

  it('other candles altogether: a run for the old ones is not drawn over them', async () => {
    const { layer, candles, scripts, drawn, instance } = setUp(4)
    scripts({ slow: '// ms:1400\nplot(close)' })
    layer.setCandles(candles)
    layer.setInstances([instance('slow')])
    await vi.advanceTimersByTimeAsync(500)
    // Another market while the first run is still out.
    layer.setCandles(Array.from({ length: 30 }, (_, i) => bar(i + 10_000, 5)))
    await vi.advanceTimersByTimeAsync(1_000)
    expect(drawn().slow).toBeUndefined()
    await vi.advanceTimersByTimeAsync(1_500)
    const version = drawn().slow
    expect(version).toBeDefined()
    expect(TimedWorker.started.map((run) => run.version)).toEqual([TimedWorker.started[0].version, version])
    layer.destroy()
  })

  it('a run over the time budget is not started again on the same bars, and is on another market', async () => {
    const { layer, candles, tick, scripts, instance } = setUp(2, 500)
    scripts({ stuck: '// ms:60000\nplot(close)' })
    layer.setCandles(candles)
    layer.setInstances([instance('stuck')])
    await tickFor(tick, 5_000)
    expect(TimedWorker.started).toHaveLength(1)
    expect(TimedWorker.terminated).toBe(1)
    expect(layer.results.get('stuck')?.notice).toMatch(/^Stopped: took more than 500 ms\. Change the code/)
    layer.setCandles(Array.from({ length: 30 }, (_, i) => bar(i + 10_000, 5)))
    await vi.advanceTimersByTimeAsync(100)
    expect(TimedWorker.started).toHaveLength(2)
    layer.destroy()
  })

  it('forgets what it knew of an indicator that left the chart', async () => {
    const { layer, candles, scripts, instance } = setUp(2, 500)
    scripts({ stuck: '// ms:60000\nplot(close)', fine: 'plot(close)' })
    layer.setCandles(candles)
    layer.setInstances([instance('stuck'), instance('fine')])
    await vi.advanceTimersByTimeAsync(1_000)
    expect(layer.runs.stalled.has('stuck')).toBe(true)
    layer.setInstances([instance('fine')])
    expect(layer.runs.stalled.size).toBe(0)
    expect([...layer.runs.held.keys()]).toEqual(['fine'])
    expect([...layer.runs.wanted.keys()]).toEqual(['fine'])
    layer.destroy()
  })
})
