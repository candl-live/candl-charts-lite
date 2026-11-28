// The drawing settings window. The dialogs' chunk brings it in when a drawing's Settings is first opened.
import type { ResolutionBand, ResolutionVisibility } from '../../chart/resolution-visibility'
import type { ChartChrome } from '../chrome'
import { escapeHtml } from '../html'
import { paint } from '../ui-tokens'
import { clampBar, withPart } from './bar-model'
import { openPalette } from './drawing-colour'
import { BAND_BOUNDS, BANDS, coordinatesInUtc, coordinatesMarkup, parseTime, rowMarkup, visibilityMarkup, type ValueRow } from './drawing-settings-rows'
import { ensureDrawingStyle } from './drawing-style'
import { icon } from './icons'
import { drawingWords } from './words-drawings'

type Tab = 'inputs' | 'style' | 'text' | 'coordinates' | 'visibility'
type Point = { time?: number; price?: number }

const open = new WeakMap<ChartChrome, () => void>()

/**
 * A drawing's settings, candl.live's window: its name and ×, the tabs its tool has (Inputs, Style,
 * Text) with Coordinates and Visibility, and Cancel and Ok. It opens where the bar over the selection
 * was and can be dragged by its head; the chart stays usable beside it. Every change shows at once,
 * through setDrawingStyle; Cancel, × and Escape put the drawing back as it was, Ok keeps it all as
 * one step undo takes back.
 */
