import type { ChartColors } from '../../chart/themes'
import { onLocaleChange } from '../../core/locale'
import type { ChartChrome } from '../chrome'
import { supportedDrawingTools } from '../drawings'
import { ensureStyleElement, escapeHtml } from '../html'
import { RIGHT_BAR_WIDTH, RIGHT_PANEL_WIDTH, type RightBarSettings } from '../top-bar-options'
import { checkWords, uiWords as words } from '../top-bar/words'
import { paint, svg } from '../ui-tokens'
import { icon } from '../ui/icons'
import { indicatorWords } from '../ui/words-indicators'

// The right rail and its Layers panel: a 40 px rail and a 218 px panel, each 4 px off the edges round them.
const STYLE = `
.candl-rightbar { position: absolute; z-index: 6; top: 0; right: 0; bottom: 0; width: ${RIGHT_BAR_WIDTH}px; background: var(--cb-chart); pointer-events: none; font-size: 13px; line-height: normal; }
.candl-rightbar.is-open { width: ${RIGHT_BAR_WIDTH + RIGHT_PANEL_WIDTH}px; }
.candl-rightrail { position: absolute; top: 4px; right: 4px; bottom: 4px; width: 40px; display: flex; flex-direction: column; align-items: center; background: var(--cb-bg); box-shadow: var(--cb-bar-shadow); color: var(--cb-muted); border-radius: 4px; pointer-events: auto; }
.candl-rightrail button { position: relative; flex: none; display: grid; place-items: center; width: 40px; height: 40px; padding: 8px; border: 0; border-radius: 8px; box-shadow: inset 0 0 0 4px var(--cb-bg); background: transparent; color: inherit; cursor: pointer; }
.candl-rightrail button:hover { background: var(--cb-hover); color: var(--cb-fg); }
.candl-rightrail button[aria-pressed="true"] { background: color-mix(in srgb, var(--cb-accent) 24%, transparent); color: var(--cb-accent-text); }
.candl-rightrail svg { width: 24px; height: 24px; }
.candl-layers { position: absolute; top: 4px; right: ${RIGHT_BAR_WIDTH}px; bottom: 4px; width: ${RIGHT_PANEL_WIDTH - 4}px; display: flex; flex-direction: column; overflow: hidden; background: var(--cb-bg); box-shadow: var(--cb-bar-shadow); color: var(--cb-muted); border-radius: 4px; pointer-events: auto; }
.candl-layers[hidden] { display: none; }
.candl-layers-head { flex: none; display: flex; align-items: center; min-height: 40px; padding: 0 13px 0 15px; color: var(--cb-fg); line-height: 26px; }
.candl-layers-body { flex: 1; min-height: 0; overflow-y: auto; padding: 0 6px 8px; scrollbar-width: thin; scrollbar-color: var(--cb-border) transparent; }
.candl-layers-section + .candl-layers-section { margin-top: 6px; padding-top: 6px; border-top: 1px solid var(--cb-border); }
.candl-layers-title { padding: 4px 6px 3px; color: var(--cb-hint); font-size: 11px; font-weight: 500; letter-spacing: 0.06em; text-transform: uppercase; }
.candl-layers-row { position: relative; display: flex; align-items: center; gap: 6px; min-height: 28px; padding: 0 4px 0 6px; border-radius: 4px; color: var(--cb-fg); font-size: 13px; cursor: default; user-select: none; outline: none; }
.candl-layers-row:hover { background: var(--cb-hover); }
.candl-layers-row:focus-visible { box-shadow: inset 0 0 0 1px var(--cb-ring); outline: none; }
.candl-layers-row[aria-selected="true"] { background: color-mix(in srgb, var(--cb-accent) 26%, transparent); }
.candl-layers-row.is-hidden .candl-layers-icon, .candl-layers-row.is-hidden .candl-layers-name { opacity: 0.45; }
.candl-layers-icon { flex: none; width: 18px; height: 18px; display: grid; place-items: center; color: var(--cb-muted); }
.candl-layers-icon svg { width: 24px; height: 24px; }
.candl-layers-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.candl-layers-actions { flex: none; display: flex; gap: 1px; }
.candl-layers-actions button { width: 24px; height: 24px; padding: 3px; display: grid; place-items: center; border: 0; border-radius: 4px; background: transparent; color: var(--cb-muted); cursor: pointer; opacity: 0; }
.candl-layers-row:hover .candl-layers-actions button, .candl-layers-row:focus-within .candl-layers-actions button, .candl-layers-row[aria-selected="true"] .candl-layers-actions button, .candl-layers-actions button.is-on { opacity: 1; }
.candl-layers-actions button:hover { background: var(--cb-active); color: var(--cb-fg); }
.candl-layers-actions svg { width: 16px; height: 16px; }
.candl-layers-empty { margin: 8px 6px; color: var(--cb-hint); }
`

