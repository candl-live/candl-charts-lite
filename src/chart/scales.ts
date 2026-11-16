/**
 * Bar-index based time scale + per-pane linear price scale,
 * plus number/time formatting helpers shared by the renderers.
 */

import { UTC_CLOCK, type ZoneClock } from './timezones'

/** Fractional bar-index viewport. Bar i occupies [i, i+1); its center is i + 0.5. */
export interface ViewState {
  start: number
  end: number
}

/**
 * Read-only view of the TimeScale handed to feature layers via SurfaceFrame.
 * Layers get every mapping/query method but none of the mutators — the base
 * surface owns the viewport, and a layer must never move it mid-frame.
 */
export interface TimeScaleView {
  readonly intervalMs: number
  readonly plotWidth: number
  readonly view: Readonly<ViewState>
  readonly count: number
  readonly range: number
  barSpacing(): number
  indexToX(index: number): number
  xToIndex(x: number): number
  centerX(index: number): number
  timeToIndex(time: number): number
  indexToTime(index: number): number
  timeToX(time: number): number
  xToTime(x: number): number
  visibleRange(): { from: number; to: number }
}

export class TimeScale {
  /** Candle open times, ascending (epoch ms). */
  private times: number[] = []
  /** Estimated uniform bar interval (ms), used to extrapolate beyond the data. */
  intervalMs = 60_000
  /** Plot-area width in CSS px (excludes the price axis column). */
  plotWidth = 0
  view: ViewState = { start: -80, end: 80 }

  setTimes(times: number[]): void {
    this.times = times
    if (times.length >= 2) {
      // Min positive delta is robust against gaps (weekends/outages), which
      // can only make deltas larger than the true interval, never smaller.
      // Except one: a length that restarts at midnight (5H) has a shorter last
      // bar each day, so a gap ending at 00:00 UTC doesn't count, unless every
      // bar starts at midnight (daily bars and up).
      let min = Infinity
      let anyMin = Infinity
      for (let i = 1; i < times.length; i++) {
        const d = times[i] - times[i - 1]
        if (d <= 0) continue
        if (d < anyMin) anyMin = d
        if (d < min && times[i] % DAY_MS !== 0) min = d
      }
      const interval = isFinite(min) ? min : anyMin
      if (isFinite(interval)) this.intervalMs = interval
    }
  }

  get count(): number {
    return this.times.length
  }

  get range(): number {
    return this.view.end - this.view.start
  }

  /** Width of one bar slot in CSS px. */
  barSpacing(): number {
    return this.range > 0 ? this.plotWidth / this.range : 0
  }

  /** Fractional bar index -> x (left-edge convention). */
  indexToX(index: number): number {
    return ((index - this.view.start) / (this.range || 1)) * this.plotWidth
  }

  /** x -> fractional bar index. */
  xToIndex(x: number): number {
    return this.view.start + (x / (this.plotWidth || 1)) * this.range
  }

  /** x of the center of bar `index`. */
  centerX(index: number): number {
    return this.indexToX(index + 0.5)
  }

