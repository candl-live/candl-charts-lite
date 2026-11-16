/**
 * CandleLayer — renders the price series and drives the shared vertical scale.
 *
 * Sibling of the trading + crosshair layers. Draws candles (reusing the extracted
 * wick-centred renderer) and reports the visible price extents so the base
 * auto-fits Y. It shows the last-price line ONLY when trade mode is off — in
 * trade mode the trading layer owns the price-axis story (bid/ask), so the
 * candle layer steps back to avoid double-drawing on the axis.
 */
import type { Candle } from '../../core/types'
import { placeOf } from '../../core/candle-place'
import type { ChartType } from '../../chart/chart-types'
import { ensureContrast } from '../../chart/contrast'
import { dashPattern, scaleFont, tagHeight } from '../../chart/themes'
import { formatIndexed, formatPercentChange, formatPrice } from '../../chart/scales'
import { UTC_CLOCK } from '../../chart/timezones'
import { drawNameTag, drawOutlinedTag, rightmostBarOnScreen } from './axis-tags'
import { SeriesStream, type SeriesModel } from '../../chart/series-model'
import { boxHasBars, boxLegendText, isBoxChartType, resolveBox, sanitizeBoxSettings, type BoxChartType, type BoxSettings, type ResolvedBox } from '../../chart/box-settings'
import { drawSeries } from '../../chart/series-renderers'
import type { Layer, PriceExtents, SurfaceFrame } from '../types'
import { restartsDaily } from '../../core/intervals'


/** The price tag, its line and the countdown while live data isn't live: grey, not the candle's colour. */
export const STALE_TAG_COLOR = '#6a6d78'

export class CandleLayer implements Layer {
  /** The chart's live data is reconnecting or unavailable: the price tag doesn't look live. */
  private feedStale = false
  private candles: Candle[] = []
  private footprintSource: Candle[] = []
  private chartType: ChartType = 'candles'
  /** The series the chart type draws, kept up to date candle by candle. */
  private stream = new SeriesStream('candles', this.candles)
  /** The chart's box settings: how Renko, Range, Kagi, Point & Figure and Line break are sized. */
  private boxSettings: BoxSettings | undefined
  /** Each box type's size once worked out from the bars, held until the chart is cleared (a new market or interval) or its settings change. */
  private heldBoxes = new Map<BoxChartType, ResolvedBox>()
  private boxChanged: (() => void) | null = null
  private boxText: string | null = null
  private tradeMode = false
  /** The series is hidden (the host's choice): the scale still fits it. */
  private hidden = false
  private precision: number
  private repaint: (() => void) | null = null
  /** Where the live price tag sat on the axis in the last frame, if drawn. */
  private lastTagBand: { top: number; bottom: number } | null = null
  /** The bar countdown under the price tag: off while the host plays old bars
   *  back (it would read 00:00 there). */
  private countdownShown = true
  /** The chart's bar length (its timeframe), for the countdown. The time
   *  scale's own length is the shortest gap between bars, which on a
   *  re-binned chart (range, Renko…) is the 1 ms that keeps its bar times
   *  apart, so the countdown read 00:00 there. Unset: the scale's. */
  private barIntervalMs: number | null = null
  /** Whether the market is open (the dot by the chart's title); null when not known, as for crypto. */
  private marketOpen: boolean | null = null
  private timesChanged: ((times: number[]) => void) | null = null
  /** The Baseline chart's base level (chart settings), 0 to 1 up the range shown. */
  private baselineLevel = 0.5
  private countdownTimer: ReturnType<typeof setInterval> | null = null
  /** The countdown was drawn since the timer last ticked. */
  private countdownDrawn = false
  /** The market's symbol, for its name label beside the price tag. */
  private symbolName = ''
  /** Where the previous day's close and the high and low tags sat on the axis in the last frame. */
  private extraTagBands: Array<{ top: number; bottom: number }> = []
  private prevCloseCache: { count: number; last: number; close: number | null } | null = null

  constructor(opts: { pricePrecision?: number } = {}) {
    this.precision = opts.pricePrecision ?? 2
  }

