import type { Candle } from '../core/types'
import { atrBoxSize, isBoxChartType, resolveBox, type ResolvedBox } from './box-settings'
import type { ChartType } from './chart-types'
import {
  heikinAshi, heikinBar, kagiWalk, lineBreakWalk, pointFigureWalk, rangeBars, rangeWalk, renkoWalk, sizeRestsOnFirst, steppableSize,
  type KagiPoint, type PointFigureColumn, type SeriesWalk,
} from './series-walks'

export {
  MAX_RANGE_BARS, MAX_RENKO_BRICKS, kagiPoints, lineBreak, pointFigureColumns, rangeBars, renko,
  type KagiPoint, type PointFigureColumn,
} from './series-walks'

export interface SeriesModel {
  type: ChartType
  source: Candle[]
  candles: Candle[]
  times: number[]
  kagi: KagiPoint[]
  pointFigure: PointFigureColumn[]
  boxSize: number
  /** What a Renko, Range, Kagi, Point & Figure or Line break chart was built with; null for any other type. */
  box: ResolvedBox | null
  microBars: Candle[]
}

/**
 * The series a chart type draws from `source`. A box chart's size and the
 * rest come from `box` (the candle layer holds it, so it's worked out once);
 * without one they're the defaults, worked out from `source` here.
 */
export function buildSeriesModel(
  type: ChartType,
  source: readonly Candle[],
  footprintSource: readonly Candle[] = [],
  box?: ResolvedBox,
): SeriesModel {
  return new SeriesStream(type, source.slice(), footprintSource, box).model
}

type Row = { time: number }

/**
 * A chart type's series over candles that keep coming. Built once from
 * `source`, which it reads and never copies; when the caller changes the last
 * candle or adds one after it, `replacedLast()` and `appended()` bring the
 * model up to date by that one candle, to what building it again would give.
 * Anything else done to `source` needs a new stream.
 */
export class SeriesStream {
  readonly model: SeriesModel
  /** The walk a re-binned type is made by, while it can be carried on. */
  private walk: SeriesWalk<Row> | null = null
  /** Takes the walk back to before the candle still forming. */
  private rewind: (() => void) | null = null
  /** Rows before this one are settled: the forming candle can't change them. */
  private settled = 0

  constructor(type: ChartType, source: Candle[], footprintSource: readonly Candle[] = [], box?: ResolvedBox) {
    const resolved = isBoxChartType(type) ? box ?? resolveBox(type, undefined, source) : null
    const boxSize = resolved?.size ?? atrBoxSize(source)
    this.model = { type, source, candles: [], times: [], kagi: [], pointFigure: [], boxSize, box: resolved, microBars: [] }
    const model = this.model
    if (type === 'heikin') {
      model.candles = heikinAshi(source)
      model.times = timesOf(model.candles)
    } else if (isBoxChartType(type)) {
      this.place(this.walked())
    } else {
      // Drawn as they are: the source itself, no copy.
      model.candles = source
      model.times = timesOf(source)
      if (type === 'footprint') model.microBars = footprintSource.slice()
    }
  }

  /** The last candle of the source was replaced by one of the same time. False: build a new stream. */
  replacedLast(): boolean {
    const model = this.model
    const source = model.source
    const n = source.length
    if (n === 0) return false
    if (model.type === 'heikin') {
      model.candles[n - 1] = heikinBar(source[n - 1], model.candles[n - 2])
      model.boxSize = atrBoxSize(source)
      return true
    }
    if (!isBoxChartType(model.type)) {
      model.boxSize = atrBoxSize(source)
      return true
    }
    if (!this.walk || !this.rewind) return false
    this.rewind()
    return this.carryOn(source[n - 1])
  }

  /** A candle was added after the last of the source. False: build a new stream. */
  appended(): boolean {
    const model = this.model
    const source = model.source
    const n = source.length
    if (n === 0) return false
    const candle = source[n - 1]
    if (model.type === 'heikin') {
      model.candles.push(heikinBar(candle, model.candles[n - 2]))
      model.times.push(candle.time)
      model.boxSize = atrBoxSize(source)
      return true
    }
    if (!isBoxChartType(model.type)) {
      model.times.push(candle.time)
      model.boxSize = atrBoxSize(source)
      return true
    }
    if (!this.walk) return false
    // The candle that was forming is finished: the next one is walked from here.
    this.rewind = this.walk.mark()
    this.settled = Math.max(0, this.walk.rows.length - 1)
    return this.carryOn(candle)
  }

  /** Walks the forming candle from the mark, and brings the bar times up to date from there. */
  private carryOn(candle: Candle): boolean {
    const walk = this.walk
    if (!walk) return false
    walk.feed(candle)
    walk.settle()
    if (!walk.resumable()) return false
    const times = this.model.times
    const rows = walk.rows
    times.length = Math.min(times.length, this.settled)
    for (let i = times.length; i < rows.length; i += 1) times.push(rows[i].time)
    return true
  }

  /** The re-binned type's rows from the whole source, leaving its walk ready to carry on where it can. */
  private walked(): Row[] {
    const { type, source, box, boxSize } = this.model
    const n = source.length
    if (n === 0) return []
    if (type === 'range' && !(boxSize > 0)) return rangeBars(source, boxSize)
    let walk: SeriesWalk<Row>
    // A size that rests on every candle would change under a live one.
    let steady = true
    if (type === 'renko' || type === 'range') {
      const size = steppableSize(source, boxSize)
      steady = sizeRestsOnFirst(source)
      walk = type === 'renko' ? renkoWalk(source[0], size) : rangeWalk(source[0], size)
    } else if (type === 'linebreak') walk = lineBreakWalk(source[0], box?.lines)
    else if (type === 'kagi') walk = kagiWalk(source[0], boxSize)
    else walk = pointFigureWalk(source[0], boxSize, box?.reversal)
    for (let i = 1; i < n - 1; i += 1) walk.feed(source[i])
    let rewind: (() => void) | null = null
    if (n >= 2) {
      walk.settle()
      rewind = walk.mark()
      this.settled = Math.max(0, walk.rows.length - 1)
      walk.feed(source[n - 1])
    }
    walk.settle()
    if (rewind && steady && walk.resumable()) {
      this.walk = walk
      this.rewind = rewind
      return walk.rows
    }
    return walk.finish(source[n - 1])
  }

  private place(rows: Row[]): void {
    const model = this.model
    if (model.type === 'kagi') model.kagi = rows as KagiPoint[]
    else if (model.type === 'pnf') model.pointFigure = rows as PointFigureColumn[]
    else model.candles = rows as Candle[]
    model.times = timesOf(rows)
  }
}

function timesOf(rows: readonly Row[]): number[] {
  const times = new Array<number>(rows.length)
  for (let i = 0; i < rows.length; i += 1) times[i] = rows[i].time
  return times
}