  /**
   * time -> fractional bar index. Binary search inside the loaded range,
   * uniform-interval extrapolation outside of it.
   */
  timeToIndex(time: number): number {
    const t = this.times
    const n = t.length
    if (n === 0) return time / this.intervalMs
    if (time <= t[0]) return (time - t[0]) / this.intervalMs
    if (time >= t[n - 1]) return n - 1 + (time - t[n - 1]) / this.intervalMs
    // Greatest k with t[k] <= time.
    let lo = 0
    let hi = n - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (t[mid] <= time) lo = mid
      else hi = mid
    }
    const span = t[hi] - t[lo]
    return lo + (span > 0 ? (time - t[lo]) / span : 0)
  }

  /** Fractional bar index -> time. Inverse of timeToIndex (same extrapolation). */
  indexToTime(index: number): number {
    const t = this.times
    const n = t.length
    if (n === 0) return Math.round(index * this.intervalMs)
    if (index <= 0) return Math.round(t[0] + index * this.intervalMs)
    if (index >= n - 1) return Math.round(t[n - 1] + (index - (n - 1)) * this.intervalMs)
    const k = Math.floor(index)
    return Math.round(t[k] + (t[k + 1] - t[k]) * (index - k))
  }

  /** time -> x, anchored at bar centers (a drawing at a candle's time sits on that candle). */
  timeToX(time: number): number {
    return this.indexToX(this.timeToIndex(time) + 0.5)
  }

  /** x -> time. Inverse of timeToX. */
  xToTime(x: number): number {
    return this.indexToTime(this.xToIndex(x) - 0.5)
  }

  /** Inclusive [from, to] integer bar range intersecting the viewport (clamped to data). */
  visibleRange(): { from: number; to: number } {
    const from = Math.max(0, Math.floor(this.view.start))
    const to = Math.min(this.count - 1, Math.ceil(this.view.end))
    return { from, to }
  }

  /** The first bar whose middle is right of `left` px (what covers the plot's left edge,
   *  the drawing toolbar), within visibleRange(); its `from` when nothing covers it. */
  firstBarRightOf(left: number): number {
    const { from, to } = this.visibleRange()
    if (!(left > 0)) return from
    return Math.max(from, Math.min(Math.max(from, to), Math.ceil(this.xToIndex(left) - 0.5)))
  }
}

/** How a chart's price scale reads (its axis menu): prices, the change
 *  from the first bar on screen in percent, that change as an index from 100,
 *  or prices on a log scale. */
export type PriceMode = 'regular' | 'percent' | 'indexed' | 'log'
export const PRICE_MODES: readonly PriceMode[] = ['regular', 'percent', 'indexed', 'log']

export function isPriceMode(value: unknown): value is PriceMode {
  return typeof value === 'string' && (PRICE_MODES as readonly string[]).includes(value)
}

/**
 * Y-scale for one pane. `min`/`max` already include any vertical margins. In
 * `log` mode the price axis is logarithmic (min must be > 0) — equal screen
 * distances mean equal PERCENT moves, which is what traders expect from a "log
 * chart". `inverted`: higher prices lower down (Invert scale). priceToY/yToPrice
 * and the tick values all respect both.
 */
/** More price ticks than any chart is tall enough to label: where the loop that makes them stops, whatever the range. */
export const MAX_PRICE_TICKS = 2_000

export class PriceScale {
  constructor(
    public readonly top: number,
    public readonly height: number,
    public readonly min: number,
    public readonly max: number,
    public readonly log = false,
    public readonly inverted = false,
  ) {}

  get bottom(): number {
    return this.top + this.height
  }

  /** How far down the scale `price` is, 0 at the top to 1 at the bottom, upright. */
  private share(price: number): number {
    if (this.log) {
      const lo = Math.log(this.min)
      const span = Math.log(this.max) - lo || 1
      return (Math.log(this.max) - Math.log(Math.max(price, 1e-12))) / span
    }
    return (this.max - price) / ((this.max - this.min) || 1)
  }

  priceToY(price: number): number {
    const share = this.share(price)
    return this.top + (this.inverted ? 1 - share : share) * this.height
  }

  yToPrice(y: number): number {
    const raw = (y - this.top) / (this.height || 1)
    const share = this.inverted ? 1 - raw : raw
    if (this.log) {
      const hi = Math.log(this.max)
      const span = hi - Math.log(this.min) || 1
      return Math.exp(hi - share * span)
    }
    return this.max - share * (this.max - this.min)
  }

  /**
   * Nice round tick values inside the scale, skipping ones whose label would
   * be clipped at the pane edges. `minStep` lets the caller forbid steps finer
   * than the display precision (e.g. 10^-pricePrecision). In log mode, a range
   * spanning multiple decades uses 1/2/5×10^k decade ticks; a narrower range
   * (e.g. crypto within one decade) falls back to nice linear values, which read
   * cleanly and are positioned via the log priceToY anyway.
   */
  ticks(minStep = 0, spacing = 45): number[] {
    if (this.height <= 0) return []
    if (this.log && this.min > 0 && this.max > this.min) {
      const decades = this.logDecadeTicks()
      if (decades.length >= 3) return decades
    }
    return this.linearTicks(minStep, spacing)
  }

