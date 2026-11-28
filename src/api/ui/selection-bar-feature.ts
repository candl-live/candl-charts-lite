// The bar over a selected drawing or indicator. A chart loads this the first time something is selected.
import type { ChartChrome } from '../chrome'
import type { DrawingKit } from '../drawing-kit'
import { escapeHtml } from '../html'
import { paint } from '../ui-tokens'
import { clampBar, drawingBarButtons, firstPlace, nextFontSize, nextStyle, nextWidth, type BarButton, type BarState } from './bar-model'
import { openPalette } from './drawing-colour'
import { ensureDrawingStyle } from './drawing-style'
import { icon } from './icons'
import { openContextMenu } from './menu'
import { drawingMenuEntries, indicatorMenuEntries, menuOptions, withoutExcluded } from './menu-entries'
import { ui } from './words'
import { drawingWords } from './words-drawings'

type Drawing = import('../../drawings/types').Drawing
type Part = 'line' | 'fill' | 'text'
type Row = Parameters<DrawingKit['readRow']>[1]

/** Where the bar was left, as an offset in the chart's box: kept for the page, as candl.live keeps it. */
const PLACE_KEY = 'candl-charts.selection-bar.v1'
const ICONS: Record<string, string> = { settings: 'settings', delete: 'trash', more: 'more', remove: 'trash' }

function savedPlace(): { x: number; y: number } | null {
  try {
    const place = JSON.parse(localStorage.getItem(PLACE_KEY) ?? 'null') as { x?: unknown; y?: unknown } | null
    return place && typeof place.x === 'number' && typeof place.y === 'number' ? { x: place.x, y: place.y } : null
  } catch {
    return null
  }
}

/**
 * The bar over a selection, candl.live's floating editor: for a drawing its grip, colours, width,
 * style, the tool's switches, then settings, lock, delete and more; for an indicator its grip,
 * settings, show or hide, remove and more. It goes where it was dragged to (inside the chart, clear
 * of the drawing sidebar) and stays there for the next selection. Changes go through the chart's
 * own methods (setDrawingStyle, setDrawingLocked, removeDrawing, setIndicatorVisible…).
 */
export class SelectionBar {
  private readonly element: HTMLDivElement
  private readonly abort = new AbortController()
  private place = savedPlace()
  private key = ''
  private palette: { close(): void } | null = null
  private paletteFor: Part | null = null
  private drag: { dx: number; dy: number } | null = null
  private watching: unknown = null
  private readonly offIndicators: () => void

  constructor(private readonly chrome: ChartChrome) {
    ensureDrawingStyle()
    const element = this.element = document.createElement('div')
    element.className = 'candl-selbar'
    element.setAttribute('role', 'toolbar')
    element.hidden = true
    chrome.host.container.appendChild(element)
    const { signal } = this.abort
    // Its presses, wheel and keys are its own, not the chart's.
    for (const type of ['pointerdown', 'wheel', 'contextmenu', 'dblclick'] as const) element.addEventListener(type, (event) => event.stopPropagation(), { signal })
    element.addEventListener('click', (event) => {
      const button = (event.target as Element).closest<HTMLButtonElement>('button[data-action]')
      if (button) this.press(button)
    }, { signal })
    element.addEventListener('keydown', (event) => this.onKey(event), { signal })
    element.addEventListener('pointerdown', (event) => {
      if (!(event.target as Element).closest('[data-action="move"]')) return
      const rect = element.getBoundingClientRect()
      this.drag = { dx: event.clientX - rect.left, dy: event.clientY - rect.top }
      event.preventDefault()
    }, { signal })
    window.addEventListener('pointermove', (event) => {
      if (!this.drag) return
      const box = this.chrome.host.host.getBoundingClientRect()
      this.moveTo(event.clientX - this.drag.dx - box.left, event.clientY - this.drag.dy - box.top)
    }, { signal })
    window.addEventListener('pointerup', () => {
      if (!this.drag) return
      this.drag = null
      try {
        localStorage.setItem(PLACE_KEY, JSON.stringify(this.place))
      } catch {
        // Kept for this page only.
      }
    }, { signal })
    this.offIndicators = chrome.host.chart.on('indicatorChange', () => this.update())
    chrome.closers.add(this.destroyed)
  }

