/**
 * Persistent worker pool for indicator scripts: min(4, cores − 1) workers,
 * created lazily and kept for the page's lifetime.
 *
 * - Candles go to a worker once per dataset version (as transferred
 *   Float64Array columns); runs then send only {hash, source, params}.
 * - Each run has a time budget. A run that blows it costs its worker, which is
 *   terminated and replaced; the rest of the pool keeps going.
 * - Results are validated here, on the main thread, before anyone draws them.
 */
import type { Candle } from '../../core/types'
import type { IndicatorResult } from '../types'
import { trackCalls } from './call-locate'
import { COLUMN_KEYS, candlesToColumns, hashSource, isBuiltinName, type ScriptColumns, type ScriptDeclaration } from './engine'

/** What a run is told about its chart, and the series request() asked for (Float64Array, NaN = no value, one per bar). */
export interface RunContext {
  symbol?: string
  interval?: string
  resolved?: Record<string, Float64Array>
}
import { ScriptError, lineCountOf } from './script-error'
import { validateDeclaration, validateResult } from './validate'
// Bundled into the library itself, so the worker loads wherever the library is served from.
import IndicatorWorker from './worker?worker&inline'

export const SCRIPT_RUN_BUDGET_MS = 2_000
/** How long a new worker may take to load before its first job fails. */
const WORKER_START_MS = 15_000

/**
 * What changed between one version of a dataset and the next, when only its newest bars did: the bars from
 * `from` on (the last bar there was, which a live tick may have changed, and any added after it), seven numbers a bar
 * in COLUMN_KEYS order. A worker that holds the version before applies it instead of being sent every bar again.
 */
export interface DatasetPatch {
  version: number
  from: number
  rows: Float64Array
}

/** How many versions' patches a dataset keeps, so a worker a few versions behind can still catch up from them. */
const PATCH_HISTORY = 64
/** The most bars a tail update takes in; more than that (a long catch-up) is a new dataset. */
const MAX_TAIL_BARS = 16
const COLUMN_COUNT = COLUMN_KEYS.length

/** Columns as views of `length` bars over arrays that have room to grow, so a new bar costs no copy of the rest. */
function viewsOf(backing: ScriptColumns, length: number): ScriptColumns {
  return Object.fromEntries(COLUMN_KEYS.map((key) => [key, backing[key].subarray(0, length)])) as unknown as ScriptColumns
}

/** `columns` in arrays with room for `capacity` bars. */
function backingFor(columns: ScriptColumns, capacity: number): ScriptColumns {
  const backing = Object.fromEntries(COLUMN_KEYS.map((key) => {
    const grown = new Float64Array(capacity)
    grown.set(columns[key])
    return [key, grown]
  })) as unknown as ScriptColumns
  return backing
}

/** One pane's candles, versioned so workers know when their copy is stale. */
export class ScriptDataset {
  private static nextId = 0
  readonly id = `ds${ScriptDataset.nextId++}`
  version = 0
  columns: ScriptColumns = candlesToColumns([])
  /** The arrays `columns` are views of, with room for more bars. */
  private backing: ScriptColumns = this.columns
  private patches: DatasetPatch[] = []

  /** All of the candles again: every worker is sent the whole dataset. */
  update(candles: readonly Candle[]): void {
    this.version += 1
    this.columns = candlesToColumns(candles)
    this.backing = this.columns
    this.patches = []
  }