  /** `spacing`: roughly how many px apart the ticks should be. */
  private linearTicks(minStep: number, spacing = 45): number[] {
    const span = this.max - this.min
    if (!(span > 0)) return []
    const targetCount = Math.max(2, Math.floor(this.height / spacing))
    let step = niceStep(span / targetCount)
    if (minStep > 0 && step < minStep) step = minStep
    const out: number[] = []
    const first = Math.ceil(this.min / step)
    const limit = this.max + step * 0.5
    // Counted, never run until a comparison says stop: past 2^53 a count no
    // longer goes up by one (prices near 1e17 a few apart), and a range that
    // isn't finite has no end to reach. Either would spin for ever.
    const exact = Number.isSafeInteger(first) && Number.isSafeInteger(first + MAX_PRICE_TICKS)
    const base = first * step
    let previous = NaN
    for (let k = 0; k < MAX_PRICE_TICKS; k++) {
      const v = exact ? (first + k) * step : base + k * step
      if (!(v <= limit)) break
      // Where prices are too large to tell the steps apart, each one shows once.
      if (v === previous) continue
      previous = v
      const y = this.priceToY(v)
      if (y >= this.top + 8 && y <= this.bottom - 8) out.push(v)
    }
    return out
  }

  private logDecadeTicks(): number[] {
    const out: number[] = []
    const startExp = Math.floor(Math.log10(this.min))
    const endExp = Math.ceil(Math.log10(this.max))
    for (let e = startExp; e <= endExp; e++) {
      const decade = Math.pow(10, e)
      for (const m of [1, 2, 5]) {
        const v = m * decade
        if (v < this.min || v > this.max) continue
        const y = this.priceToY(v)
        if (y >= this.top + 8 && y <= this.bottom - 8) out.push(v)
      }
    }
    return out
  }
}

/** Round `raw` up to a "nice" step: 1, 2 or 5 times a power of ten. */
export function niceStep(raw: number): number {
  if (!(raw > 0) || !isFinite(raw)) return 1
  const mag = Math.pow(10, Math.floor(Math.log10(raw)))
  for (const m of [1, 2, 5]) {
    if (m * mag >= raw) return m * mag
  }
  return 10 * mag
}

/** Decimals needed to display values on a 1/2/5*10^k step grid. */
export function decimalsForStep(step: number): number {
  if (!(step > 0) || !isFinite(step)) return 2
  return Math.max(0, Math.min(8, -Math.floor(Math.log10(step) + 1e-9)))
}

/** One cached Intl.NumberFormat per precision — toLocaleString in hot render
 *  paths re-derives locale rules on every call, which is measurable at
 *  dozens-of-labels × 60fps. */
const priceFormatters = new Map<number, Intl.NumberFormat>()

/** Fixed-precision price with thousands separators. Zero never gets a minus
 *  sign, whether it's -0 (a scale's ticks below zero start at -0 × step) or a
 *  small negative that rounds to zero (pane scales read "-0.00"). */
export function formatPrice(value: number, precision: number): string {
  if (!isFinite(value)) return '—'
  let f = priceFormatters.get(precision)
  if (!f) {
    f = new Intl.NumberFormat('en-US', { minimumFractionDigits: precision, maximumFractionDigits: precision })
    priceFormatters.set(precision, f)
  }
  const text = f.format(value)
  return /^-[0.,]+$/.test(text) ? text.slice(1) : text
}

/** Decimals to show for a market trading around `price`: 2 from 100 up, more
 *  for cheaper markets (0.00001214 → 8), so small prices keep their digits. */
export function inferPricePrecision(price: number): number {
  if (!Number.isFinite(price) || price <= 0) return 2
  if (price >= 100) return 2
  return Math.max(2, Math.min(8, Math.ceil(-Math.log10(price)) + 4))
}

/** A reading on an indicator's own scale (RSI, MACD, volume…): big values
 *  compact (OBV 1.23M), everyday ones to 2 decimals, and small ones with
 *  enough decimals to keep about four digits (MACD on a 0.00001 coin). */
