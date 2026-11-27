import { formatCompact, formatFullTime, formatPrice } from '../chart/scales'
import { localeVersion, numberFormat, words, type ChartWords } from '../core/locale'
import type { Candle } from '../core/types'
import type { IndicatorLayer } from '../indicators/indicator-layer'
import type { ChartSurface } from '../surface/chart-surface'
import { ensureStyleElement, escapeHtml, iconMarkup, isIcon } from './html'

/** The main chart's buttons, shown over the bottom middle of the plot. */
export type MainButton = 'zoomOut' | 'zoomIn' | 'scrollLeft' | 'scrollRight' | 'reset'
/** An indicator pane's buttons, shown at its top right. */
export type PaneButton = 'moveUp' | 'moveDown' | 'remove' | 'collapse' | 'maximize'
/** An indicator's buttons, shown after its row in the legend: show or hide it, its settings, remove it. */
export type IndicatorButton = 'visibility' | 'settings' | 'remove'
/** The price axis's buttons, at its foot. */
export type PriceAxisButton = 'auto' | 'log' | 'percent'

/** A button of your own: an SVG icon (markup or an element, drawn with currentColor; scripts, event handlers and links are taken out of it), a title and what it does. */
export interface CustomButton<Context> {
  icon: string | Element
  title: string
  onClick: (context: Context) => void
}

/** When a group of buttons shows: while the pointer is near ('hover', the default), always, or never. */
export type ControlsShow = 'hover' | 'always' | 'never'

export interface ControlGroup<Button extends string, Context> {
  show?: ControlsShow
  /** Which buttons, in order; built-in names and buttons of your own. Default: all the built-in ones. */
  buttons?: ReadonlyArray<Button | CustomButton<Context>>
}

export interface MainButtonContext {
  chart: unknown
}

export interface PaneButtonContext {
  chart: unknown
  /** The id of the indicator the pane belongs to (as createIndicator returned it). */
  indicatorId: string
}

/** The hover buttons: `false` (or show: 'never') for none. */
export interface ControlsOptions {
  main?: ControlGroup<MainButton, MainButtonContext> | false
  pane?: ControlGroup<PaneButton, PaneButtonContext> | false
  /** After each indicator's row in the legend, while the pointer is on the row. */
  indicator?: ControlGroup<IndicatorButton, PaneButtonContext> | false
  /** On the price axis, at its foot: 'auto' (the scale fits the bars; lit while it does), 'log' (logarithmic), 'percent'. Default ['auto', 'log'], shown while the pointer is on the axis. */
  priceAxis?: { show?: ControlsShow; buttons?: ReadonlyArray<PriceAxisButton> } | false
  /** Holding the mouse on a bar (half a second, without moving) shows its open, high, low, close, change and volume in a card. Default: true. */
  barDetails?: boolean
}

export const MAIN_BUTTONS: readonly MainButton[] = ['zoomOut', 'zoomIn', 'scrollLeft', 'scrollRight', 'reset']
export const PANE_BUTTONS: readonly PaneButton[] = ['moveUp', 'moveDown', 'remove', 'collapse', 'maximize']
export const INDICATOR_BUTTONS: readonly IndicatorButton[] = ['visibility', 'settings', 'remove']