  /**
   * Keeps the bar countdown ticking when the feed is quiet: a repaint a second
   * while the countdown is on screen. A paint that draws it keeps the timer
   * going; a second with no such paint (the countdown off, the market closed,
   * the last price out of view, the chart off screen) stops it.
   */
  private keepCountdownTicking(): void {
    this.countdownDrawn = true
    if (this.countdownTimer !== null) return
    this.countdownTimer = setInterval(() => {
      if (!this.countdownDrawn) {
        this.stopCountdownTimer()
        return
      }
      this.countdownDrawn = false
      this.repaint?.()
    }, 1000)
  }

  private stopCountdownTimer(): void {
    if (this.countdownTimer === null) return
    clearInterval(this.countdownTimer)
    this.countdownTimer = null
  }

  onNeedsPaint(cb: () => void): void {
    this.repaint = cb
  }

  /** The price tag, its line, its name and the countdown go grey while the chart's live data isn't live. */
  setFeedStale(stale: boolean): void {
    if (this.feedStale === stale) return
    this.feedStale = stale
    this.repaint?.()
  }

  /** The symbol the name label reads. */
  setSymbolName(name: string): void {
    if (this.symbolName === name) return
    this.symbolName = name
    this.repaint?.()
  }

  setBaselineLevel(level: number): void {
    if (this.baselineLevel === level) return
    this.baselineLevel = level
    this.repaint?.()
  }

  onTimesChange(cb: (times: number[]) => void): void {
    this.timesChanged = cb
  }

  setChartType(type: ChartType): void {
    if (this.chartType === type) return
    this.chartType = type
    this.rebuildSeries(true)
  }

  /** The box settings. Sizes worked out from the bars are worked out again, now, and held from here. */
  setBoxSettings(settings: BoxSettings | undefined): void {
    const next = sanitizeBoxSettings(settings)
    if (JSON.stringify(next) === JSON.stringify(this.boxSettings)) return
    this.boxSettings = next
    this.heldBoxes.clear()
    if (isBoxChartType(this.chartType)) this.rebuildSeries(true)
  }

  /** What the box chart on screen was built with, as the legend writes it ("Renko [ATR(14), 250]"); null on any other type. */
  boxInUse(): { box: ResolvedBox; text: string } | null {
    const box = this.series.box
    return box && isBoxChartType(this.chartType) ? { box, text: boxLegendText(this.chartType, box) } : null
  }

  /** Called when the box chart's size, or whether there is one, changes (the legend writes it). */
  onBoxChange(cb: () => void): void {
    this.boxChanged = cb
  }

  /** The size a box type has: held once the bars it's worked out from are there, so a live bar or older ones loading don't re-bin the chart. */
  private boxFor(type: BoxChartType): ResolvedBox {
    const held = this.heldBoxes.get(type)
    if (held) return held
    const box = resolveBox(type, this.boxSettings, this.candles)
    if (boxHasBars(type, this.boxSettings, this.candles.length)) this.heldBoxes.set(type, box)
    return box
  }

  /** The timeframe's bar length, which the countdown counts down to. */
  setBarIntervalMs(ms: number): void {
    this.barIntervalMs = Number.isFinite(ms) && ms > 0 ? ms : null
  }

  /** The market opened or closed: while it's closed no bar is forming, so the countdown goes. */
  setMarketOpen(open: boolean | null): void {
    if (this.marketOpen === open) return
    this.marketOpen = open
    this.repaint?.()
  }

  isCountdownShown(): boolean {
    return this.countdownShown
  }

  setCountdownShown(shown: boolean): void {
    if (this.countdownShown === shown) return
    this.countdownShown = shown
    this.repaint?.()
  }

  setHidden(hidden: boolean): void {
    if (this.hidden === hidden) return
    this.hidden = hidden
    this.repaint?.()
  }

  /** Update the display precision (call on instrument change). */
  setPrecision(p: number): void {
    this.precision = p
    this.repaint?.()
  }

  setCandles(candles: Candle[]): void {
    // Own the mutable append buffer. Callers may retain their validation ledger;
    // sharing the array would let updateLast mutate both views at once.
    this.candles = candles.slice()
    // Cleared for a new market or interval: the sizes are worked out again from what comes.
    if (candles.length === 0) this.heldBoxes.clear()
    this.rebuildSeries(true)
  }