export function formatPaneValue(value: number): string {
  if (!isFinite(value)) return '—'
  const a = Math.abs(value)
  if (a >= 1e5) return formatCompact(value)
  if (a >= 1 || a === 0) return formatPrice(value, 2)
  return formatPrice(value, Math.min(10, Math.max(2, Math.ceil(-Math.log10(a)) + 3)))
}

/** How an indicator pane's axis labels its ticks: every label with the same
 *  decimals, from the step between them (at least 2), so a MACD axis reads
 *  1.00, 0.50, 0.00 rather than 1.00, 0.5000, 0.00. Big values stay
 *  compact (1.23M), and a lone tick reads as any other value. */
export function paneAxisFormatter(ticks: readonly number[]): (value: number) => string {
  if (ticks.length < 2 || ticks.some((tick) => Math.abs(tick) >= 1e5)) return formatPaneValue
  const decimals = Math.max(2, decimalsForStep(Math.abs(ticks[1]! - ticks[0]!)))
  return (value) => formatPrice(value, decimals)
}

/** Compact notation (1.23K / 4.56M / ...) — used for volume only. */
export function formatCompact(value: number): string {
  if (!isFinite(value)) return '—'
  const a = Math.abs(value)
  if (a >= 1e12) return (value / 1e12).toFixed(2) + 'T'
  if (a >= 1e9) return (value / 1e9).toFixed(2) + 'B'
  if (a >= 1e6) return (value / 1e6).toFixed(2) + 'M'
  if (a >= 1e3) return (value / 1e3).toFixed(2) + 'K'
  if (a >= 100) return value.toFixed(0)
  if (a >= 1) return value.toFixed(2)
  // Below 1, up to 4 decimals without trailing zeros: no volume reads "0", not "0.0000".
  const small = String(Number(value.toFixed(4)))
  return small === '-0' ? '0' : small
}

// ---------------------------------------------------------------------------
// Time axis ticks
// ---------------------------------------------------------------------------

export interface TimeTick {
  /** Integer bar index of the tick. */
  index: number
  /** x of the bar center. */
  x: number
  /** Time at that index (extrapolated outside the data). */
  time: number
}

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS

/** A tick spacing on the calendar: a fixed clock step (minutes or hours,
 *  counted from midnight), days within a month, months, or years. */
type TickStep =
  | { kind: 'clock'; ms: number }
  | { kind: 'days'; days: number }
  | { kind: 'months'; months: number }
  | { kind: 'years'; years: number }

const TICK_STEPS: readonly TickStep[] = [
  ...[1, 2, 5, 10, 15, 30].map((minutes) => ({ kind: 'clock', ms: minutes * MINUTE_MS }) as const),
  ...[1, 2, 3, 4, 6, 12].map((hours) => ({ kind: 'clock', ms: hours * HOUR_MS }) as const),
  ...[1, 2, 5, 10, 15].map((days) => ({ kind: 'days', days }) as const),
  ...[1, 2, 3, 6].map((months) => ({ kind: 'months', months }) as const),
  ...[1, 2, 5, 10, 25, 50, 100].map((years) => ({ kind: 'years', years }) as const),
]

function stepLength(step: TickStep): number {
  if (step.kind === 'clock') return step.ms
  if (step.kind === 'days') return step.days * DAY_MS
  if (step.kind === 'months') return step.months * 30.44 * DAY_MS
  return step.years * 365.25 * DAY_MS
}

/** Which step-sized slot of the calendar `time` falls in. Intraday charts
 *  read the chart's clock (its time zone); daily and longer bars the UTC date
 *  they open on (crypto days start at 00:00 UTC), as their labels do. */
function tickSlot(time: number, step: TickStep, clock: ZoneClock | null): number {
  const wall = clock ? time + clock.offsetMs(time) : time
  if (step.kind === 'clock') return Math.floor(wall / step.ms)
  const d = new Date(wall)
  const year = d.getUTCFullYear()
  const month = d.getUTCMonth()
  if (step.kind === 'years') return Math.floor(year / step.years)
  if (step.kind === 'months') return Math.floor((year * 12 + month) / step.months)
  const day = d.getUTCDate()
  return (year * 12 + month) * 32 + Math.floor((day - 1) / step.days)
}