const icon = (path: string): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`

const ICONS = {
  zoomOut: icon('<path d="M6 12h12"/>'),
  zoomIn: icon('<path d="M6 12h12M12 6v12"/>'),
  scrollLeft: icon('<path d="M14.5 6.5 9 12l5.5 5.5"/>'),
  scrollRight: icon('<path d="M9.5 6.5 15 12l-5.5 5.5"/>'),
  reset: icon('<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 4.5v4h4"/>'),
  moveUp: icon('<path d="M12 19V5M6 11l6-6 6 6"/>'),
  moveDown: icon('<path d="M12 5v14M6 13l6 6 6-6"/>'),
  remove: icon('<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12M10.5 10.5v5.5M13.5 10.5v5.5"/>'),
  collapse: icon('<path d="M8 5l4 4 4-4M8 19l4-4 4 4"/>'),
  expand: icon('<path d="M8 9l4-4 4 4M8 15l4 4 4-4"/>'),
  maximize: icon('<path d="M5 9V5h4M15 5h4v4M19 15v4h-4M9 19H5v-4"/>'),
  restore: icon('<path d="M9 5v4H5M19 9h-4V5M15 19v-4h4M5 15h4v4"/>'),
  eye: icon('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>'),
  settings: icon('<circle cx="12" cy="12" r="3.1"/><path d="M19.2 12a7.2 7.2 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7.4 7.4 0 0 0-2.1-1.2L14.3 3h-4l-.4 2.7a7.4 7.4 0 0 0-2.1 1.2l-2.3-1-2 3.4 2 1.5a7.2 7.2 0 0 0 0 2.4l-2 1.5 2 3.4 2.3-1a7.4 7.4 0 0 0 2.1 1.2l.4 2.7h4l.4-2.7a7.4 7.4 0 0 0 2.1-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2Z"/>'),
  eyeOff: icon('<path d="M4 4l16 16M9.9 5.7A9.8 9.8 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-3.2 3.9M6.3 7.6A15.6 15.6 0 0 0 2.5 12S6 18.5 12 18.5a9.4 9.4 0 0 0 4.3-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>'),
}

const MAIN_TITLES: Record<MainButton, keyof ChartWords> = {
  zoomOut: 'zoomOut',
  zoomIn: 'zoomIn',
  scrollLeft: 'scrollLeft',
  scrollRight: 'scrollRight',
  reset: 'resetView',
}

/** Each zoom press zooms this much; each scroll press moves this share of the view. */
const ZOOM_STEP = 1.25
const SCROLL_STEP = 0.1
/** How near the bottom middle of the plot the pointer must be for the main buttons to show (px). */
const HOVER_HALF_WIDTH = 190
const HOVER_HEIGHT = 120

const STYLE_ID = 'candl-charts-controls'
const STYLE = `
.candl-controls { --cc-bg: #ffffff; --cc-fg: #1f2430; --cc-hint: #6b7280; --cc-border: #d9dde6; --cc-hover: #eef0f4; --cc-ring: #5b8def; --cc-shadow: 0 6px 18px rgba(20, 24, 36, 0.16); }
.candl-controls[data-theme="dark"] { --cc-bg: #1e2128; --cc-fg: #e6e8ee; --cc-hint: #9aa1ad; --cc-border: #343944; --cc-hover: #2a2e37; --cc-ring: #7aa2ff; --cc-shadow: 0 6px 18px rgba(0, 0, 0, 0.32); }
.candl-controls { position: absolute; inset: 0; pointer-events: none; z-index: 5; }
.candl-nav, .candl-pane-buttons { position: absolute; display: flex; opacity: 0; pointer-events: none; transition: opacity 120ms; }
.candl-nav { gap: 8px; transform: translateX(-50%); }
.candl-pane-buttons { gap: 6px; }
.candl-nav.is-shown, .candl-nav:focus-within, .candl-pane-buttons.is-shown, .candl-pane-buttons:focus-within { opacity: 1; pointer-events: auto; }
.candl-controls button { display: inline-flex; align-items: center; justify-content: center; padding: 0; border-radius: 4px; color: var(--cc-fg); cursor: pointer; font: inherit; }
.candl-nav button { width: 32px; height: 32px; border: 0; background: color-mix(in srgb, var(--cc-bg) 88%, transparent); box-shadow: var(--cc-shadow); }
.candl-pane-buttons button { width: 28px; height: 28px; border: 1px solid var(--cc-border); background: var(--cc-bg); }
.candl-controls button:hover { background: var(--cc-hover); }
.candl-controls button:focus-visible { outline: 1px solid var(--cc-ring); outline-offset: 1px; }
.candl-controls svg { width: 18px; height: 18px; }
.candl-pane-buttons svg { width: 16px; height: 16px; }
.candl-controls .is-group-start { margin-left: 10px; }
.candl-pane-buttons.is-compact { gap: 4px; }
.candl-pane-buttons.is-compact button { width: 24px; height: 24px; }
.candl-pane-buttons.is-compact svg { width: 14px; height: 14px; }
.candl-row-buttons { position: absolute; display: flex; gap: 4px; opacity: 0; pointer-events: none; transform: translateY(-50%); transition: opacity 120ms; }
.candl-row-buttons.is-shown, .candl-row-buttons:focus-within { opacity: 1; pointer-events: auto; }
.candl-row-buttons button { width: 24px; height: 24px; border: 1px solid var(--cc-border); background: var(--cc-bg); }
.candl-row-buttons svg { width: 15px; height: 15px; }
.candl-bar-details { position: absolute; z-index: 1; min-width: 190px; padding: 8px 10px 9px; border: 1px solid var(--cc-border); border-radius: 4px; background: var(--cc-bg); color: var(--cc-fg); box-shadow: var(--cc-shadow); font: 12px/18px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; font-variant-numeric: tabular-nums; pointer-events: none; }
.candl-bar-details[hidden] { display: none; }
.candl-bar-details-head { display: flex; justify-content: space-between; gap: 12px; margin-bottom: 4px; padding-bottom: 4px; border-bottom: 1px solid var(--cc-border); }
.candl-bar-details-title { font-weight: 600; }
.candl-bar-details-time, .candl-bar-details dt { color: var(--cc-hint); }
.candl-bar-details dl { display: grid; grid-template-columns: auto 1fr; gap: 1px 16px; margin: 0; }
.candl-bar-details dd { margin: 0; text-align: right; }
.candl-bar-details dd.is-up { color: var(--cc-up); }
.candl-bar-details dd.is-down { color: var(--cc-down); }
@media (hover: none) { .candl-controls [data-show="hover"] { display: none; } }
@media (prefers-reduced-motion: reduce) { .candl-nav, .candl-pane-buttons { transition: none; } }
`

const ensureStyle = (): void => ensureStyleElement(STYLE_ID, STYLE)

interface Resolved<Button extends string, Context> {
  show: ControlsShow
  buttons: Array<Button | CustomButton<Context>>
}

export function resolveGroup<Button extends string, Context>(
  group: ControlGroup<Button, Context> | false | undefined,
  builtIns: readonly Button[],
  kind: string,
): Resolved<Button, Context> {
  if (group === false) return { show: 'never', buttons: [] }
  const show = group?.show === 'always' || group?.show === 'never' ? group.show : 'hover'
  const buttons: Array<Button | CustomButton<Context>> = []
  for (const button of group?.buttons ?? builtIns) {
    if (typeof button === 'string') {
      if (builtIns.includes(button)) buttons.push(button)
      else console.warn(`[candl-charts] no ${kind} button is called "${button}"; they are: ${builtIns.join(', ')}`)
    } else if (button && typeof button.onClick === 'function' && typeof button.title === 'string' && isIcon(button.icon)) {
      buttons.push(button)
    } else {
      console.warn(`[candl-charts] a ${kind} button of your own needs an icon (SVG markup or an element), a title and an onClick function`)
    }
  }
  return { show, buttons }
}

/** The price axis's buttons as given: which (unknown names left out, with a warning) and when they show. */
export function priceAxisGroup(group: ControlsOptions['priceAxis']): { buttons: PriceAxisButton[]; show: ControlsShow } {
  const known: readonly PriceAxisButton[] = ['auto', 'log', 'percent']
  const buttons = group === false ? [] : (group?.buttons ?? ['auto', 'log']).filter((button) => {
    if (known.includes(button)) return true
    console.warn(`[candl-charts] no price axis button is called "${button}"; they are: ${known.join(', ')}`)
    return false
  })
  const show = group === false ? 'never' : group?.show === 'hover' || group?.show === 'never' ? group.show : 'always'
  return { buttons, show }
}

/** What the buttons act on. */
export interface ControlsHost {
  chart: unknown
  container: HTMLElement
  surface: ChartSurface
  indicators: IndicatorLayer
  movePane(indicatorId: string, step: -1 | 1): void
  removeIndicator(indicatorId: string): void
  setIndicatorVisible(indicatorId: string, visible: boolean): void
  /** For the bar-details card: the bars, the bar length, the card's title and the up and down colours. */
  candles(): readonly Candle[]
  intervalMs(): number
  title(): string
  barColors(): { up: string; down: string }
}

/** How long the mouse is held on a bar before its details show, and how far it may stray meanwhile. */
const HOLD_MS = 500
const HOLD_SLOP_PX = 5

/** The hover buttons over a chart: the main chart's, and each indicator pane's. */
export class ChartControls {
  private readonly root: HTMLDivElement
  private readonly nav: HTMLDivElement
  private readonly panes: HTMLDivElement
  private main: Resolved<MainButton, MainButtonContext>
  private pane: Resolved<PaneButton, PaneButtonContext>
  private indicator: Resolved<IndicatorButton, PaneButtonContext>
  private readonly rows: HTMLDivElement
  rowBoxes: ReadonlyArray<{ id: string; y: number; right: number; hidden: boolean }> = []
  private rowKey = ''
  /** Each row's buttons by the row's id, and where they were last put: found and moved only when that changes. */
  private rowGroups = new Map<string, { group: HTMLElement; top: string; left: string }>()
  /** Where the canvas sits in the container, read once until the layout changes (layout()). */
  private canvasPlace: { top: number; left: number } | null = null
  private hoveredRow: string | null = null
  private hoveredPane: string | null = null
  private barDetailsOn: boolean
  private readonly details: HTMLDivElement
  private holdTimer = 0
  private holdStart: { x: number; y: number; id: number } | null = null
  /** Where the card was opened: moving away from there closes it. */
  private detailsAt: { x: number; y: number } | null = null
  private paneKey = ''
  private readonly cleanups: Array<() => void> = []

  constructor(private readonly host: ControlsHost, options: ControlsOptions = {}, theme: 'light' | 'dark' = 'light') {
    ensureStyle()
    this.main = resolveGroup(options.main, MAIN_BUTTONS, 'main')
    this.pane = resolveGroup(options.pane, PANE_BUTTONS, 'pane')
    this.indicator = resolveGroup(options.indicator, INDICATOR_BUTTONS, 'indicator')
    const { container } = host
    if (getComputedStyle(container).position === 'static') container.style.position = 'relative'
    this.root = document.createElement('div')
    this.root.className = 'candl-controls'
    this.nav = document.createElement('div')
    this.nav.className = 'candl-nav'
    this.nav.setAttribute('role', 'toolbar')
    this.nav.setAttribute('aria-label', words().chartView)
    this.panes = document.createElement('div')
    this.details = document.createElement('div')
    this.details.className = 'candl-bar-details'
    this.details.setAttribute('role', 'status')
    this.details.hidden = true
    this.barDetailsOn = options.barDetails !== false
    this.rows = document.createElement('div')
    this.root.append(this.panes, this.rows, this.nav, this.details)
    container.appendChild(this.root)
    this.setTheme(theme)
    this.renderNav()

    const listen = <K extends keyof HTMLElementEventMap>(target: HTMLElement, type: K, handler: (event: HTMLElementEventMap[K]) => void): void => {
      target.addEventListener(type, handler)
      this.cleanups.push(() => target.removeEventListener(type, handler))
    }
    listen(container, 'pointermove', (event) => this.onPointerMove(event))
    listen(container, 'pointerleave', () => {
      this.nav.classList.toggle('is-shown', this.main.show === 'always')
      this.showPane(null)
      this.showRow(null)
      this.cancelHold()
      this.hideDetails()
    })
    // Holding the mouse on a bar: its details in a card.
    listen(container, 'pointerdown', (event) => this.onHoldStart(event))
    listen(container, 'pointermove', (event) => {
      if (this.holdStart && event.pointerId === this.holdStart.id && Math.hypot(event.clientX - this.holdStart.x, event.clientY - this.holdStart.y) > HOLD_SLOP_PX) this.cancelHold()
      if (this.detailsAt && Math.hypot(event.clientX - this.detailsAt.x, event.clientY - this.detailsAt.y) > HOLD_SLOP_PX) this.hideDetails()
    })
    for (const type of ['pointerup', 'pointercancel'] as const) listen(container, type, () => this.cancelHold())
    listen(container, 'wheel', () => {
      this.cancelHold()
      this.hideDetails()
    })
    // A press on a button is the button's, not the start of a chart drag.
    listen(this.root, 'pointerdown', (event) => event.stopPropagation())
    listen(this.root, 'dblclick', (event) => event.stopPropagation())
    listen(this.nav, 'click', (event) => this.onNavClick(event))
    listen(this.panes, 'click', (event) => this.onPaneClick(event))
    listen(this.rows, 'click', (event) => this.onRowClick(event))
  }

  setOptions(options: ControlsOptions): void {
    if (options.barDetails !== undefined) {
      this.barDetailsOn = options.barDetails !== false
      if (!this.barDetailsOn) this.hideDetails()
    }
    if (options.main !== undefined) this.main = resolveGroup(options.main, MAIN_BUTTONS, 'main')
    if (options.pane !== undefined) this.pane = resolveGroup(options.pane, PANE_BUTTONS, 'pane')
    if (options.indicator !== undefined) {
      this.indicator = resolveGroup(options.indicator, INDICATOR_BUTTONS, 'indicator')
      this.rowKey = ''
      this.renderRows()
    }
    this.renderNav()
    this.paneKey = ''
    this.layout()
  }

  setTheme(theme: 'light' | 'dark'): void {
    this.root.dataset.theme = theme
  }

  /** The page's language changed: write the buttons' names in it. */
  refreshWords(): void {
    this.nav.setAttribute('aria-label', words().chartView)
    this.renderNav()
    this.paneKey = ''
    this.rowKey = ''
    this.renderPanes()
    this.renderRows()
  }

  /** Put the buttons where the chart's axes and panes are now. */
  layout(): void {
    const { surface } = this.host
    this.nav.style.left = `calc((100% - ${surface.priceAxisWidth()}px) / 2)`
    this.nav.style.bottom = `${surface.timeAxisHeight() + 14}px`
    // The canvas may have moved (the drawing sidebar came or went): its place is read again.
    this.canvasPlace = null
    this.renderPanes()
    this.renderRows()
  }

  /** The canvas's place in the container. Reading it makes the browser lay the page out, so it's read once per layout. */
  private canvasOffset(): { top: number; left: number } {
    if (this.canvasPlace) return this.canvasPlace
    const canvas = this.host.container.querySelector('canvas')
    if (!canvas) return { top: 0, left: 0 }
    this.canvasPlace = { top: canvas.offsetTop, left: canvas.offsetLeft }
    return this.canvasPlace
  }

  destroy(): void {
    this.cancelHold()
    for (const cleanup of this.cleanups.splice(0)) cleanup()
    this.root.remove()
  }

  private renderNav(): void {
    const { show, buttons } = this.main
    this.nav.hidden = show === 'never' || buttons.length === 0
    this.nav.dataset.show = show
    this.nav.classList.toggle('is-shown', show === 'always')
    this.nav.innerHTML = buttons.map((button, index) => {
      if (typeof button === 'string') {
        const start = button === 'scrollLeft' || button === 'reset'
        const title = escapeHtml(words()[MAIN_TITLES[button]] as string)
        return `<button type="button" data-main="${button}" class="${start && index > 0 ? 'is-group-start' : ''}" aria-label="${title}" title="${title}">${ICONS[button]}</button>`
      }
      const start = index > 0 && typeof buttons[index - 1] === 'string'
      return `<button type="button" data-custom="${index}" class="${start ? 'is-group-start' : ''}" aria-label="${escapeHtml(button.title)}" title="${escapeHtml(button.title)}">${iconMarkup(button.icon, button)}</button>`
    }).join('')
  }

  private renderPanes(): void {
    const { show, buttons } = this.pane
    const controls = show === 'never' ? [] : this.host.indicators.paneControls()
    const key = controls.map((c) => `${c.uid}|${c.label}|${c.canMoveUp}|${c.canMoveDown}|${c.collapsed}|${c.maximized}`).join('~') + `#${show}#${buttons.length}#${localeVersion()}`
    if (key !== this.paneKey) {
      this.paneKey = key
      const said = words()
      this.panes.innerHTML = controls.map((c) => {
        const markup = buttons.map((button, index) => {
          if (typeof button !== 'string') {
            return `<button type="button" data-custom="${index}" aria-label="${escapeHtml(button.title)}" title="${escapeHtml(button.title)}">${iconMarkup(button.icon, button)}</button>`
          }
          switch (button) {
            case 'moveUp': return c.canMoveUp ? this.paneButton(button, said.movePaneUp, ICONS.moveUp) : ''
            case 'moveDown': return c.canMoveDown ? this.paneButton(button, said.movePaneDown, ICONS.moveDown) : ''
            case 'remove': return this.paneButton(button, said.removeIndicator, ICONS.remove)
            case 'collapse': return c.maximized ? '' : this.paneButton(button, c.collapsed ? said.expandPane : said.collapsePane, c.collapsed ? ICONS.expand : ICONS.collapse)
            case 'maximize': return this.paneButton(button, c.maximized ? said.restorePane : said.maximizePane, c.maximized ? ICONS.restore : ICONS.maximize)
          }
        }).join('')
        return `<div class="candl-pane-buttons" role="toolbar" aria-label="${escapeHtml(c.label)} pane" data-show="${show}" data-pane="${escapeHtml(c.uid)}">${markup}</div>`
      }).join('')
    }
    // At each pane's top right, just left of its scale.
    const { top } = this.canvasOffset()
    const right = this.host.surface.priceAxisWidth() + 8
    for (const c of controls) {
      const group = this.panes.querySelector<HTMLElement>(`[data-pane="${CSS.escape(c.uid)}"]`)
      if (!group) continue
      group.style.top = `${top + Math.round(c.top) + (c.collapsed ? 2 : 4)}px`
      group.style.right = `${right}px`
      group.classList.toggle('is-compact', c.height < 40)
      group.classList.toggle('is-shown', show === 'always' || c.uid === this.hoveredPane)
    }
  }

  /** Where the legend drew each indicator's row: its buttons go just after it. */
  setRows(rows: ReadonlyArray<{ id: string; y: number; right: number; hidden: boolean }>): void {
    this.rowBoxes = rows
    this.renderRows()
  }

  private renderRows(): void {
    const { show, buttons } = this.indicator
    const rows = show === 'never' ? [] : this.rowBoxes
    const key = rows.map((row) => `${row.id}|${row.hidden}`).join('~') + `#${show}#${buttons.length}#${localeVersion()}`
    if (key !== this.rowKey) {
      this.rowKey = key
      const said = words()
      this.rows.innerHTML = rows.map((row) => {
        const markup = buttons.map((button, index) => {
          if (typeof button !== 'string') {
            return `<button type="button" data-custom="${index}" aria-label="${escapeHtml(button.title)}" title="${escapeHtml(button.title)}">${iconMarkup(button.icon, button)}</button>`
          }
          if (button === 'visibility') {
            const title = escapeHtml(row.hidden ? said.showIndicator : said.hideIndicator)
            return `<button type="button" data-row-button="visibility" aria-label="${title}" title="${title}">${row.hidden ? ICONS.eyeOff : ICONS.eye}</button>`
          }
          if (button === 'settings') {
            const title = escapeHtml(said.indicatorSettings)
            return `<button type="button" data-row-button="settings" aria-label="${title}" title="${title}">${ICONS.settings}</button>`
          }
          const remove = escapeHtml(said.removeIndicator)
          return `<button type="button" data-row-button="remove" aria-label="${remove}" title="${remove}">${ICONS.remove}</button>`
        }).join('')
        return `<div class="candl-row-buttons" role="toolbar" aria-label="${escapeHtml(said.indicator)}" data-show="${show}" data-row="${escapeHtml(row.id)}">${markup}</div>`
      }).join('')
      this.rowGroups = new Map([...this.rows.querySelectorAll<HTMLElement>('[data-row]')].map((group) => [group.dataset.row ?? '', { group, top: '', left: '' }]))
    }
    // The rows move with the crosshair (a value's text grows and shrinks): no reading of the page's layout here,
    // and a row's buttons are only moved when their place changed.
    const { top, left } = this.canvasOffset()
    for (const row of rows) {
      const held = this.rowGroups.get(row.id)
      if (!held) continue
      const rowTop = `${top + row.y}px`
      const rowLeft = `${left + Math.round(row.right) + 8}px`
      if (held.top !== rowTop) held.group.style.top = held.top = rowTop
      if (held.left !== rowLeft) held.group.style.left = held.left = rowLeft
      held.group.classList.toggle('is-shown', show === 'always' || row.id === this.hoveredRow)
    }
  }

  private showRow(id: string | null): void {
    if (id === this.hoveredRow) return
    this.hoveredRow = id
    const always = this.indicator.show === 'always'
    this.rows.querySelectorAll<HTMLElement>('[data-row]').forEach((group) => group.classList.toggle('is-shown', always || group.dataset.row === id))
  }

  private onRowClick(event: MouseEvent): void {
    const button = (event.target as Element).closest<HTMLElement>('button')
    const id = button?.closest<HTMLElement>('[data-row]')?.dataset.row
    if (!button || !id) return
    const custom = button.dataset.custom
    if (custom !== undefined) {
      const entry = this.indicator.buttons[Number(custom)]
      if (entry && typeof entry !== 'string') this.run(() => entry.onClick({ chart: this.host.chart, indicatorId: id }))
      return
    }
    if (button.dataset.rowButton === 'visibility') {
      const row = this.rowBoxes.find((entry) => entry.id === id)
      this.host.setIndicatorVisible(id, row ? row.hidden : true)
    } else if (button.dataset.rowButton === 'settings') {
      (this.host.chart as { openIndicatorSettings(id: string): void }).openIndicatorSettings(id)
    } else if (button.dataset.rowButton === 'remove') {
      this.host.removeIndicator(id)
      this.hoveredRow = null
    }
  }

  private paneButton(button: PaneButton, title: string, svg: string): string {
    const name = escapeHtml(title)
    return `<button type="button" data-pane-button="${button}" aria-label="${name}" title="${name}">${svg}</button>`
  }

  private showPane(uid: string | null): void {
    if (uid === this.hoveredPane) return
    this.hoveredPane = uid
    const always = this.pane.show === 'always'
    this.panes.querySelectorAll<HTMLElement>('[data-pane]').forEach((group) => group.classList.toggle('is-shown', always || group.dataset.pane === uid))
  }

  private onPointerMove(event: PointerEvent): void {
    if (event.pointerType === 'touch') return
    const canvas = this.host.container.querySelector('canvas')
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    const target = event.target as Element | null
    // The main buttons: near the bottom middle of the plot, or on them; never mid-drag.
    if (this.main.show === 'hover') {
      const { surface } = this.host
      const axis = surface.priceAxisWidth()
      const bottom = rect.height - surface.timeAxisHeight()
      const near = event.buttons === 0 && Math.abs(x - (rect.width - axis) / 2) <= HOVER_HALF_WIDTH && y >= bottom - HOVER_HEIGHT && y <= bottom
      this.nav.classList.toggle('is-shown', near || !!target?.closest?.('.candl-nav'))
    }
    // An indicator's buttons: while the pointer is on its legend row, or on them.
    if (this.indicator.show === 'hover') {
      const onButtons = target?.closest?.('[data-row]') as HTMLElement | null
      if (onButtons) this.showRow(onButtons.dataset.row ?? null)
      else if (event.buttons === 0) {
        const row = this.rowBoxes.find((box) => Math.abs(y - box.y) <= 10 && x >= 0 && x <= box.right + 8 + 24 * this.indicator.buttons.length + 8)
        this.showRow(row?.id ?? null)
      }
    }
    // A pane's buttons: while the pointer is over that pane, or on them.
    if (this.pane.show === 'hover') {
      const onButtons = target?.closest?.('[data-pane]') as HTMLElement | null
      if (onButtons) {
        this.showPane(onButtons.dataset.pane ?? null)
        return
      }
      if (event.buttons !== 0) return
      this.renderPanes()
      const over = x >= 0 && x <= rect.width ? this.host.indicators.paneControls().find((c) => y >= c.top && y < c.top + c.height) : undefined
      this.showPane(over?.uid ?? null)
    }
  }

  private onNavClick(event: MouseEvent): void {
    const button = (event.target as Element).closest<HTMLElement>('button')
    if (!button) return
    const { surface } = this.host
    const custom = button.dataset.custom
    if (custom !== undefined) {
      const entry = this.main.buttons[Number(custom)]
      if (entry && typeof entry !== 'string') this.run(() => entry.onClick({ chart: this.host.chart }))
      return
    }
    switch (button.dataset.main as MainButton | undefined) {
      case 'zoomOut': surface.zoomBy(ZOOM_STEP); break
      case 'zoomIn': surface.zoomBy(1 / ZOOM_STEP); break
      case 'scrollLeft': surface.panBy(-SCROLL_STEP); break
      case 'scrollRight': surface.panBy(SCROLL_STEP); break
      case 'reset': surface.resetView(); break
    }
  }

  private onPaneClick(event: MouseEvent): void {
    const button = (event.target as Element).closest<HTMLElement>('button')
    const uid = button?.closest<HTMLElement>('[data-pane]')?.dataset.pane
    if (!button || !uid) return
    const custom = button.dataset.custom
    if (custom !== undefined) {
      const entry = this.pane.buttons[Number(custom)]
      if (entry && typeof entry !== 'string') this.run(() => entry.onClick({ chart: this.host.chart, indicatorId: uid }))
      return
    }
    const { indicators } = this.host
    switch (button.dataset.paneButton as PaneButton | undefined) {
      case 'moveUp': this.host.movePane(uid, -1); break
      case 'moveDown': this.host.movePane(uid, 1); break
      case 'remove': this.host.removeIndicator(uid); this.hoveredPane = null; break
      case 'collapse': indicators.togglePaneCollapsed(uid); break
      case 'maximize': indicators.togglePaneMaximized(uid); break
    }
    this.paneKey = ''
    this.renderPanes()
  }

  private onHoldStart(event: PointerEvent): void {
    this.cancelHold()
    this.hideDetails()
    // The mouse (or a pen), the main button, on the chart itself: not on a button, not on a scale.
    if (!this.barDetailsOn || event.pointerType === 'touch' || event.button !== 0) return
    if ((event.target as Element | null)?.closest?.('.candl-controls')) return
    const canvas = this.host.container.querySelector('canvas')
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    if (this.host.surface.axisRegionAt(event.clientX - rect.left, event.clientY - rect.top) !== null) return
    this.holdStart = { x: event.clientX, y: event.clientY, id: event.pointerId }
    this.holdTimer = window.setTimeout(() => {
      const start = this.holdStart
      this.holdStart = null
      if (start) this.showDetails(start.x, start.y)
    }, HOLD_MS)
  }

  private cancelHold(): void {
    window.clearTimeout(this.holdTimer)
    this.holdStart = null
  }

  private hideDetails(): void {
    this.detailsAt = null
    if (!this.details.hidden) this.details.hidden = true
  }

  /** The card for the bar (or volume bar) under the pointer, beside it and inside the chart. */
  private showDetails(clientX: number, clientY: number): void {
    const { container, surface, indicators } = this.host
    const canvas = container.querySelector('canvas')
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const target = indicators.barAt(clientX - rect.left, clientY - rect.top)
    const bars = this.host.candles()
    const bar = target ? bars[target.index] : undefined
    if (!target || !bar) return
    const previous = target.index > 0 ? bars[target.index - 1] : undefined
    const precision = surface.getPrecision()
    const price = (value: number): string => formatPrice(value, precision)
    const signed = (value: number, text: string): string => (value > 0 ? `+${text}` : text)
    const percent = (value: number, base: number): string => (base !== 0 ? `${signed(value, ((value / Math.abs(base)) * 100).toFixed(2))}%` : '—')
    const up = bar.close >= bar.open
    const said = words()
    const rows: Array<[string, string, ('up' | 'down')?]> = []
    if (target.volume) {
      rows.push([said.volume, numberFormat(0, 8).format(bar.volume), up ? 'up' : 'down'])
      if (Math.abs(bar.volume) >= 1000) rows.push([said.compact, formatCompact(bar.volume)])
      if (previous) {
        const change = bar.volume - previous.volume
        rows.push([said.vsPrevious, previous.volume > 0 ? percent(change, previous.volume) : '—', change >= 0 ? 'up' : 'down'])
      }
      rows.push([said.bar, up ? said.barUp : said.barDown, up ? 'up' : 'down'])
    } else {
      rows.push([said.open, price(bar.open)], [said.high, price(bar.high)], [said.low, price(bar.low)], [said.close, price(bar.close), up ? 'up' : 'down'])
      const base = previous?.close ?? bar.open
      const change = bar.close - base
      rows.push([previous ? said.change : said.changeFromOpen, `${signed(change, price(change))} (${percent(change, base)})`, change >= 0 ? 'up' : 'down'])
      rows.push([said.range, `${price(bar.high - bar.low)} (${percent(bar.high - bar.low, bar.low)})`.replace('(+', '(')])
      rows.push([said.volume, formatCompact(bar.volume)])
    }
    const time = formatFullTime(bar.time, this.host.intervalMs(), surface.timeStyle())
    const title = target.volume ? said.volume : this.host.title()
    this.details.innerHTML = `<div class="candl-bar-details-head"><span class="candl-bar-details-title">${escapeHtml(title)}</span><span class="candl-bar-details-time">${escapeHtml(time)}</span></div>`
      + `<dl>${rows.map(([name, value, tone]) => `<dt>${escapeHtml(name)}</dt><dd${tone ? ` class="is-${tone}"` : ''}>${escapeHtml(value)}</dd>`).join('')}</dl>`
    const colors = this.host.barColors()
    this.details.style.setProperty('--cc-up', colors.up)
    this.details.style.setProperty('--cc-down', colors.down)
    this.details.hidden = false
    // Beside the pointer, kept inside the chart.
    const box = container.getBoundingClientRect()
    const card = this.details.getBoundingClientRect()
    let left = clientX - box.left + 16
    let top = clientY - box.top + 16
    if (left + card.width > box.width - surface.priceAxisWidth() - 4) left = clientX - box.left - card.width - 16
    if (top + card.height > box.height - surface.timeAxisHeight() - 4) top = clientY - box.top - card.height - 16
    this.details.style.left = `${Math.max(4, left)}px`
    this.details.style.top = `${Math.max(4, top)}px`
    this.detailsAt = { x: clientX, y: clientY }
  }

  private run(action: () => void): void {
    try {
      action()
    } catch (error) {
      console.warn('[candl-charts] a button\'s onClick failed', error)
    }
  }
}