  /** The selection changed, or what is selected did. */
  update(): void {
    const { host } = this.chrome
    if (host.disposed() || this.abort.signal.aborted) return
    const layer = host.drawings()
    // A change to a drawing (its lock, a style) shows on the bar: the drawings' own changes, once there are drawings.
    if (layer && this.watching !== layer) {
      this.watching = layer
      const off = layer.onChange(() => this.update())
      this.abort.signal.addEventListener('abort', () => off())
    }
    const drawing = layer?.getSelected() ?? null
    const kit = this.chrome.kit
    const indicator = host.indicators.getSelected()
    const dialogOpen = host.container.querySelector('.candl-dset') !== null
    let buttons: BarButton[] | null = null
    if (drawing && kit && layer?.isSelectedVisibleNow()) buttons = drawingBarButtons(this.drawingState(kit, drawing), drawingWords())
    else if (!drawing && indicator && host.chart.getIndicators().some((entry) => entry.id === indicator)) buttons = this.indicatorButtons(indicator)
    if (!buttons || dialogOpen) {
      this.closePalette()
      this.element.hidden = true
      this.key = ''
      return
    }
    paint(this.element, host.theme(), host.colors())
    const w = drawingWords()
    this.element.setAttribute('aria-label', drawing ? (kit?.accessibleName(drawing) ?? w.floatBar) : w.floatBar)
    const key = JSON.stringify(buttons)
    const wasHidden = this.element.hidden
    this.element.hidden = false
    if (key !== this.key) {
      const focused = this.element.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.action : undefined
      this.key = key
      this.element.innerHTML = buttons.map((button, index) => this.buttonMarkup(button, index === 0)).join('')
      if (focused) this.element.querySelector<HTMLElement>(`[data-action="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true })
    }
    if (wasHidden || !this.place) this.moveTo(this.place?.x ?? null, this.place?.y ?? null)
  }

  destroy(): void {
    this.closePalette()
    this.abort.abort()
    this.offIndicators()
    this.element.remove()
    this.chrome.closers.delete(this.destroyed)
  }

  private readonly destroyed = (): void => this.destroy()

  private buttonMarkup(button: BarButton, first: boolean): string {
    const label = escapeHtml(button.label)
    const pressed = button.pressed === undefined ? '' : ` aria-pressed="${button.pressed}"`
    const common = `type="button" data-action="${escapeHtml(button.action)}" aria-label="${label}" title="${label}" tabindex="${first ? 0 : -1}"${pressed}`
    if (button.kind === 'grip') return `<button ${common} class="is-grip">${icon('grip')}</button>`
    if (button.kind === 'colour') {
      const letter = button.action === 'text' ? 'T' : ''
      return `<button ${common} class="is-colour"><span style="--pill:${escapeHtml(button.colour ?? '')}" aria-hidden="true">${letter}</span></button>`
    }
    if (button.kind === 'icon') {
      const name = button.action === 'lock' ? (button.pressed ? 'lock' : 'unlock') : button.action === 'visibility' ? (button.pressed ? 'eye-off' : 'eye') : ICONS[button.action] ?? button.action
      return `<button ${common} class="is-icon">${icon(name)}</button>`
    }
    return `<button ${common}>${label}</button>`
  }

  private drawingState(kit: DrawingKit, drawing: Drawing): BarState {
    const spec = kit.toolbarSpec(kit.settingsFor(drawing))
    const read = (row: Row): Record<string, unknown> => kit.readRow(drawing, row) as unknown as Record<string, unknown>
    const line = spec.line ? read(spec.line.row) : null
    const text = spec.text ? read(spec.text.row) : null
    return {
      line: spec.line && line ? { color: String(line.color), width: Number(line.width ?? 1), style: String(line.style ?? 'solid'), parts: spec.line.parts } : undefined,
      fill: spec.fill ? { color: String(read(spec.fill).color) } : undefined,
      text: spec.text && text ? { color: String(text.color), size: Number(text.size), parts: spec.text.parts } : undefined,
      toggles: spec.toggles.map((row) => {
        const value = kit.readRow(drawing, row) as unknown
        return { id: row.id, label: row.label, on: typeof value === 'boolean' ? value : (value as { on?: boolean }).on === true }
      }),
      locked: drawing.locked === true,
    }
  }

  private indicatorButtons(id: string): BarButton[] {
    const w = drawingWords()
    const visible = this.chrome.host.chart.getIndicators().find((entry) => entry.id === id)?.visible !== false
    return [
      { action: 'move', label: w.floatMove, kind: 'grip' },
      { action: 'settings', label: w.floatSettings, kind: 'icon' },
      { action: 'visibility', label: visible ? w.floatHide : w.floatShow, kind: 'icon', pressed: !visible },
      { action: 'remove', label: w.floatRemove, kind: 'icon' },
      { action: 'more', label: w.floatMore, kind: 'icon' },
    ]
  }

  /** The bar at (x, y) in the chart's box, or where it first shows; always inside the box, clear of the sidebar. */
  private moveTo(x: number | null, y: number | null): void {
    const { host, container } = this.chrome.host
    const box = host.getBoundingClientRect()
    const outer = container.getBoundingClientRect()
    const size = { width: this.element.offsetWidth, height: this.element.offsetHeight }
    const start = x === null || y === null ? firstPlace(size, box) : { x, y }
    this.place = clampBar(start.x, start.y, size, box)
    this.element.style.left = `${box.left - outer.left + this.place.x}px`
    this.element.style.top = `${box.top - outer.top + this.place.y}px`
  }

  private onKey(event: KeyboardEvent): void {
    const buttons = [...this.element.querySelectorAll<HTMLButtonElement>('button')]
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const next = event.key === 'ArrowRight' ? at + 1 : event.key === 'ArrowLeft' ? at - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : null
    if (next === null || at < 0) {
      // The chart's keys (Delete, the arrows) aren't for the bar's buttons.
      if (event.key !== 'Escape' && event.key !== 'Tab') event.stopPropagation()
      return
    }
    event.preventDefault()
    event.stopPropagation()
    const target = buttons[(next + buttons.length) % buttons.length]
    buttons.forEach((button) => (button.tabIndex = button === target ? 0 : -1))
    target.focus()
  }

  private press(button: HTMLButtonElement): void {
    const { chart, container, drawings } = this.chrome.host
    const action = button.dataset.action ?? ''
    const drawing = drawings()?.getSelected() ?? null
    const indicator = this.chrome.host.indicators.getSelected()
    if (action === 'move') return
    if (action === 'more') {
      // The same menu a right-click on it opens, less what the contextMenu option leaves out.
      const said = ui()
      const entries = withoutExcluded(drawing ? drawingMenuEntries(this.chrome, drawing.id) : indicator ? indicatorMenuEntries(this.chrome, indicator) : [], menuOptions(this.chrome).exclude)
      if (entries.length === 0) return
      const menu = openContextMenu(container, entries, button, {
        label: drawing ? said.menuDrawing : said.menuIndicator,
        paint: (element) => paint(element, this.chrome.host.theme(), this.chrome.host.colors()),
        onClose: () => this.chrome.closers.delete(menu.close),
      })
      this.chrome.closers.add(menu.close)
      return
    }
    if (!drawing) {
      if (!indicator) return
      if (action === 'settings') chart.openIndicatorSettings(indicator)
      else if (action === 'visibility') chart.setIndicatorVisible(indicator, button.getAttribute('aria-pressed') === 'true')
      else if (action === 'remove') chart.removeIndicator(indicator)
      return
    }
    const kit = this.chrome.kit
    if (!kit) return
    const ids = drawings()?.getSelectedIds() ?? [drawing.id]
    if (action === 'settings') {
      this.closePalette()
      this.chrome.dialog((dialogs) => dialogs.openDrawingSettings(this.chrome, drawing.id))
    } else if (action === 'lock') {
      // One answer for all of them: the first call changes the drawing this reads.
      const locked = drawing.locked !== true
      for (const id of ids) chart.setDrawingLocked(id, locked)
    }
    else if (action === 'delete') for (const id of ids) chart.removeDrawing(id)
    else if (action === 'line' || action === 'fill' || action === 'text') this.openColour(action, button, kit, drawing)
    else if (action === 'width') this.edit('line', (value) => { value.width = nextWidth(Number(value.width)) })
    else if (action === 'style') this.edit('line', (value) => { value.style = nextStyle(String(value.style)) })
    else if (action === 'font-size') this.edit('text', (value) => { value.size = nextFontSize(Number(value.size), kit.FONT_SIZE_OPTIONS) })
    else if (action.startsWith('toggle-')) this.toggle(action.slice(7), kit, drawing)
  }

  /** One part (line, fill, text) of every selected drawing that has it, through setDrawingStyle. */
  private edit(part: Part, change: (value: Record<string, unknown>) => void): void {
    const kit = this.chrome.kit
    const layer = this.chrome.host.drawings()
    if (!kit || !layer) return
    for (const id of layer.getSelectedIds()) {
      const drawing = layer.findDrawing(id)
      if (!drawing) continue
      const spec = kit.toolbarSpec(kit.settingsFor(drawing))
      const row = part === 'line' ? spec.line?.row : part === 'fill' ? spec.fill : spec.text?.row
      if (!row) continue
      const value = { ...(kit.readRow(drawing, row) as unknown as Record<string, unknown>) }
      change(value)
      this.chrome.host.chart.setDrawingStyle(id, { [row.id]: value })
    }
  }

  private toggle(rowId: string, kit: DrawingKit, primary: Drawing): void {
    const row = kit.toolbarSpec(kit.settingsFor(primary)).toggles.find((entry) => entry.id === rowId)
    if (!row) return
    const now = kit.readRow(primary, row) as unknown
    const on = typeof now === 'boolean' ? !now : (now as { on?: boolean }).on !== true
    const layer = this.chrome.host.drawings()
    for (const id of layer?.getSelectedIds() ?? []) {
      const drawing = layer?.findDrawing(id)
      const own = drawing && kit.toolbarSpec(kit.settingsFor(drawing)).toggles.find((entry) => entry.id === rowId && entry.type === row.type)
      if (!drawing || !own) continue
      const value = kit.readRow(drawing, own) as unknown
      this.chrome.host.chart.setDrawingStyle(id, { [rowId]: typeof value === 'boolean' ? on : { ...(value as object), on } })
    }
  }

  private openColour(part: Part, anchor: HTMLButtonElement, kit: DrawingKit, drawing: Drawing): void {
    const again = this.paletteFor === part
    this.closePalette()
    if (again) return
    const spec = kit.toolbarSpec(kit.settingsFor(drawing))
    const row = part === 'line' ? spec.line?.row : part === 'fill' ? spec.fill : spec.text?.row
    if (!row) return
    const value = kit.readRow(drawing, row) as unknown as { color: string; opacity?: number }
    const { host } = this.chrome
    this.paletteFor = part
    this.palette = openPalette({
      anchor, container: host.container, colours: kit.PALETTE, title: anchor.getAttribute('aria-label') ?? '', colour: value.color, opacity: value.opacity,
      paint: (element) => paint(element, host.theme(), host.colors()),
      onColour: (colour) => this.edit(part, (next) => { next.color = colour }),
      onOpacity: value.opacity === undefined ? undefined : (opacity) => this.edit(part, (next) => { if (next.opacity !== undefined) next.opacity = opacity }),
      onClose: () => {
        this.palette = null
        this.paletteFor = null
      },
    })
  }

  private closePalette(): void {
    this.palette?.close()
    this.palette = null
    this.paletteFor = null
  }
}