  /**
   * Insert OLDER bars ahead of the series (scroll-left history backfill). Bars at
   * or after the current first bar are dropped, so an overlapping re-fetch can
   * never duplicate a bar or break the strict time ordering the renderers assume.
   *
   * @returns how many bars were actually inserted — 0 means the caller has
   *   reached the start of the instrument's history.
   */
  prependCandles(older: readonly Candle[]): number {
    if (older.length === 0) return 0
    const boundary = this.candles.length > 0 ? this.candles[0].time : Number.POSITIVE_INFINITY
    const seen = new Set<number>()
    const fresh: Candle[] = []
    for (const candle of older) {
      if (candle.time >= boundary || seen.has(candle.time)) continue
      seen.add(candle.time)
      fresh.push(candle)
    }
    if (fresh.length === 0) return 0
    fresh.sort((a, b) => a.time - b.time)
    this.candles = [...fresh, ...this.candles]
    this.rebuildSeries(true)
    return fresh.length
  }

  /**
   * Let go of the OLDEST `count` bars (far history), keeping at least one. The surface moves its window by the
   * same count, so what is on screen stays where it is.
   *
   * @returns how many bars were let go.
   */
  trimOldest(count: number): number {
    const wanted = Math.floor(count)
    const drop = Number.isFinite(wanted) ? Math.min(this.candles.length - 1, Math.max(0, wanted)) : 0
    if (drop <= 0) return 0
    this.candles = this.candles.slice(drop)
    this.rebuildSeries(true)
    return drop
  }

  setFootprintSource(candles: readonly Candle[]): void {
    this.footprintSource = candles.slice()
    if (this.chartType === 'footprint') this.rebuildSeries(false)
  }

  clearFootprintSource(): void {
    this.footprintSource = []
    if (this.chartType === 'footprint') this.rebuildSeries(false)
  }

  /**
   * Append/replace the live (last) candle without reallocating history. The series
   * is kept strictly time-ordered. A candle OLDER than the last bar is a correction
   * (a feed putting an ended bar right, e.g. a data source's own bar for a minute
   * first built from its ticks): it replaces the bar of its time, or goes in its place
   * when that minute is missing.
   *
   * @returns `'appended'` when a NEW (newer) bar was pushed — the caller must then
   *   refresh the surface time scale (`setTimes`) so index↔time↔x mapping, the time
   *   axis, and the viewport clamp account for the new bar. `'replaced'` when a bar
   *   of the same timestamp was updated in place, `'inserted'` when an older one
   *   went in between. `'stale'` when the candle is older than every bar held: it
   *   is DROPPED (never added out of order) so the caller can report it.
   */
  updateLast(candle: Candle): 'appended' | 'replaced' | 'inserted' | 'stale' {
    const before = this.timesEnd()
    const done = this.place(candle)
    if (done === 'stale') return done
    // The live bar, or a new one after it: the series takes that one candle. Anything else is built again.
    const box = isBoxChartType(this.chartType) ? this.boxFor(this.chartType) : null
    const carried = done !== 'corrected' && done !== 'inserted' && box === this.series.box &&
      (done === 'appended' ? this.stream.appended() : this.stream.replacedLast())
    if (carried) this.seriesChanged(false, before)
    else this.rebuildSeries(false, before)
    return done === 'corrected' || done === 'live' ? 'replaced' : done
  }

  /**
   * Several bars at once (a page of newer history): each goes where `updateLast` would put it, and the series is
   * built once for them all.
   *
   * @returns how many were taken (all but the stale ones).
   */
  appendCandles(bars: readonly Candle[]): number {
    if (bars.length === 0) return 0
    const before = this.timesEnd()
    // A page is not a live tick: it goes into an array of its own, so a reader that tells the two apart by the
    // array (the indicators, which draw a tick's results a moment late) works a page out at once.
    const held = this.candles
    this.candles = held.slice()
    let taken = 0
    for (const bar of bars) if (this.place(bar) !== 'stale') taken += 1
    if (taken > 0) this.rebuildSeries(false, before)
    else this.candles = held
    return taken
  }