export function openDrawingSettings(chrome: ChartChrome, id: string): void {
  open.get(chrome)?.()
  const { host } = chrome
  const kit = chrome.kit
  const layer = host.drawings()
  const first = layer?.findDrawing(id)
  if (!kit || !layer || !first) return
  if (!layer.getSelectedIds().includes(id)) layer.selectIds([id])
  ensureDrawingStyle()
  const w = drawingWords()
  const chart = host.chart
  const session = layer.beginSettingsSession()
  const abort = new AbortController()
  const { signal } = abort
  const before = document.activeElement as HTMLElement | null
  // The bar over the selection is drawn again when the window closes: its button is found by its action.
  const barAction = before?.closest('.candl-selbar') ? before.dataset.action : undefined
  // Where the bar over the selection was: the window takes its place.
  const bar = host.container.querySelector<HTMLElement>('.candl-selbar:not([hidden])')?.getBoundingClientRect() ?? null
  const element = document.createElement('div')
  element.className = 'candl-dset'
  element.setAttribute('role', 'dialog')
  element.setAttribute('aria-modal', 'false')
  paint(element, host.theme(), host.colors())
  const settings = kit.settingsFor(first)
  const tabs: Tab[] = []
  if (settings.inputs?.length) tabs.push('inputs')
  if (settings.style.length > 0) tabs.push('style')
  if (settings.text?.length) tabs.push('text')
  if (kit.coordinatesFor(settings, first)) tabs.push('coordinates')
  tabs.push('visibility')
  let tab: Tab = tabs.includes('style') ? 'style' : tabs[0]
  const tabName: Record<Tab, string> = { inputs: w.settingsDrawingInputs, style: w.settingsDrawingStyle, text: w.settingsDrawingText, coordinates: w.settingsDrawingCoordinates, visibility: w.settingsDrawingVisibility }
  const name = first.name || kit.accessibleName(first)
  element.setAttribute('aria-label', w.settingsDrawingTitle.replace('{name}', kit.accessibleName(first)))
  element.innerHTML = `<div class="candl-dset-head"><strong>${escapeHtml(name)}</strong><button type="button" class="candl-icon-button" data-close aria-label="${escapeHtml(w.settingsDrawingClose)}">${icon('close')}</button></div>`
    + `<div class="candl-dset-tabs" role="tablist">${tabs.map((entry) => `<button type="button" role="tab" id="candl-dset-tab-${entry}" data-tab="${entry}" aria-selected="${entry === tab}" tabindex="${entry === tab ? 0 : -1}">${escapeHtml(tabName[entry])}</button>`).join('')}</div>`
    + `<div class="candl-dset-body" role="tabpanel"></div>`
    + `<div class="candl-dset-foot"><button type="button" class="candl-button" data-cancel>${escapeHtml(w.settingsDrawingCancel)}</button><button type="button" class="candl-button is-primary" data-ok>${escapeHtml(w.settingsDrawingOk)}</button></div>`
  const body = element.querySelector<HTMLElement>('.candl-dset-body')!
  host.container.appendChild(element)
  let palette: { close(): void } | null = null

  const style = (): Record<string, unknown> => chart.getDrawingStyle(id) ?? {}
  const rows = (): ValueRow[] => {
    const drawing = layer.findDrawing(id)
    return drawing ? kit.valueRows(kit.settingsFor(drawing)) : []
  }
  const set = (values: Record<string, unknown>): void => {
    chart.setDrawingStyle(id, values)
  }

  function render(): void {
    const drawing = layer!.findDrawing(id)
    if (!drawing) return
    const now = style()
    const focusedKey = focusKey(document.activeElement)
    const scroll = body.scrollTop
    body.setAttribute('aria-labelledby', `candl-dset-tab-${tab}`)
    const precision = layer!.getPricePrecision()
    const own = kit!.settingsFor(drawing)
    // Its Style select can make it another kind (a Schiff pitchfork): the window says which.
    element.setAttribute('aria-label', w.settingsDrawingTitle.replace('{name}', kit!.accessibleName(drawing)))
    if (tab === 'coordinates') {
      body.innerHTML = coordinatesMarkup((now.points as Point[]) ?? [], precision, coordinatesInUtc(layer!.getCurrentIntervalMs()), layer!.getTimeClock(), w)
    } else if (tab === 'visibility') {
      body.innerHTML = visibilityMarkup(now.visibility as ResolutionVisibility, layer!.getCurrentIntervalMs(), w)
    } else {
      const list = tab === 'inputs' ? own.inputs ?? [] : tab === 'style' ? own.style : own.text ?? []
      body.innerHTML = list.map((row) => row.type === 'group'
        ? `<div class="candl-dset-group">${escapeHtml(row.label)}</div>`
        : rowMarkup(kit!, row, now[row.id], precision, w)).join('')
    }
    body.scrollTop = scroll
    if (focusedKey) body.querySelector<HTMLElement>(focusedKey)?.focus({ preventScroll: true })
  }

  function place(x: number, y: number): void {
    const box = host.host.getBoundingClientRect()
    const outer = host.container.getBoundingClientRect()
    const spot = clampBar(x, y, { width: element.offsetWidth, height: element.offsetHeight }, box)
    element.style.left = `${box.left - outer.left + spot.x}px`
    element.style.top = `${box.top - outer.top + spot.y}px`
  }

  const finish = (keep: boolean): void => {
    if (signal.aborted) return
    palette?.close()
    abort.abort()
    element.remove()
    open.delete(chrome)
    chrome.closers.delete(cancel)
    if (session) {
      if (keep) layer.commitSettingsSession(session)
      else layer.cancelSettingsSession(session)
    }
    chrome.selected()
    const back = before && document.contains(before) ? before
      : barAction ? host.container.querySelector<HTMLElement>(`.candl-selbar [data-action="${CSS.escape(barAction)}"]`) : null
    back?.focus({ preventScroll: true })
  }
  const cancel = (): void => finish(false)
  open.set(chrome, cancel)
  chrome.closers.add(cancel)

  // A press, the wheel or a key in the window is the window's, not the chart's.
  for (const type of ['pointerdown', 'wheel', 'contextmenu', 'dblclick'] as const) element.addEventListener(type, (event) => event.stopPropagation(), { signal })
  element.addEventListener('keydown', (event) => {
    event.stopPropagation()
    const target = event.target as HTMLElement
    if (event.key === 'Escape') {
      event.preventDefault()
      cancel()
    } else if (event.key === 'Enter' && (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) && !event.isComposing) {
      event.preventDefault()
      finish(true)
    } else if (target.getAttribute('role') === 'tab' && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
      event.preventDefault()
      const at = tabs.indexOf(tab) + (event.key === 'ArrowRight' ? 1 : -1)
      selectTab(tabs[(at + tabs.length) % tabs.length], true)
    }
  }, { signal })
  element.querySelector('[data-close]')!.addEventListener('click', cancel, { signal })
  element.querySelector('[data-cancel]')!.addEventListener('click', cancel, { signal })
  element.querySelector('[data-ok]')!.addEventListener('click', () => finish(true), { signal })
  function selectTab(next: Tab, focus = false): void {
    tab = next
    palette?.close()
    element.querySelectorAll<HTMLElement>('[role="tab"]').forEach((button) => {
      const on = button.dataset.tab === next
      button.setAttribute('aria-selected', String(on))
      button.tabIndex = on ? 0 : -1
      if (on && focus) button.focus()
    })
    body.scrollTop = 0
    render()
  }
  element.querySelector('.candl-dset-tabs')!.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLElement>('[data-tab]')
    if (button) selectTab(button.dataset.tab as Tab)
  }, { signal })

  // Dragged by its head.
  let drag: { dx: number; dy: number } | null = null
  element.querySelector('.candl-dset-head')!.addEventListener('pointerdown', (event) => {
    if ((event.target as Element).closest('button')) return
    const rect = element.getBoundingClientRect()
    drag = { dx: (event as PointerEvent).clientX - rect.left, dy: (event as PointerEvent).clientY - rect.top }
    event.preventDefault()
  }, { signal })
  window.addEventListener('pointermove', (event) => {
    if (!drag) return
    const box = host.host.getBoundingClientRect()
    place(event.clientX - drag.dx - box.left, event.clientY - drag.dy - box.top)
  }, { signal })
  window.addEventListener('pointerup', () => (drag = null), { signal })

  // A tool's rows: a swatch opens the palette; bold and italic switch; the rest write as they change.
  body.addEventListener('click', (event) => {
    const control = (event.target as Element).closest<HTMLButtonElement>('button[data-row]')
    if (!control) return
    const row = rows().find((entry) => entry.id === control.dataset.row)
    const part = control.dataset.part ?? 'value'
    if (!row) return
    if (control.dataset.color !== undefined) {
      openRowColour(row, part, control)
      return
    }
    const next = withPart(row.type, undefined, style()[row.id], part, control.getAttribute('aria-pressed') !== 'true')
    if (next !== undefined) set({ [row.id]: next })
    render()
  }, { signal })
  const onEdit = (event: Event, typing: boolean): void => {
    const control = event.target as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    const isTyping = control instanceof HTMLTextAreaElement || (control instanceof HTMLInputElement && control.type === 'number')
    const point = control.dataset.coordPrice !== undefined || control.dataset.coordTime !== undefined
    // A point's price is typed, but leaving it is heard too: a refused value goes back.
    if (isTyping !== typing && !(point && !typing)) return
    if (control.dataset.row) {
      const row = rows().find((entry) => entry.id === control.dataset.row)
      if (!row) return
      const raw = control instanceof HTMLInputElement && control.type === 'checkbox' ? control.checked : control.value
      const options = row.type === 'select' ? row.options : undefined
      const next = withPart(row.type, options, style()[row.id], control.dataset.part ?? 'value', raw)
      if (next === undefined) return
      set({ [row.id]: next })
      if (!typing) render()
    } else if (point) editPoint(control as HTMLInputElement, typing)
    else editVisibility(control as HTMLInputElement)
  }
  body.addEventListener('input', (event) => onEdit(event, true), { signal })
  body.addEventListener('change', (event) => onEdit(event, false), { signal })

  function openRowColour(row: ValueRow, part: string, anchor: HTMLButtonElement): void {
    palette?.close()
    const value = style()[row.id] as { color?: string; opacity?: number } | Array<{ color: string }>
    const level = /^level-(\d+)-color$/.exec(part)
    const colour = level && Array.isArray(value) ? value[Number(level[1])]?.color : (value as { color?: string }).color
    if (colour === undefined) return
    const opacity = level ? undefined : (value as { opacity?: number }).opacity
    palette = openPalette({
      anchor, container: host.container, colours: kit!.PALETTE, title: anchor.getAttribute('aria-label') ?? '', colour, opacity,
      paint: (target) => paint(target, host.theme(), host.colors()),
      onColour: (next) => {
        const changed = withPart(row.type, undefined, style()[row.id], part, next)
        if (changed !== undefined) set({ [row.id]: changed })
        anchor.style.setProperty('--pill', next)
      },
      onOpacity: opacity === undefined ? undefined : (next) => {
        const changed = withPart(row.type, undefined, style()[row.id], 'opacity', next)
        if (changed !== undefined) set({ [row.id]: changed })
      },
      onClose: () => (palette = null),
    })
  }

  function editPoint(input: HTMLInputElement, typing: boolean): void {
    const points = ((style().points as Point[]) ?? []).map((point) => ({ ...point }))
    const error = body.querySelector<HTMLElement>('[data-coord-error]')
    const isPrice = input.dataset.coordPrice !== undefined
    const index = Number(isPrice ? input.dataset.coordPrice : input.dataset.coordTime)
    const point = points[index]
    if (!point) return
    let ok = true
    if (isPrice) {
      const price = Number(input.value)
      ok = input.value.trim() !== '' && Number.isFinite(price) && (layer!.findDrawing(id)?.pane !== undefined || price > 0)
      if (ok) point.price = price
    } else {
      const time = parseTime(input.value, coordinatesInUtc(layer!.getCurrentIntervalMs()), layer!.getTimeClock())
      ok = time !== null
      if (time !== null) point.time = time
    }
    input.setAttribute('aria-invalid', String(!ok))
    if (error) {
      error.hidden = ok
      error.textContent = ok ? '' : isPrice ? w.settingsDrawingBadPrice : w.settingsDrawingBadTime
    }
    // Left with a value that's refused: the point's own value goes back in the field.
    if (!ok && !typing) return render()
    if (ok) set({ points })
  }

  function editVisibility(input: HTMLInputElement): void {
    const visibility = structuredClone(style().visibility as ResolutionVisibility)
    if (input.dataset.toggleTicks !== undefined) visibility.ticks = input.checked
    else if (input.dataset.toggleRanges !== undefined) visibility.ranges = input.checked
    else {
      const band = (input.dataset.bandOn ?? input.dataset.bandMin ?? input.dataset.bandMax) as ResolutionBand | undefined
      if (!band || !BANDS.includes(band)) return
      const range = visibility[band]
      if (input.dataset.bandOn !== undefined) range.on = input.checked
      else {
        const value = Math.round(Number(input.value))
        if (!Number.isFinite(value)) return
        const bounds = BAND_BOUNDS[band]
        if (input.dataset.bandMin !== undefined) range.min = Math.max(bounds.min, Math.min(range.max, value))
        else range.max = Math.min(bounds.max, Math.max(range.min, value))
      }
    }
    set({ visibility })
    if (input.type === 'checkbox') render()
  }

  // The range handles: dragged, or stepped with the arrows.
  const bandOf = (handle: HTMLElement): ResolutionBand => handle.closest<HTMLElement>('[data-band-row]')!.dataset.bandRow as ResolutionBand
  const moveHandle = (handle: HTMLElement, value: number): void => {
    const band = bandOf(handle)
    const visibility = structuredClone(style().visibility as ResolutionVisibility)
    const range = visibility[band]
    const bounds = BAND_BOUNDS[band]
    const rounded = Math.round(value)
    if (handle.dataset.bandHandle === 'min') range.min = Math.max(bounds.min, Math.min(range.max, rounded))
    else range.max = Math.min(bounds.max, Math.max(range.min, rounded))
    set({ visibility })
    render()
    body.querySelector<HTMLElement>(`[data-band-row="${band}"] [data-band-handle="${handle.dataset.bandHandle}"]`)?.focus({ preventScroll: true })
  }
  body.addEventListener('keydown', (event) => {
    const handle = (event.target as Element).closest<HTMLElement>('[data-band-handle]')
    if (!handle || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return
    event.preventDefault()
    const range = (style().visibility as ResolutionVisibility)[bandOf(handle)]
    moveHandle(handle, (handle.dataset.bandHandle === 'min' ? range.min : range.max) + (event.key === 'ArrowRight' ? 1 : -1))
  }, { signal })
  body.addEventListener('pointerdown', (event) => {
    const handle = (event.target as Element).closest<HTMLButtonElement>('[data-band-handle]')
    if (!handle || handle.disabled) return
    event.preventDefault()
    const band = bandOf(handle)
    const which = handle.dataset.bandHandle
    const bounds = BAND_BOUNDS[band]
    const follow = (move: PointerEvent): void => {
      const slider = body.querySelector<HTMLElement>(`[data-band-slider="${band}"]`)
      const target = body.querySelector<HTMLElement>(`[data-band-row="${band}"] [data-band-handle="${which}"]`)
      if (!slider || !target) return
      const rect = slider.getBoundingClientRect()
      const fraction = rect.width === 0 ? 0 : (move.clientX - rect.left) / rect.width
      moveHandle(target, bounds.min + fraction * (bounds.max - bounds.min))
    }
    const stop = (): void => {
      window.removeEventListener('pointermove', follow)
      window.removeEventListener('pointerup', stop)
    }
    window.addEventListener('pointermove', follow, { signal })
    window.addEventListener('pointerup', stop, { signal })
  }, { signal })

  // The drawing let go, or gone: the window closes, keeping what was changed.
  const offSelection = layer.onSelection(() => {
    if (!layer.getSelectedIds().includes(id) || !layer.findDrawing(id)) finish(true)
  })
  signal.addEventListener('abort', () => offSelection())

  render()
  chrome.selected()
  const box = host.host.getBoundingClientRect()
  place(bar ? bar.left - box.left : (box.width - element.offsetWidth) / 2, bar ? bar.top - box.top : 16)
  requestAnimationFrame(() => {
    if (!signal.aborted) element.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true })
  })
}

/** A control's selector, to put focus back on it after the tab is drawn again. */
function focusKey(element: Element | null): string | null {
  if (!(element instanceof HTMLElement)) return null
  for (const attribute of ['data-band-handle', 'data-band-on', 'data-band-min', 'data-band-max', 'data-coord-price', 'data-coord-time']) {
    const value = element.getAttribute(attribute)
    if (value !== null) return attribute === 'data-band-handle' ? null : `[${attribute}="${CSS.escape(value)}"]`
  }
  if (element.dataset.row) return `[data-row="${CSS.escape(element.dataset.row)}"][data-part="${CSS.escape(element.dataset.part ?? 'value')}"]`
  if (element.hasAttribute('data-toggle-ticks')) return '[data-toggle-ticks]'
  if (element.hasAttribute('data-toggle-ranges')) return '[data-toggle-ranges]'
  return null
}