/**
 * Time-axis ticks on calendar boundaries, about 90px apart: whole hours from
 * midnight, the start of a day, a month or a year. Each tick sits on the first
 * bar at or after its boundary, so a date label and the day separator mark the
 * bar where that day begins (a tick every N bars drifted: "4 Oct" landed on
 * 4 Oct 02:00, a session line at 18:00).
 */
export function computeTimeTicks(ts: TimeScaleView, clock: ZoneClock = UTC_CLOCK): TimeTick[] {
  const spacing = ts.barSpacing()
  if (!(spacing > 0) || ts.plotWidth <= 0 || ts.count === 0) return []
  const barMs = ts.intervalMs > 0 ? ts.intervalMs : MINUTE_MS
  const zone = barMs >= DAY_MS ? null : clock
  const wanted = Math.max(barMs, (90 / spacing) * barMs)
  const step = TICK_STEPS.find((candidate) => stepLength(candidate) >= wanted * 0.98) ?? TICK_STEPS[TICK_STEPS.length - 1]
  const out: TimeTick[] = []
  const first = Math.floor(ts.view.start)
  const last = Math.ceil(ts.view.end)
  let previous = tickSlot(ts.indexToTime(first - 1), step, zone)
  let lastX = -Infinity
  for (let i = first; i <= last; i++) {
    const time = ts.indexToTime(i)
    const slot = tickSlot(time, step, zone)
    if (slot === previous) continue
    previous = slot
    const x = ts.centerX(i)
    if (x < -1 || x > ts.plotWidth + 1) continue
    // Uneven bars (a market's overnight gap) can bring two boundaries close.
    if (x - lastX < 40) continue
    lastX = x
    out.push({ index: i, x, time })
  }
  return out
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function pad2(n: number): string {
  return n < 10 ? '0' + n : String(n)
}

/** The ways a date can be written (Chart settings > Scales and lines > Date
 *  format), in this order; the first day of each is "29 Sep '97". */
export const DATE_FORMATS = [
  "QQ 'yy", 'QQ yyyy', "dd MMM 'yy", "MMM 'yy", 'MMM dd, yyyy', 'MMM yyyy', 'MMM dd', 'dd MMM',
  'yyyy-MM-dd', 'yy-MM-dd', 'yy/MM/dd', 'yyyy/MM/dd', 'dd-MM-yyyy', 'dd-MM-yy', 'dd/MM/yy', 'dd/MM/yyyy', 'MM/dd/yy', 'MM/dd/yyyy',
] as const
export type DateFormat = typeof DATE_FORMATS[number]
export const DEFAULT_DATE_FORMAT: DateFormat = "dd MMM 'yy"

export function isDateFormat(value: unknown): value is DateFormat {
  return typeof value === 'string' && (DATE_FORMATS as readonly string[]).includes(value)
}

/** How a chart writes its times: on its clock, in 12 or 24 hours, its
 *  dates in a format, with the day of the week or not. */
export interface TimeStyle {
  clock: ZoneClock
  hour12: boolean
  dayOfWeek: boolean
  dateFormat: DateFormat
}

export const DEFAULT_TIME_STYLE: TimeStyle = Object.freeze({ clock: UTC_CLOCK, hour12: false, dayOfWeek: true, dateFormat: DEFAULT_DATE_FORMAT })

/** A date (the wall date's UTC fields) in `format`. */
export function formatDate(d: Date, format: DateFormat): string {
  const year = d.getUTCFullYear()
  const month = d.getUTCMonth()
  return format.replace(/yyyy|yy|MMM|MM|dd|QQ/g, (token) => {
    if (token === 'yyyy') return String(year)
    if (token === 'yy') return pad2(year % 100)
    if (token === 'MMM') return MONTHS[month]
    if (token === 'MM') return pad2(month + 1)
    if (token === 'dd') return pad2(d.getUTCDate())
    return `Q${Math.floor(month / 3) + 1}`
  })
}

/** "HH:mm" (24h) or "h:mm AM/PM" (12h) for a wall time (its UTC fields). */
export function clockLabel(d: Date, clock12: boolean, seconds = false): string {
  const tail = seconds ? `:${pad2(d.getUTCSeconds())}` : ''
  if (!clock12) return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}${tail}`
  const h = d.getUTCHours()
  const period = h < 12 ? 'AM' : 'PM'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}:${pad2(d.getUTCMinutes())}${tail} ${period}`
}