  /** Puts one bar into the candles held, in time order. `live`: it replaced the last bar; `corrected`: an older one. */
  private place(candle: Candle): 'appended' | 'live' | 'corrected' | 'inserted' | 'stale' {
    const n = this.candles.length
    if (n > 0) {
      const lastTime = this.candles[n - 1].time
      if (candle.time === lastTime) {
        this.candles[n - 1] = candle
        return 'live'
      }
      if (candle.time < lastTime) {
        const at = placeOf(this.candles, candle.time)
        if (at === 0 && this.candles[0].time !== candle.time) return 'stale'
        if (this.candles[at].time === candle.time) {
          this.candles[at] = candle
          return 'corrected'
        }
        this.candles.splice(at, 0, candle)
        return 'inserted'
      }
    }
    this.candles.push(candle)
    return 'appended'
  }

  setTradeMode(on: boolean): void {
    this.tradeMode = on
    this.repaint?.()
  }

  destroy(): void {
    this.stopCountdownTimer()
    this.candles = []
    this.footprintSource = []
    this.heldBoxes.clear()
    this.stream = new SeriesStream(this.chartType, this.candles)
    this.repaint = null
    this.timesChanged = null
    this.boxChanged = null
  }

  /** Baseline for the percent price-axis mode: the close of bar `first`, the
   *  first one on screen, so the axis shows the move across what's shown. */
  percentBaseline(first = 0): number | null {
    const bars = this.series.candles
    if (bars.length === 0) return null
    return bars[Math.min(bars.length - 1, Math.max(0, first))].close
  }

  /** Bar times for the base's time scale. */
  get times(): number[] {
    return this.series.times.slice()
  }

  /** Read-only candle view for sibling features such as magnet snapping. */
  get data(): readonly Candle[] {
    return this.candles
  }

  priceExtents(from: number, to: number): PriceExtents | null {
    if (this.chartType === 'kagi') return pointExtents(this.series.kagi, from, to)
    if (this.chartType === 'pnf') return columnExtents(this.series.pointFigure, from, to)
    const candles = this.series.candles
    const n = candles.length
    if (n === 0) return null
    const lo = Math.max(0, from)
    const hi = Math.min(n - 1, to)
    let min = Infinity
    let max = -Infinity
    for (let i = lo; i <= hi; i++) {
      const c = candles[i]
      if (usesCloseOnlyScale(this.chartType)) {
        if (c.close < min) min = c.close
        if (c.close > max) max = c.close
      } else {
        if (c.low < min) min = c.low
        if (c.high > max) max = c.high
      }
    }
    return isFinite(min) && isFinite(max) ? { min, max } : null
  }

  private barColors: ((index: number) => string | null) | null = null

  /** Lets an indicator recolor candles (its bar colour); null removes the override. */
  setBarColors(colorAt: ((index: number) => string | null) | null): void {
    this.barColors = colorAt
    this.repaint?.()
  }

  render(ctx: CanvasRenderingContext2D, frame: SurfaceFrame): void {
    this.lastTagBand = null
    this.extraTagBands = []
    const n = this.series.times.length
    // No price chart while an indicator pane fills the chart.
    if (n === 0 || frame.plotHeight < 1 || this.hidden) return
    const from = Math.max(0, Math.floor(frame.ts.view.start))
    const to = Math.min(n - 1, Math.ceil(frame.ts.view.end))
    if (to < from) return
    // Clip candles to the plot rect so a wide (zoomed-in) rightmost bar can't
    // spill over the price axis, nor the bottom bar over the time axis. The
    // last-price pill is drawn AFTER this (outside the clip) so it can sit in the
    // axis gutter as intended.
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, frame.plotTop, frame.plotWidth, frame.plotHeight)
    ctx.clip()
    drawSeries(ctx, this.series, from, to, frame, this.barColors ?? undefined, this.baselineLevel)
    ctx.restore()