  /**
   * Only the newest bars changed (a live tick: the last bar changed, or some were added): takes in just those, in time
   * that does not grow with the history, and keeps what a worker needs to do the same. Anything else about the candles
   * having changed (they start elsewhere, or have fewer or many more bars) is a new dataset.
   */
  updateTail(candles: readonly Candle[]): void {
    const held = this.length
    const added = candles.length - held
    if (held === 0 || added < 0 || added > MAX_TAIL_BARS) return this.update(candles)
    const time = this.columns.time
    if (candles[0].time !== time[0] || candles[held - 1].time !== time[held - 1] || (held >= 2 && candles[held - 2].time !== time[held - 2])) return this.update(candles)
    const total = held + added
    if (total > this.backing.close.length) this.backing = backingFor(this.columns, Math.ceil(total * 1.25) + 64)
    const count = 1 + added
    const rows = new Float64Array(count * COLUMN_COUNT)
    for (let k = 0; k < count; k++) {
      const bar = candles[held - 1 + k]
      const values = [bar.time, bar.open, bar.high, bar.low, bar.close, bar.volume, typeof bar.buyVolume === 'number' ? bar.buyVolume : Number.NaN]
      for (let c = 0; c < COLUMN_COUNT; c++) {
        this.backing[COLUMN_KEYS[c]][held - 1 + k] = values[c]
        rows[k * COLUMN_COUNT + c] = values[c]
      }
    }
    this.columns = viewsOf(this.backing, total)
    this.version += 1
    this.patches.push({ version: this.version, from: held - 1, rows })
    if (this.patches.length > PATCH_HISTORY) this.patches.splice(0, this.patches.length - PATCH_HISTORY)
  }

  /** The patches that take a copy at version `held` to `version`, in order; null when they are not all still kept (or the dataset was rebuilt since). */
  patchesBetween(held: number, version: number): DatasetPatch[] | null {
    if (held >= version) return null
    const chain = this.patches.filter((patch) => patch.version > held && patch.version <= version)
    if (chain.length !== version - held) return null
    return chain
  }

  get length(): number {
    return this.columns.close.length
  }
}

interface Snapshot {
  datasetId: string
  version: number
  columns: ScriptColumns
  /** What takes a copy at the version given to this one, if it is still known (see ScriptDataset.patchesBetween). */
  patchesFrom(held: number): DatasetPatch[] | null
}

/** A failed job sent again with its script's calls marked (`tracked`), to find where it failed: the worker's answer. */
interface Locating {
  tracked: string
  located(answer: { call?: unknown; ownWords?: unknown }): void
}

type Job = (
  | { kind: 'run'; owner: unknown; hash: string; source: string; params: Record<string, number>; data: Snapshot; context: RunContext; resolve(value: IndicatorResult): void; reject(error: Error): void }
  | { kind: 'declare'; owner: unknown; hash: string; source: string; resolve(value: ScriptDeclaration): void; reject(error: Error): void }
) & { locating?: Locating }

interface Slot {
  worker: Worker
  job: Job | null
  requestId: string
  timer: ReturnType<typeof setTimeout> | null
  /** The worker has loaded (it says so): a run's budget counts from then. */
  ready: boolean
  /** datasetId → version this worker holds. */
  sent: Map<string, number>
}

export class CancelledError extends Error {
  constructor() {
    super('Superseded by a newer run.')
    this.name = 'CancelledError'
  }
}

export class ScriptPool {
  private readonly slots: Slot[] = []
  private queue: Job[] = []
  private nextRequest = 0

  constructor(
    private readonly size: number,
    private readonly spawn: () => Worker,
    private readonly budgetMs = SCRIPT_RUN_BUDGET_MS,
  ) {}

  run(owner: unknown, source: string, params: Record<string, number>, dataset: ScriptDataset, hash = hashSource(source), context: RunContext = {}): Promise<IndicatorResult> {
    const version = dataset.version
    const data: Snapshot = { datasetId: dataset.id, version, columns: dataset.columns, patchesFrom: (held) => dataset.patchesBetween(held, version) }
    return new Promise((resolve, reject) => {
      this.queue.push({ kind: 'run', owner, hash, source, params: { ...params }, data, context, resolve, reject })
      this.dispatch()
    })
  }

  declare(source: string, hash = hashSource(source)): Promise<ScriptDeclaration> {
    return new Promise((resolve, reject) => {
      this.queue.push({ kind: 'declare', owner: null, hash, source, resolve, reject })
      this.dispatch()
    })
  }

  /** Drops queued (not yet running) jobs for `owner`; they reject with CancelledError. */
  cancel(owner: unknown): void {
    const kept: Job[] = []
    for (const job of this.queue) {
      if (job.owner === owner) job.reject(new CancelledError())
      else kept.push(job)
    }
    this.queue = kept
  }

