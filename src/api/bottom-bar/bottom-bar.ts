import { clockLabel } from '../../chart/scales'
import type { ChartColors } from '../../chart/themes'
import { onLocaleChange } from '../../core/locale'
import type { Chart } from '../chart'
import { ensureStyleElement, escapeHtml } from '../html'
import { BOTTOM_BAR_HEIGHT, type BottomBarRange, type BottomBarSettings } from '../top-bar-options'
import type { Period } from '../types'
import { samePeriod } from '../top-bar/periods'
import { checkWords, uiWords as words } from '../top-bar/words'
import { paint, svg } from '../ui-tokens'
import { goToTime, rangeLabel, rangeTitle, rangeWindow, usableRanges, utcFields } from './ranges'

// The bar under the chart: 32 high (and 4 px below it) on the chart's ground, 28 px cells in 12 px figures.
const STYLE = `
.candl-bottombar { position: absolute; z-index: 7; bottom: 0; left: 0; right: 0; height: ${BOTTOM_BAR_HEIGHT}px; display: flex; align-items: center; gap: 4px; padding: 0 8px 4px; background: var(--cb-chart); color: var(--cb-fg); font-size: 12px; line-height: normal; overflow-x: auto; overflow-y: hidden; scrollbar-width: none; }
.candl-bottombar::-webkit-scrollbar { display: none; }
.candl-bottombar-ranges { flex: none; display: flex; align-items: center; gap: 2px; }
.candl-bottombar-gap { flex: 1 0 8px; }
.candl-bottombar button, .candl-bottombar-clock { flex: none; height: 28px; padding: 0 8px; display: inline-flex; align-items: center; gap: 6px; border: 0; border-radius: 4px; background: transparent; color: var(--cb-fg); font: inherit; font-size: 12px; font-variant-numeric: tabular-nums; white-space: nowrap; cursor: pointer; }
.candl-bottombar-clock { cursor: default; }
.candl-bottombar button:hover, .candl-bottombar button[aria-expanded="true"] { background: var(--cb-hover); }
.candl-bottombar button[data-range] { padding: 0 6px; color: var(--cb-muted); }
.candl-bottombar button[data-range][aria-pressed="true"] { color: var(--cb-fg); background: var(--cb-hover); }
.candl-bottombar button[data-goto] { margin-left: 2px; padding: 0 4px; color: var(--cb-muted); }
.candl-bottombar svg { width: 24px; height: 24px; }
.candl-goto { position: absolute; z-index: 21; width: 248px; padding: 12px; display: grid; gap: 10px; background: var(--cb-bg); color: var(--cb-fg); border: 1px solid var(--cb-border); border-radius: 4px; box-shadow: 0 12px 32px rgba(0, 0, 0, 0.4); font-size: 13px; line-height: normal; }
.candl-goto[hidden] { display: none; }
.candl-goto h3 { margin: 0; font-size: 16px; font-weight: 500; }
.candl-goto-fields { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px; }
.candl-goto input { min-width: 0; height: 32px; padding: 0 8px; border: 0; outline: 0; border-radius: 4px; background: var(--cb-field); color: var(--cb-fg); font: inherit; color-scheme: inherit; }
.candl-goto input[aria-invalid="true"] { box-shadow: inset 0 0 0 1px #ff4d5e; }
.candl-goto button { justify-self: end; height: 32px; padding: 0 14px; border: 0; border-radius: 4px; background: var(--cb-accent); color: var(--cb-accent-fg); font: inherit; font-size: 14px; font-weight: 500; cursor: pointer; }
`

const CALENDAR = svg('<rect x="4.5" y="5.5" width="15" height="14" rx="2"/><path d="M4.5 10h15M8.5 3.5v4M15.5 3.5v4"/>')

/** The clock's time, 'HH:MM:SS UTC', or 'h:MM:SS AM UTC' in 12 hours. */
export const clockText = (now: number, hour12 = false): string => `${clockLabel(new Date(now), hour12, true)} UTC`

/**
 * The bar under the chart: the range buttons (each switches to its period, then
 * shows that span ending at the latest bar), Go to (a date, and a time on an
 * intraday chart: the chart scrolls there) and the time now in UTC, ticking on
 * the second. It scrolls sideways when the chart is too narrow for it.
 */
export class BottomBar {
  readonly element: HTMLDivElement
  private readonly goto: HTMLDivElement
  private settings: BottomBarSettings | null = null
  private readonly cleanups: Array<() => void> = []
  /** The range pressed last, marked until the view is moved by hand or another period is picked. */
  private marked: BottomBarRange | null = null
  /** Each press: a later one wins over one still waiting for its bars. */
  private press = 0
  private waiting: (() => void) | null = null
  private timer = 0