    if (!this.tradeMode) {
      const sourceLast = this.candles[this.candles.length - 1]
      if (!sourceLast) return
      const col = sourceLast.close >= sourceLast.open ? frame.colors.up : frame.colors.down
      // The other lines and tags go under the last price's.
      this.drawHighLow(ctx, frame, from, to)
      this.drawPrevClose(ctx, frame)
      this.drawRightmostClose(ctx, frame, n)
      this.drawLastPrice(ctx, frame, sourceLast.close, sourceLast.time, col)
    }
  }

  private get series(): SeriesModel {
    return this.stream.model
  }

  /** How many bar times the series has, and the last of them: what tells whether the time scale needs them again. */
  private timesEnd(): { count: number; last: number | undefined } {
    const times = this.series.times
    return { count: times.length, last: times[times.length - 1] }
  }

  private rebuildSeries(forceTimesChange: boolean, before = this.timesEnd()): void {
    const box = isBoxChartType(this.chartType) ? this.boxFor(this.chartType) : undefined
    // The stream reads the candles held, in place: a live bar is taken without building this again.
    this.stream = new SeriesStream(this.chartType, this.candles, this.footprintSource, box)
    this.seriesChanged(forceTimesChange, before)
  }

  /** After the series changed: the legend's box text, the time scale's bar times when they moved, and a repaint. */
  private seriesChanged(forceTimesChange: boolean, before: { count: number; last: number | undefined }): void {
    const text = this.boxInUse()?.text ?? null
    if (text !== this.boxText) {
      this.boxText = text
      this.boxChanged?.()
    }
    const after = this.timesEnd()
    if (forceTimesChange || before.count !== after.count || before.last !== after.last) this.timesChanged?.(this.series.times.slice())
    this.repaint?.()
  }

  axisTagBand(): { top: number; bottom: number } | null {
    return this.lastTagBand
  }

  axisTagBands(): ReadonlyArray<{ top: number; bottom: number }> {
    return this.extraTagBands
  }

  /** A price's line across the chart and its tag on the scale, as the settings show them. */
  private drawLevel(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, price: number, colour: string, line: boolean, label: boolean, dash: number[]): void {
    const y = frame.priceToY(price)
    if (!(y >= frame.plotTop && y <= frame.plotTop + frame.plotHeight)) return
    const ty = Math.round(y)
    ctx.save()
    if (line) {
      ctx.strokeStyle = colour
      ctx.lineWidth = 1
      ctx.setLineDash(dash)
      ctx.beginPath()
      ctx.moveTo(0, ty + 0.5)
      ctx.lineTo(frame.plotWidth, ty + 0.5)
      ctx.stroke()
      ctx.setLineDash([])
    }
    if (label) {
      const size = frame.settings.scaleTextSize
      const tag = tagHeight(size)
      const fill = ensureContrast(colour, '#ffffff')
      ctx.fillStyle = fill
      ctx.fillRect(frame.plotWidth + 1, ty - tag / 2, frame.width - frame.plotWidth - 1, tag)
      ctx.fillStyle = '#fff'
      ctx.font = scaleFont(size)
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillText(this.priceText(price, frame), frame.plotWidth + 6, ty)
      this.extraTagBands.push({ top: ty - tag / 2, bottom: ty + tag / 2 })
    }
    ctx.restore()
  }

  /**
   * Scrolled back, so the last bar is off screen: the close of the right-most
   * bar on screen, in an outlined tag of its colour on the scale (the live
   * price's solid tag still shows, over it). Bars of their own (Renko, Kagi…)
   * don't line up with the candles: none there.
   */
  private drawRightmostClose(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, n: number): void {
    if (!frame.settings.lastValueLabel || n !== this.candles.length) return
    const index = rightmostBarOnScreen(frame, n)
    if (index === null || index >= n - 1) return
    const bar = this.candles[index]
    if (!bar) return
    const y = frame.priceToY(bar.close)
    if (!(y >= frame.plotTop && y <= frame.plotTop + frame.plotHeight)) return
    const colour = bar.close >= bar.open ? frame.colors.up : frame.colors.down
    const size = frame.settings.scaleTextSize
    const tag = tagHeight(size)
    const ty = Math.round(y)
    drawOutlinedTag(ctx, frame, ty, tag, colour, this.priceText(bar.close, frame), scaleFont(size))
    this.extraTagBands.push({ top: ty - tag / 2, bottom: ty + tag / 2 })
  }

  /** A price as the scale reads it: the price, its percent change or its index from 100. */
  private priceText(price: number, frame: SurfaceFrame): string {
    const base = frame.percentBaseline ?? null
    if (base === null) return formatPrice(price, this.precision)
    return frame.priceMode === 'indexed' ? formatIndexed(price, base) : formatPercentChange(price, base)
  }

  /** High and low: the highest and lowest prices among the bars on screen. */
  private drawHighLow(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, from: number, to: number): void {
    const settings = frame.settings
    if (!settings.highLowLabels && !settings.highLowLines) return
    const extents = this.priceExtents(from, to)
    if (!extents) return
    this.drawLevel(ctx, frame, extents.max, frame.colors.up, settings.highLowLines, settings.highLowLabels, [1, 3])
    this.drawLevel(ctx, frame, extents.min, frame.colors.down, settings.highLowLines, settings.highLowLabels, [1, 3])
  }

  /** The previous day's close (the exchange's day; on daily bars, the bar before the last; none on longer bars). */
  private drawPrevClose(ctx: CanvasRenderingContext2D, frame: SurfaceFrame): void {
    const settings = frame.settings
    if (!settings.prevCloseLabel && !settings.prevCloseLine) return
    const close = this.previousDayClose(frame)
    if (close === null) return
    this.drawLevel(ctx, frame, close, settings.prevCloseLineColor ?? frame.colors.mutedText, settings.prevCloseLine, settings.prevCloseLabel, [4, 4])
  }

  previousDayClose(frame: Pick<SurfaceFrame, 'ts' | 'sessionClock'>): number | null {
    const candles = this.candles
    const last = candles[candles.length - 1]
    if (!last || candles.length < 2) return null
    const cached = this.prevCloseCache
    if (cached && cached.count === candles.length && cached.last === last.time) return cached.close
    let close: number | null = null
    const dayMs = 86_400_000
    const interval = this.barIntervalMs ?? frame.ts.intervalMs
    // A weekly or monthly bar before the last closed weeks ago: no day's close to show.
    if (interval > dayMs) close = null
    else if (interval === dayMs) close = candles[candles.length - 2].close
    else {
      const clock = frame.sessionClock ?? UTC_CLOCK
      const dayOf = (time: number): number => Math.floor((time + clock.offsetMs(time)) / dayMs)
      const today = dayOf(last.time)
      for (let index = candles.length - 2; index >= 0; index -= 1) {
        if (dayOf(candles[index].time) < today) {
          close = candles[index].close
          break
        }
      }
    }
    this.prevCloseCache = { count: candles.length, last: last.time, close }
    return close
  }

  private drawLastPrice(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, price: number, barTime: number, candleColor: string): void {
    this.lastTagBand = null
    // Not live: grey, in the line's colour too, until the data is back.
    const color = this.feedStale ? STALE_TAG_COLOR : candleColor
    const settings = frame.settings
    const y = frame.priceToY(price)
    if (y < frame.plotTop || y > frame.plotTop + frame.plotHeight) return
    const size = settings.scaleTextSize
    const tag = tagHeight(size)
    const small = Math.max(15, size + 4)
    // The tag, then the price in small print on a percent axis, then the countdown.
    const percent = frame.percentBaseline ?? null
    const countdown = this.countdownShown && settings.countdown && this.marketOpen !== false
    const below = (percent !== null ? small : 0) + (countdown ? small : 0)
    const ty = Math.round(y)
    ctx.save()
    if (settings.lastPriceLine) {
      const width = settings.lastPriceLineWidth
      const yl = ty + (width % 2 === 1 ? 0.5 : 0)
      ctx.strokeStyle = this.feedStale ? color : settings.lastPriceLineColor ?? color
      ctx.lineWidth = width
      ctx.setLineDash(dashPattern(settings.lastPriceLineStyle, width))
      ctx.beginPath()
      ctx.moveTo(0, yl)
      ctx.lineTo(frame.plotWidth, yl)
      ctx.stroke()
      ctx.setLineDash([])
    }
    if (!settings.lastValueLabel) {
      ctx.restore()
      return
    }
    this.lastTagBand = { top: ty - tag / 2, bottom: ty + tag / 2 + (below > 0 ? below + 1 : 0) }
    // The tag takes a deeper shade of the candle colour when needed, so its
    // white price reads at WCAG AA (the default green and red are too light).
    ctx.fillStyle = ensureContrast(color, '#ffffff')
    ctx.fillRect(frame.plotWidth + 1, ty - tag / 2, frame.width - frame.plotWidth - 1, tag)
    ctx.fillStyle = '#fff'
    ctx.font = scaleFont(size)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(this.priceText(price, frame), frame.plotWidth + 6, ty)
    // Symbol name label: the market's name in the tag's colour, just inside the chart.
    if (settings.symbolNameLabel && this.symbolName) drawNameTag(ctx, frame, this.symbolName, ty, ensureContrast(color, '#ffffff'), tag)
    let next = ty + tag / 2 + 1
    if (percent !== null) {
      // On a percent axis the tag shows the change; the price goes under it.
      ctx.fillStyle = frame.colors.crosshairTagBg
      ctx.fillRect(frame.plotWidth + 1, next, frame.width - frame.plotWidth - 1, small)
      ctx.fillStyle = frame.colors.crosshairTagText
      ctx.font = scaleFont(size - 1)
      ctx.fillText(formatPrice(price, this.precision), frame.plotWidth + 6, next + small / 2 + 0.5)
      next += small
    }
    if (countdown) this.drawBarCountdown(ctx, frame, barTime, next, small)
    ctx.restore()
  }

  /** The bar's time left, in a box `height` tall from `top` (just under the
   *  tag, or under the price in small print on a percent axis). */
  private drawBarCountdown(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, barTime: number, top: number, height: number): void {
    const intervalMs = this.barIntervalMs ?? frame.ts.intervalMs
    if (!Number.isFinite(intervalMs) || intervalMs <= 0) return
    const text = barCountdownText(barTime, intervalMs, Date.now())
    this.keepCountdownTicking()
    // Grey like the tag above it while the live data isn't live.
    ctx.fillStyle = this.feedStale ? ensureContrast(STALE_TAG_COLOR, '#ffffff') : frame.colors.crosshairTagBg
    ctx.fillRect(frame.plotWidth + 1, top, frame.width - frame.plotWidth - 1, height)
    ctx.fillStyle = this.feedStale ? '#fff' : frame.colors.crosshairTagText
    ctx.font = scaleFont(frame.settings.scaleTextSize - 1)
    ctx.fillText(text, frame.plotWidth + 6, top + height / 2 + 0.5)
  }
}