  /** Stops every worker. Queued and running jobs reject with CancelledError; nothing can run on the pool after. */
  shutdown(): void {
    const jobs: Job[] = [...this.queue]
    this.queue = []
    for (const slot of this.slots.splice(0)) {
      if (slot.job) jobs.push(slot.job)
      this.release(slot)
      slot.worker.terminate()
    }
    for (const job of jobs) job.reject(new CancelledError())
  }

  /** Frees a dataset's columns in every worker (a pane went away). */
  drop(dataset: ScriptDataset): void {
    for (const slot of this.slots) {
      if (!slot.sent.delete(dataset.id)) continue
      slot.worker.postMessage({ v: 1, type: 'drop', datasetId: dataset.id })
    }
  }

  private dispatch(): void {
    while (this.queue.length > 0) {
      const job = this.queue[0]
      const slot = this.idleSlotFor(job)
      if (!slot) return
      this.queue.shift()
      this.start(slot, job)
    }
  }

  private idleSlotFor(job: Job): Slot | null {
    let idle: Slot | null = null
    for (const slot of this.slots) {
      if (slot.job) continue
      // Prefer a worker that already holds this candle data.
      if (job.kind === 'run' && slot.sent.get(job.data.datasetId) === job.data.version) return slot
      idle ??= slot
    }
    if (idle) return idle
    if (this.slots.length < this.size) {
      const slot = this.createSlot()
      this.slots.push(slot)
      return slot
    }
    return null
  }

  private createSlot(): Slot {
    const slot: Slot = { worker: this.spawn(), job: null, requestId: '', timer: null, ready: false, sent: new Map() }
    slot.worker.addEventListener('message', (event: MessageEvent) => this.onMessage(slot, event.data))
    slot.worker.addEventListener('error', (event: ErrorEvent) => {
      event.preventDefault()
      this.fail(slot, new Error(event.message || 'Indicator worker crashed.'))
    })
    return slot
  }

  private start(slot: Slot, job: Job): void {
    const requestId = `r${this.nextRequest++}`
    slot.job = job
    slot.requestId = requestId
    this.startClock(slot)
    if (job.kind === 'declare') {
      slot.worker.postMessage({ v: 1, type: 'declare', requestId, hash: job.hash, source: job.source, ...(job.locating ? { tracked: job.locating.tracked } : {}) })
      return
    }
    const { datasetId, version, columns } = job.data
    const held = slot.sent.get(datasetId)
    if (held !== version) {
      // A worker a few versions behind is sent what changed (only the newest bars do, on a live tick), not every bar again.
      const patches = held === undefined ? null : job.data.patchesFrom(held)
      if (patches) {
        for (const patch of patches) slot.worker.postMessage({ v: 1, type: 'patch', datasetId, version: patch.version, from: patch.from, rows: patch.rows })
      } else {
        // Each worker gets its own copy, transferred (the dataset keeps the original).
        const copy = Object.fromEntries(COLUMN_KEYS.map((key) => [key, columns[key].slice()])) as unknown as ScriptColumns
        slot.worker.postMessage(
          { v: 1, type: 'data', datasetId, version, columns: copy },
          COLUMN_KEYS.map((key) => copy[key].buffer),
        )
      }
      slot.sent.set(datasetId, version)
    }
    slot.worker.postMessage({ v: 1, type: 'run', requestId, hash: job.hash, source: job.source, datasetId, version, params: job.params, context: job.context, ...(job.locating ? { tracked: job.locating.tracked } : {}) })
  }

  /** The running job's budget, once the worker has loaded; until then, a
   *  longer wait for the worker itself to start. */
  private startClock(slot: Slot): void {
    if (slot.timer !== null) clearTimeout(slot.timer)
    slot.timer = slot.ready
      ? setTimeout(() => this.fail(slot, new Error(`Stopped: took more than ${this.budgetMs} ms.`)), this.budgetMs)
      : setTimeout(() => this.fail(slot, new Error('The indicator worker didn’t start.')), WORKER_START_MS)
  }