const ICONS = {
  layers: svg('<g opacity="0.6"><path d="M4.5 12.5L12.5 16.5 20.5 12.5"/><path d="M4.5 16.5L12.5 20.5 20.5 16.5"/></g><path d="M12.5 4.5L20.5 8.5 12.5 12.5 4.5 8.5Z"/>'),
  eye: svg('<path d="M3.5 12S6.6 6.5 12 6.5 20.5 12 20.5 12 17.4 17.5 12 17.5 3.5 12 3.5 12Z"/><circle cx="12" cy="12" r="2.5"/>'),
  eyeOff: svg('<path d="M5.5 5.5L18.5 18.5"/><path d="M9.3 7A7.7 7.7 0 0 1 12 6.5C17.4 6.5 20.5 12 20.5 12S19.5 13.8 17.8 15.3"/><path d="M14.5 17.1A7.6 7.6 0 0 1 12 17.5C6.6 17.5 3.5 12 3.5 12S4.5 10.3 6.2 8.8"/><path d="M10.2 10.2a2.5 2.5 0 0 0 3.6 3.6"/>'),
  lock: svg('<rect x="5.5" y="10.5" width="13" height="10" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/><circle cx="12" cy="15.5" r="1.2" fill="currentColor" stroke="none"/>'),
  unlock: svg('<rect x="5.5" y="10.5" width="13" height="10" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 6.7-1.4"/><circle cx="12" cy="15.5" r="1.2" fill="currentColor" stroke="none"/>'),
  trash: svg('<path d="M4.5 6.5H19.5M10.5 10.5V16.5M13.5 10.5V16.5"/><path d="M9.5 6.5V5A1.5 1.5 0 0 1 11 3.5h2A1.5 1.5 0 0 1 14.5 5v1.5"/><path d="M6.5 6.5V18.5a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2V6.5"/>'),
  indicator: svg('<g opacity="0.6"><path d="M5.5 19.5V16.5M9.5 19.5V13.5M13.5 19.5V15.5M17.5 19.5V11.5"/></g><path d="M3.5 12.5C6 12.5 7.5 8.5 10 8.5C12.5 8.5 13.5 11.5 15.5 9.5L17.09 7.91"/><circle cx="18.5" cy="6.5" r="2"/>'),
}

/** An indicator's name in the list, with its first input: 'RSI 14', 'MA 20', 'VOL'. */
export const indicatorLabel = (name: string, params: Record<string, number>): string => [name, ...Object.values(params).slice(0, 1)].join(' ')

/**
 * The bar down the chart's right edge, and the panel its button opens: Layers,
 * the drawings and the indicators on the chart, newest first. Each row shows or
 * hides its object, locks a drawing, and removes it; a press on a drawing's row
 * selects it on the chart. The list follows the chart as things come and go.
 */
export class RightBar {
  readonly element: HTMLDivElement
  private readonly rail: HTMLDivElement
  private readonly panel: HTMLDivElement
  private settings: RightBarSettings | null = null
  private readonly cleanups: Array<() => void> = []
  /** The drawing tools' icons, from their chunk (there once a drawing is). */
  private toolIcon: ((name: string) => string) | null = null
  private iconLoad: Promise<void> | null = null
  private gone = false