  constructor(private readonly container: HTMLElement, private readonly chart: Chart) {
    ensureStyleElement('candl-charts-bottom-bar', STYLE)
    checkWords()
    this.element = document.createElement('div')
    this.element.className = 'candl-bottombar'
    this.element.setAttribute('role', 'toolbar')
    this.goto = document.createElement('div')
    this.goto.className = 'candl-goto'
    this.goto.setAttribute('role', 'dialog')
    this.goto.hidden = true
    container.append(this.element, this.goto)
    const listen = <K extends keyof HTMLElementEventMap>(target: HTMLElement | Document, type: K, handler: (event: HTMLElementEventMap[K]) => void): void => {
      target.addEventListener(type, handler as EventListener)
      this.cleanups.push(() => target.removeEventListener(type, handler as EventListener))
    }
    for (const element of [this.element, this.goto]) {
      listen(element, 'pointerdown', (event) => event.stopPropagation())
      listen(element, 'wheel', (event) => event.stopPropagation())
      listen(element, 'keydown', (event) => this.onKey(event))
    }
    listen(this.element, 'click', (event) => this.onClick(event))
    listen(this.goto, 'click', (event) => {
      if ((event.target as Element).closest('button')) this.go()
    })
    // A scroll, a zoom or a drag on the chart: the range no longer says what is shown.
    const unmark = (event: Event): void => {
      if (!this.element.contains(event.target as Node) && !this.goto.contains(event.target as Node)) this.mark(null)
      if (!this.goto.hidden && !this.goto.contains(event.target as Node) && !(event.target as Element).closest?.('[data-goto]')) this.closeGoTo(false)
    }
    listen(container, 'wheel', unmark)
    listen(container, 'pointerdown', unmark)
    this.cleanups.push(onLocaleChange(() => {
      checkWords()
      this.render()
    }))
    this.tick()
  }

  update(settings: BottomBarSettings, theme: 'light' | 'dark', colors: ChartColors): void {
    paint(this.element, theme, colors)
    paint(this.goto, theme, colors)
    const changed = JSON.stringify(settings) !== JSON.stringify(this.settings)
    this.settings = settings
    if (changed) this.render()
    else {
      this.mark(this.marked)
      this.showClock()
    }
  }

  /** Its place: under the chart from `right` px in from the container's right; its buttons start past the sidebar when there is one. */
  place(left: number, right: number): void {
    this.element.style.right = `${right}px`
    this.element.style.paddingLeft = `${left > 0 ? left + 4 : 8}px`
  }

  destroy(): void {
    for (const cleanup of this.cleanups.splice(0)) cleanup()
    this.waiting?.()
    window.clearTimeout(this.timer)
    this.element.remove()
    this.goto.remove()
  }

  private render(): void {
    const settings = this.settings
    if (!settings) return
    const w = words()
    this.element.setAttribute('aria-label', w.bottomBar)
    const ranges = usableRanges(settings)
    const buttons = ranges.map(({ range, period }) =>
      `<button type="button" data-range="${range}" data-span="${period.span}" data-type="${period.type}" aria-pressed="${range === this.marked}" title="${escapeHtml(rangeTitle(range, period, w))}">${escapeHtml(rangeLabel(range, w))}</button>`).join('')
    this.element.innerHTML = (buttons ? `<div class="candl-bottombar-ranges" role="group">${buttons}</div>` : '')
      + (settings.goTo ? `<button type="button" data-goto aria-haspopup="dialog" aria-expanded="${!this.goto.hidden}" aria-label="${escapeHtml(w.goTo)}" title="${escapeHtml(w.goTo)}">${CALENDAR}</button>` : '')
      + '<span class="candl-bottombar-gap"></span>'
      + (settings.clock ? `<span class="candl-bottombar-clock" role="timer" aria-label="${escapeHtml(w.goToClock)}">${clockText(Date.now(), this.chart.getStyles().hour12)}</span>` : '')
    if (!settings.goTo) this.closeGoTo(false)
  }

  /** The time now on the clock, in the chart's 12 or 24 hours. */
  private showClock(): void {
    const clock = this.element.querySelector('.candl-bottombar-clock')
    const text = clockText(Date.now(), this.chart.getStyles().hour12)
    if (clock && clock.textContent !== text) clock.textContent = text
  }

  /** The clock, on each second as the computer's clock turns it. */
  private tick(): void {
    this.showClock()
    this.timer = window.setTimeout(() => this.tick(), 1000 - (Date.now() % 1000) + 5)
  }

  private mark(range: BottomBarRange | null): void {
    this.marked = range
    for (const button of this.element.querySelectorAll<HTMLElement>('[data-range]')) button.setAttribute('aria-pressed', String(button.dataset.range === range))
  }