/** The time of day `time` reads on `clock`, with seconds: the clock under the chart. */
export function formatClockTime(time: number, clock: ZoneClock, clock12: boolean): string {
  return clockLabel(new Date(time + clock.offsetMs(time)), clock12, true)
}

/**
 * Label for a time-axis tick. Shows coarser units at period boundaries
 * (year > month > day) relative to the previous tick, on the chart's clock.
 */
export function formatTimeTickLabel(
  time: number,
  prevTime: number | null,
  intervalMs: number,
  style: Pick<TimeStyle, 'clock' | 'hour12'> = DEFAULT_TIME_STYLE,
): string {
  if (intervalMs >= 86_400_000) {
    // A daily bar is the UTC day it opens on, whatever the zone: west of UTC,
    // local time read 8 Oct's candle as 7 Oct.
    const d = new Date(time)
    const p = prevTime !== null ? new Date(prevTime) : null
    if (p && d.getUTCFullYear() !== p.getUTCFullYear()) return String(d.getUTCFullYear())
    if (!p || d.getUTCMonth() !== p.getUTCMonth()) return MONTHS[d.getUTCMonth()]
    return String(d.getUTCDate())
  }
  const d = new Date(time + style.clock.offsetMs(time))
  const p = prevTime !== null ? new Date(prevTime + style.clock.offsetMs(prevTime)) : null
  if (!p || d.getUTCDate() !== p.getUTCDate() || d.getUTCMonth() !== p.getUTCMonth() || d.getUTCFullYear() !== p.getUTCFullYear()) {
    return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`
  }
  return clockLabel(d, style.hour12)
}

/** Full date (+time for intraday intervals): the crosshair's time tag, the
 *  data window. A daily or longer bar is the day it opens on. */
export function formatFullTime(time: number, intervalMs: number, style: TimeStyle = DEFAULT_TIME_STYLE): string {
  const daily = intervalMs >= 86_400_000
  const d = new Date(daily ? time : time + style.clock.offsetMs(time))
  const date = `${style.dayOfWeek ? `${WEEKDAYS[d.getUTCDay()]} ` : ''}${formatDate(d, style.dateFormat)}`
  return daily ? date : `${date}  ${clockLabel(d, style.hour12)}`
}

/** A price indexed to 100 at `baseline` ("105.00", "98.50"): the Indexed to 100 axis's labels and tags. */
export function formatIndexed(value: number, baseline: number): string {
  return (value / baseline * 100).toFixed(2)
}

/** The Indexed to 100 axis's ticks: round index values (95, 100, 105…), as the prices they fall at. */
export function indexedTicks(scale: PriceScale, baseline: number, spacing?: number): number[] {
  if (!(baseline > 0)) return []
  const inIndex = new PriceScale(scale.top, scale.height, scale.min / baseline * 100, scale.max / baseline * 100)
  return inIndex.ticks(0.01, spacing).map((index) => baseline * index / 100)
}

/** A price as a change from `baseline` ("+1.50%", "−0.25%"): the percent axis's labels and tags. */
export function formatPercentChange(value: number, baseline: number): string {
  const percent = (value / baseline - 1) * 100
  const rounded = Math.abs(percent) < 0.005 ? 0 : percent
  const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : ''
  return `${sign}${Math.abs(rounded).toFixed(2)}%`
}

/** The percent axis's ticks: round percent steps from `baseline` (−1.5%,
 *  −1%, −0.5%…), as the prices they fall at. */
export function percentTicks(scale: PriceScale, baseline: number, spacing?: number): number[] {
  if (!(baseline > 0)) return []
  const inPercent = new PriceScale(scale.top, scale.height, (scale.min / baseline - 1) * 100, (scale.max / baseline - 1) * 100)
  return inPercent.ticks(0.01, spacing).map((percent) => baseline * (1 + percent / 100))
}