  constructor(private readonly chrome: ChartChrome) {
    ensureStyleElement('candl-charts-right-bar', STYLE)
    checkWords()
    const { container, chart } = chrome.host
    this.element = document.createElement('div')
    this.element.className = 'candl-rightbar'
    this.rail = document.createElement('div')
    this.rail.className = 'candl-rightrail'
    this.rail.setAttribute('role', 'toolbar')
    this.rail.setAttribute('aria-orientation', 'vertical')
    this.panel = document.createElement('div')
    this.panel.className = 'candl-layers'
    this.panel.setAttribute('role', 'region')
    this.panel.hidden = true
    this.element.append(this.panel, this.rail)
    container.appendChild(this.element)
    const listen = <K extends keyof HTMLElementEventMap>(target: HTMLElement, type: K, handler: (event: HTMLElementEventMap[K]) => void): void => {
      target.addEventListener(type, handler as EventListener)
      this.cleanups.push(() => target.removeEventListener(type, handler as EventListener))
    }
    // Its presses, wheel and keys are its own, not the chart's.
    listen(this.element, 'pointerdown', (event) => event.stopPropagation())
    listen(this.element, 'wheel', (event) => event.stopPropagation())
    listen(this.element, 'keydown', (event) => this.onKey(event))
    listen(this.element, 'click', (event) => this.onClick(event))
    // A double-click on an indicator's row opens its settings.
    listen(this.element, 'dblclick', (event) => {
      const row = (event.target as Element).closest<HTMLElement>('[data-kind="indicator"]')
      if (row && !(event.target as Element).closest('[data-action]')) this.chrome.host.chart.openIndicatorSettings(row.dataset.id as string)
    })
    // A press on the chart may select or let go of a drawing: the list marks it.
    listen(container, 'pointerup', (event) => {
      if (!this.element.contains(event.target as Node)) this.refresh()
    })
    this.cleanups.push(chart.on('indicatorChange', () => this.refresh()))
    this.cleanups.push(onLocaleChange(() => {
      checkWords()
      this.render()
    }))
  }

  update(settings: RightBarSettings, theme: 'light' | 'dark', colors: ChartColors): void {
    for (const element of [this.element, this.panel, this.rail]) paint(element, theme, colors)
    this.settings = settings
    this.render()
  }

  /** Below the top bar. */
  place(top: number): void {
    this.element.style.top = `${top}px`
  }

  /** What is on the chart changed: the list again. */
  refresh(): void {
    if (!this.panel.hidden) this.renderList()
  }

  destroy(): void {
    this.gone = true
    for (const cleanup of this.cleanups.splice(0)) cleanup()
    this.element.remove()
  }

  private render(): void {
    const settings = this.settings
    if (!settings) return
    const w = words()
    this.rail.setAttribute('aria-label', w.rightBar)
    this.rail.innerHTML = settings.items.map((item) =>
      `<button type="button" data-item="${item}" aria-pressed="${settings.open === item}" aria-label="${escapeHtml(w.layers)}" title="${escapeHtml(w.layers)}">${ICONS.layers}</button>`).join('')
    const open = settings.open === 'layers' && settings.items.includes('layers')
    this.element.classList.toggle('is-open', open)
    this.panel.hidden = !open
    this.panel.setAttribute('aria-label', w.layers)
    if (open) {
      this.panel.innerHTML = `<div class="candl-layers-head">${escapeHtml(w.layers)}</div><div class="candl-layers-body" role="tree" aria-label="${escapeHtml(w.layers)}"></div>`
      this.renderList()
    }
  }