  private onMessage(slot: Slot, data: Record<string, unknown>): void {
    if (data && data.type === 'ready' && !slot.ready) {
      slot.ready = true
      if (slot.job) this.startClock(slot)
      return
    }
    const job = slot.job
    if (!job || !data || data.requestId !== slot.requestId) return
    this.release(slot)
    if (job.locating) {
      job.locating.located(data.ok === true && data.located && typeof data.located === 'object' ? data.located as { call?: unknown; ownWords?: unknown } : {})
    } else if (data.ok !== true) {
      const failed = new ScriptError(
        typeof data.error === 'string' ? data.error.slice(0, 500) : 'Script failed.',
        typeof data.kind === 'string' ? data.kind : 'Error',
        typeof data.line === 'number' && Number.isFinite(data.line) ? { line: data.line, column: typeof data.column === 'number' && Number.isFinite(data.column) ? data.column : 1 } : null,
      )
      if (data.locatable === true && failed.line === undefined) void this.locate(job, failed)
      else job.reject(failed)
    } else if (job.kind === 'declare') {
      try {
        job.resolve(validateDeclaration(data.declaration))
      } catch (error) {
        job.reject(error instanceof Error ? error : new Error(String(error)))
      }
    } else {
      try {
        job.resolve(validateResult(data, job.data.columns.close.length))
      } catch (error) {
        job.reject(error instanceof Error ? error : new Error(String(error)))
      }
    }
    this.dispatch()
  }

  /**
   * A failure that says no line (an error inside a built-in, in Safari's
   * engine): the job again, first in the queue, with its script's calls
   * marked (call-locate.ts), so the worker can say which call it came from. The
   * parser is loaded the first time. Whatever goes wrong, the job fails as it
   * did, without a place; a cancelled one is cancelled.
   */
  private async locate(job: Job, failed: ScriptError): Promise<void> {
    try {
      const { parse } = await import('acorn')
      const tracked = trackCalls(job.source, parse)
      if (!tracked) return job.reject(failed)
      const answer = await new Promise<{ call?: unknown; ownWords?: unknown } | Error>((settle) => {
        const again = { ...job, resolve: () => settle({}), reject: (error: Error) => settle(error), locating: { tracked: tracked.body, located: settle } } as Job
        this.queue.unshift(again)
        this.dispatch()
      })
      if (answer instanceof CancelledError) return job.reject(answer)
      const call = !(answer instanceof Error) && typeof answer.call === 'number' ? tracked.calls[answer.call] : undefined
      if (!call) return job.reject(failed)
      const ownWords = !(answer instanceof Error) && answer.ownWords === true && call.callee !== undefined && isBuiltinName(call.callee)
      job.reject(new ScriptError(
        ownWords ? `${call.callee}() was called without a value it needs, or with one it can't use.` : failed.reason,
        failed.kind,
        { line: Math.min(call.line, lineCountOf(job.source)), column: call.column },
      ))
    } catch {
      job.reject(failed)
    }
  }

  /** The running job failed (budget or crash): replace the worker, keep the pool going. */
  private fail(slot: Slot, error: Error): void {
    const job = slot.job
    this.release(slot)
    slot.worker.terminate()
    const index = this.slots.indexOf(slot)
    if (index >= 0) this.slots.splice(index, 1)
    job?.reject(error)
    this.dispatch()
  }

  private release(slot: Slot): void {
    if (slot.timer !== null) clearTimeout(slot.timer)
    slot.timer = null
    slot.job = null
    slot.requestId = ''
  }
}

let shared: ScriptPool | null | undefined
/** How many indicator layers (one a chart) hold the pool. */
let users = 0

/** The page-wide pool for one more user; pair it with releaseScriptPool when that user goes. */
export function retainScriptPool(): ScriptPool | null {
  users += 1
  return getScriptPool()
}

/** One user is done with the pool. When the last one is, its workers stop; the next user starts a new pool. */
export function releaseScriptPool(): void {
  users = Math.max(0, users - 1)
  if (users > 0 || !shared) return
  shared.shutdown()
  shared = undefined
}

/** The page-wide pool, or null where Web Workers don't exist (tests, old browsers). */
export function getScriptPool(): ScriptPool | null {
  if (shared !== undefined) return shared
  if (typeof Worker === 'undefined') {
    shared = null
    return shared
  }
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2
  shared = new ScriptPool(
    Math.max(1, Math.min(4, cores - 1)),
    () => new IndicatorWorker({ name: 'candl-indicators' }),
  )
  return shared
}
