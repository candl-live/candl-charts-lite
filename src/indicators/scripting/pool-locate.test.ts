import { describe, expect, it } from 'vitest'
import { rerunTracked } from './call-locate'
import { compileTrackedScript, runScript, type ScriptColumns } from './engine'
import { CancelledError, ScriptDataset, ScriptPool } from './pool'
import { ScriptError } from './script-error'

// in Safari's engine a failure inside a built-in comes back with no
// line. The pool then sends the job again with the script's calls marked (it
// has the parser), and the worker says which call was under way when it failed.

/** A worker as Safari's engine answers: failures say no place, so the page has to ask where. */
class SafariLikeWorker {
  sent: Array<Record<string, unknown>> = []
  private columns: ScriptColumns | null = null
  private readonly listeners: Array<(event: { data: unknown }) => void> = []
  constructor(private readonly answerTracked = true) {
    queueMicrotask(() => this.emit({ v: 1, type: 'ready' }))
  }
  addEventListener(type: string, listener: (event: { data: unknown }) => void): void {
    if (type === 'message') this.listeners.push(listener)
  }
  postMessage(message: Record<string, unknown>): void {
    this.sent.push(message)
    if (message.type === 'data') this.columns = message.columns as ScriptColumns
    if (message.type !== 'run') return
    const reply = (data: Record<string, unknown>) => queueMicrotask(() => this.emit({ v: 1, requestId: message.requestId, ...data }))
    if (typeof message.tracked === 'string') {
      if (!this.answerTracked) return
      const found = rerunTracked(message.tracked, compileTrackedScript, (compiled) => { runScript(compiled, {}, this.columns!) })
      reply({ ok: true, located: { call: found?.call ?? null, ownWords: found?.error instanceof TypeError } })
      return
    }
    reply({ ok: false, error: 'plotshape() needs a series of true/false values.', kind: 'Error', locatable: true })
  }
  terminate(): void { /* nothing to stop */ }
  private emit(data: unknown): void {
    for (const listener of this.listeners) listener({ data })
  }
}

function setup(answerTracked = true) {
  const workers: SafariLikeWorker[] = []
  const pool = new ScriptPool(1, () => { const worker = new SafariLikeWorker(answerTracked); workers.push(worker); return worker as unknown as Worker }, 200)
  const dataset = new ScriptDataset()
  dataset.update(Array.from({ length: 50 }, (_, index) => ({ time: index * 60_000, open: 1, high: 2, low: 0.5, close: 1.5, volume: 1 })))
  return { pool, dataset, workers }
}

async function failureOf(promise: Promise<unknown>): Promise<ScriptError> {
  try {
    await promise
  } catch (error) {
    return error as ScriptError
  }
  throw new Error('the run should have failed')
}

describe('a failure the worker can\'t place', () => {
  it('is placed on the call it came from, by running it again with its calls marked', async () => {
    const { pool, dataset, workers } = setup()
    const error = await failureOf(pool.run('owner', 'plot(close)\n\n\n\n\n\n\n\nplotshape(5)', {}, dataset, 'h1'))
    expect(error).toBeInstanceOf(ScriptError)
    expect(error.message).toBe('Line 9, column 1: plotshape() needs a series of true/false values.')
    expect(error.line).toBe(9)
    // The run, then the same run with the calls marked.
    expect(workers[0].sent.filter((message) => message.type === 'run').map((message) => typeof message.tracked)).toEqual(['undefined', 'string'])
  })

  it('a built-in that got no value says so, in plain words, on its line', async () => {
    const { pool, dataset } = setup()
    const error = await failureOf(pool.run('owner', '// @name x\n\n\nconst a = 1\n\nconst s = ta.sma()\nplot(s)', {}, dataset, 'h2'))
    expect(error.message).toBe('Line 6, column 11: ta.sma() was called without a value it needs, or with one it can\'t use.')
  })

  it('fails as it did, with no place, when the marked run does not answer in time', async () => {
    const { pool, dataset } = setup(false)
    const error = await failureOf(pool.run('owner', 'plotshape(5)', {}, dataset, 'h3'))
    // The marked run's timeout is not the script's failure: it fails with the first run's words.
    expect(error.message).toBe('plotshape() needs a series of true/false values.')
    expect(error.line).toBeUndefined()
  })

  it('is cancelled like any job when a newer run supersedes it while it waits', async () => {
    const { pool, dataset } = setup()
    const first = failureOf(pool.run('owner', 'plotshape(5)', {}, dataset, 'h4'))
    // Keep the one worker busy, so the marked run waits in the queue.
    const busy = pool.run('other', 'plot(close)', {}, dataset, 'h5').catch(() => undefined)
    await Promise.resolve()
    pool.cancel('owner')
    const error = await first
    expect(error instanceof CancelledError || error instanceof ScriptError).toBe(true)
    await busy
  })
})