/** The time left in the bar opened at `barTime`, as m:ss (h:mm:ss over an hour). */
export function barCountdownText(barTime: number, intervalMs: number, now: number): string {
  const total = Math.max(0, Math.floor((barCloseTime(barTime, intervalMs) - now) / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const pad = (v: number): string => String(v).padStart(2, '0')
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`
}

/** When the bar opened at `barTime` closes: a monthly bar at the next calendar
 *  month (the scale's bar length is its shortest gap, 28–31 days), a bar of a
 *  length that restarts each day (5H) at midnight UTC at the latest, others
 *  one interval on. */
function barCloseTime(barTime: number, intervalMs: number): number {
  const day = 86_400_000
  if (intervalMs >= 28 * day && intervalMs <= 31 * day) {
    const date = new Date(barTime)
    return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1)
  }
  if (restartsDaily(intervalMs)) return Math.min(barTime + intervalMs, Math.floor(barTime / day) * day + day)
  return barTime + intervalMs
}

function usesCloseOnlyScale(type: ChartType): boolean {
  return type === 'line' || type === 'linemarkers' || type === 'step' || type === 'area' ||
    type === 'baseline' || type === 'columns'
}

function pointExtents(
  points: SeriesModel['kagi'],
  from: number,
  to: number,
): PriceExtents | null {
  const lo = Math.max(0, from)
  const hi = Math.min(points.length - 1, to)
  let min = Infinity
  let max = -Infinity
  for (let i = lo; i <= hi; i += 1) {
    min = Math.min(min, points[i].price)
    max = Math.max(max, points[i].price)
  }
  return isFinite(min) && isFinite(max) ? { min, max } : null
}

function columnExtents(
  columns: SeriesModel['pointFigure'],
  from: number,
  to: number,
): PriceExtents | null {
  const lo = Math.max(0, from)
  const hi = Math.min(columns.length - 1, to)
  let min = Infinity
  let max = -Infinity
  for (let i = lo; i <= hi; i += 1) {
    min = Math.min(min, columns[i].low)
    max = Math.max(max, columns[i].high)
  }
  return isFinite(min) && isFinite(max) ? { min, max } : null
}