  private onClick(event: MouseEvent): void {
    const button = (event.target as Element).closest<HTMLButtonElement>('button')
    if (!button) return
    if (button.dataset.goto !== undefined) {
      if (this.goto.hidden) this.openGoTo(button)
      else this.closeGoTo()
      return
    }
    const range = button.dataset.range as BottomBarRange | undefined
    if (range) this.showRange(range, { span: Number(button.dataset.span), type: button.dataset.type as Period['type'] })
  }

  /** Switch to the range's period (its bars, once they've loaded), then show its span ending at the latest bar. */
  private showRange(range: BottomBarRange, period: Period): void {
    const press = ++this.press
    this.waiting?.()
    this.waiting = null
    this.mark(range)
    const show = (): void => {
      if (press !== this.press || this.chart.isDisposed()) return
      const bars = this.chart.getDataList()
      if (bars.length === 0) return
      this.chart.setVisibleRange(rangeWindow(range, bars[0].timestamp, bars[bars.length - 1].timestamp, period))
      this.mark(range)
    }
    if (samePeriod(this.chart.getPeriod(), period)) {
      show()
      return
    }
    const off = this.chart.on('dataLoaded', (loaded) => {
      if (loaded.type !== 'init') return
      off()
      this.waiting = null
      show()
    })
    this.waiting = off
    this.chart.setPeriod(period)
  }

  private openGoTo(button: HTMLElement): void {
    const w = words()
    const bars = this.chart.getDataList()
    const period = this.chart.getPeriod()
    const intraday = !period || period.type === 'second' || period.type === 'minute' || period.type === 'hour'
    const range = this.chart.getVisibleRange()
    const at = utcFields(range ? Math.min((range.from + range.to) / 2, bars[bars.length - 1]?.timestamp ?? Date.now()) : Date.now())
    this.goto.setAttribute('aria-label', w.goTo)
    this.goto.innerHTML = `<h3>${escapeHtml(w.goTo)}</h3><div class="candl-goto-fields">`
      + `<input type="date" data-field="date" value="${at.date}" aria-label="${escapeHtml(w.goToDate)}">`
      + (intraday ? `<input type="time" data-field="time" value="${at.time}" aria-label="${escapeHtml(w.goToTime)}">` : '')
      + `</div><button type="button">${escapeHtml(w.goToGo)}</button>`
    this.goto.hidden = false
    button.setAttribute('aria-expanded', 'true')
    // Above its button, kept inside the chart.
    const box = this.container.getBoundingClientRect()
    const anchor = button.getBoundingClientRect()
    this.goto.style.left = `${Math.max(8, Math.min(anchor.left - box.left, box.width - this.goto.offsetWidth - 8))}px`
    this.goto.style.top = `${Math.max(8, anchor.top - box.top - this.goto.offsetHeight - 8)}px`
    this.goto.querySelector<HTMLInputElement>('input')?.focus()
  }

  private closeGoTo(restore = true): void {
    if (this.goto.hidden) return
    const hadFocus = this.goto.contains(document.activeElement)
    this.goto.hidden = true
    const button = this.element.querySelector<HTMLElement>('[data-goto]')
    button?.setAttribute('aria-expanded', 'false')
    if (restore && hadFocus) button?.focus({ preventScroll: true })
  }

  /** Scroll to Go to's date (and time), the zoom kept: it is put in the middle; before the first bar (or too near it), the first bar starts the view. Nothing more is loaded for it. */
  private go(): void {
    const bars = this.chart.getDataList()
    const date = this.goto.querySelector<HTMLInputElement>('[data-field="date"]')
    if (!date) return
    const time = bars.length > 0 ? goToTime(date.value, this.goto.querySelector<HTMLInputElement>('[data-field="time"]')?.value ?? '', bars[0].timestamp, bars[bars.length - 1].timestamp) : NaN
    date.setAttribute('aria-invalid', String(Number.isNaN(time)))
    if (Number.isNaN(time)) return
    const shown = this.chart.getVisibleRange()
    const half = shown ? (shown.to - shown.from) / 2 : 0
    // Near the first bar, it starts the view rather than sitting mid-way with nothing before it.
    const from = Math.max(time - half, bars[0].timestamp)
    if (half > 0) this.chart.setVisibleRange({ from, to: from + 2 * half })
    else this.chart.scrollToTime(time)
    this.mark(null)
    this.closeGoTo()
  }

  private onKey(event: KeyboardEvent): void {
    // Keys pressed in the bar or in Go to are their own, not the chart's.
    event.stopPropagation()
    if (event.key === 'Escape' && !this.goto.hidden) {
      event.preventDefault()
      this.closeGoTo()
    } else if (event.key === 'Enter' && this.goto.contains(event.target as Node) && (event.target as Element).tagName === 'INPUT') {
      event.preventDefault()
      this.go()
    }
  }
}