  private renderList(): void {
    const body = this.panel.querySelector('.candl-layers-body')
    if (!body) return
    const { chart } = this.chrome.host
    const w = words()
    const selected = new Set(this.chrome.host.drawings()?.getSelectedIds() ?? [])
    const action = (name: string, label: string, glyph: string, on: boolean): string =>
      `<button type="button" data-action="${name}" class="${on ? 'is-on' : ''}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${glyph}</button>`
    const row = (kind: 'drawing' | 'indicator', id: string, name: string, glyph: string, visible: boolean, locked: boolean | null): string =>
      `<div class="candl-layers-row${visible ? '' : ' is-hidden'}" role="treeitem" tabindex="0" aria-selected="${kind === 'drawing' && selected.has(id)}" data-kind="${kind}" data-id="${escapeHtml(id)}">`
      + `<span class="candl-layers-icon">${glyph}</span><span class="candl-layers-name" title="${escapeHtml(name)}">${escapeHtml(name)}</span><span class="candl-layers-actions">`
      + (locked === null ? '' : action('lock', locked ? w.layersUnlock : w.layersLock, locked ? ICONS.lock : ICONS.unlock, locked))
      + (kind === 'indicator' ? action('settings', indicatorWords().inputsOpen, icon('settings'), false) : '')
      + action('visibility', visible ? w.layersHide : w.layersShow, visible ? ICONS.eye : ICONS.eyeOff, !visible)
      + action('remove', w.layersRemove, ICONS.trash, false) + '</span></div>'
    const listed = chart.getDrawings().reverse()
    // The tools' icons come with the drawing tools, which are there once a drawing is.
    if (listed.length > 0 && !this.toolIcon) {
      this.iconLoad ??= import('../drawing-feature').then((feature) => {
        this.toolIcon = feature.drawingIcon
        if (!this.gone) this.refresh()
      }, () => undefined)
    }
    const titles = new Map(supportedDrawingTools().map((tool) => [tool.name, tool.title]))
    const drawings = listed.map((drawing) =>
      row('drawing', drawing.id, drawing.name || titles.get(drawing.type) || drawing.type, this.toolIcon?.(drawing.type) ?? '', drawing.visible, drawing.locked))
    const indicators = chart.getIndicators().reverse().map((indicator) =>
      row('indicator', indicator.id, indicatorLabel(indicator.name, indicator.params), ICONS.indicator, indicator.visible, null))
    const section = (title: string, rows: string[]): string => rows.length > 0
      ? `<div class="candl-layers-section" role="group" aria-label="${escapeHtml(title)}"><div class="candl-layers-title">${escapeHtml(title)}</div>${rows.join('')}</div>` : ''
    const focused = (document.activeElement as HTMLElement | null)?.closest?.<HTMLElement>('[data-id]')?.dataset.id
    body.innerHTML = drawings.length + indicators.length === 0 ? `<p class="candl-layers-empty">${escapeHtml(w.layersEmpty)}</p>`
      : section(w.layersDrawings, drawings) + section(w.layersIndicators, indicators)
    if (focused) body.querySelector<HTMLElement>(`[data-id="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true })
  }

  private onClick(event: MouseEvent): void {
    const target = event.target as Element
    const item = target.closest<HTMLElement>('.candl-rightrail [data-item]')
    if (item) {
      this.chrome.right = { ...this.chrome.right, open: this.settings?.open === 'layers' ? null : 'layers' }
      this.chrome.place()
      this.settings = this.chrome.right
      this.render()
      return
    }
    const row = target.closest<HTMLElement>('[data-kind]')
    if (!row) return
    const { chart } = this.chrome.host
    const id = row.dataset.id as string
    const drawing = row.dataset.kind === 'drawing'
    const action = target.closest<HTMLElement>('[data-action]')?.dataset.action
    if (action === 'remove') {
      if (drawing) chart.removeDrawing(id)
      else chart.removeIndicator(id)
    } else if (action === 'visibility') {
      const hidden = row.classList.contains('is-hidden')
      if (drawing) chart.setDrawingVisible(id, hidden)
      else chart.setIndicatorVisible(id, hidden)
    } else if (action === 'settings' && !drawing) {
      // Its settings dialog, as a double-click on the row opens it.
      chart.openIndicatorSettings(id)
      return
    } else if (action === 'lock' && drawing) {
      chart.setDrawingLocked(id, row.querySelector('[data-action="lock"]')?.classList.contains('is-on') !== true)
    } else if (drawing) {
      // The drawing, selected on the chart as a press on it would.
      const layer = this.chrome.host.drawings()
      layer?.select(id)
      this.chrome.host.surface.invalidate()
    }
    this.renderList()
  }

  /** Up and down move along the rows; Delete removes the one in focus. */
  private onKey(event: KeyboardEvent): void {
    event.stopPropagation()
    const rows = [...this.panel.querySelectorAll<HTMLElement>('[data-kind]')]
    const at = rows.indexOf(document.activeElement as HTMLElement)
    if (at < 0) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      rows[(at + (event.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length].focus()
    } else if (event.key === 'Enter' && rows[at].dataset.kind === 'indicator') {
      event.preventDefault()
      this.chrome.host.chart.openIndicatorSettings(rows[at].dataset.id as string)
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      ;(rows[at].querySelector('[data-action="remove"]') as HTMLElement | null)?.click()
    }
  }
}
