// The buttons after each indicator's row in the legend, candl.live's: eye (hide or show), gear (settings), { } (its
// code) and × (remove), or the buttons given. 20 px each, 1 px apart, in the muted ink on no ground until the pointer
// is on one; on a touch screen 28 px, 6 px apart, and always shown. One Tab stop per row; the arrow keys go along the
// row and to the rows above and below. A chart fetches this with its first legend row.
import { localeVersion, words } from '../core/locale'
import { ROW, rowButtons, rowButtonsWidth, type LegendRowBox } from '../surface/layers/legend-row'
import type { ControlsHost, ControlsShow, CustomButton, IndicatorButton, PaneButtonContext } from './controls'
import { ensureStyleElement, escapeHtml, iconMarkup } from './html'

type Entry = IndicatorButton | CustomButton<PaneButtonContext>

/** What the buttons need from the chart's controls. */
export interface RowButtonsOwner {
  host: ControlsHost
  group(): { show: ControlsShow; buttons: Entry[] }
  /** The row under the pointer; `leave` lets it go (its indicator was removed). */
  hovered(): string | null
  leave(): void
  /** The row a button of which has the keyboard focus (null: none). */
  focus(id: string | null): void
  /** Where the canvas sits in the container. */
  place(): { top: number; left: number }
  run(action: () => void): void
}

const icon = (path: string): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`

const ICONS = {
  eye: icon('<path d="M3.5 12S6.6 6.5 12 6.5 20.5 12 20.5 12 17.4 17.5 12 17.5 3.5 12 3.5 12Z"/><circle cx="12" cy="12" r="2.5"/>'),
  eyeOff: icon('<path d="M5.5 5.5L18.5 18.5"/><path d="M9.3 7A7.7 7.7 0 0 1 12 6.5C17.4 6.5 20.5 12 20.5 12S19.5 13.8 17.8 15.3"/><path d="M14.5 17.1A7.6 7.6 0 0 1 12 17.5C6.6 17.5 3.5 12 3.5 12S4.5 10.3 6.2 8.8"/><path d="M10.2 10.2a2.5 2.5 0 0 0 3.6 3.6"/>'),
  settings: icon('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.83 2.83-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 .6 1.7 1.7 0 0 0-.4 1.1V21H9.6v-.1A1.7 1.7 0 0 0 8.5 19.3a1.7 1.7 0 0 0-1.88.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 0 0 4.1 15a1.7 1.7 0 0 0-.6-1 1.7 1.7 0 0 0-1.1-.4H2.3V9.6h.1A1.7 1.7 0 0 0 4 8.5a1.7 1.7 0 0 0-.34-1.88l-.06-.06 2.83-2.83.06.06A1.7 1.7 0 0 0 8.4 4.1a1.7 1.7 0 0 0 1-.6 1.7 1.7 0 0 0 .4-1.1v-.1h4v.1A1.7 1.7 0 0 0 14.9 4a1.7 1.7 0 0 0 1.88-.34l.06-.06 2.83 2.83-.06.06a1.7 1.7 0 0 0 .3 1.91 1.7 1.7 0 0 0 .6 1 1.7 1.7 0 0 0 1.1.4h.1v4h-.1A1.7 1.7 0 0 0 20 14.9a1.7 1.7 0 0 0-.6.1Z"/>'),
  source: icon('<path d="M8.5 4.5H8a2 2 0 0 0-2 2v3.2c0 .9-.7 1.8-1.8 2.3 1.1.5 1.8 1.4 1.8 2.3v3.2a2 2 0 0 0 2 2h.5M15.5 4.5h.5a2 2 0 0 1 2 2v3.2c0 .9.7 1.8 1.8 2.3-1.1.5-1.8 1.4-1.8 2.3v3.2a2 2 0 0 1-2 2h-.5"/>'),
  remove: icon('<path d="M7.5 7.5L17.5 17.5M17.5 7.5L7.5 17.5"/>'),
}

const STYLE = `
.candl-row-buttons { --cc-row-ink: #0f0f0f; --cc-row-hover: #eef2f8; --cc-row-ink-hover: #0f0f0f; position: absolute; display: flex; gap: ${ROW.buttonGap}px; margin-left: ${ROW.gap}px; opacity: 0; pointer-events: none; transform: translateY(-50%); }
.candl-controls[data-theme="dark"] .candl-row-buttons { --cc-row-ink: #dbdbdb; --cc-row-hover: #333333; --cc-row-ink-hover: #ffffff; }
.candl-row-buttons.is-shown, .candl-row-buttons:focus-within { opacity: 1; pointer-events: auto; }
.candl-controls .candl-row-buttons button { width: ${ROW.button}px; height: ${ROW.button}px; padding: 2px; border: 0; background: transparent; color: var(--cc-row-ink); }
.candl-controls .candl-row-buttons button:hover { background: var(--cc-row-hover); color: var(--cc-row-ink-hover); }
.candl-controls .candl-row-buttons svg { width: 15px; height: 15px; }
@media (pointer: coarse) {
  .candl-row-buttons { gap: ${ROW.touchGap}px; margin-left: ${ROW.gap + ROW.touchLead}px; }
  .candl-controls .candl-row-buttons button { width: ${ROW.touchButton}px; height: ${ROW.touchButton}px; padding: 6px; }
}
@media (hover: none) { .candl-row-buttons { opacity: 1; pointer-events: auto; } }
`

/** A button's name in a row, the same when the row is drawn again: its built-in name, or its place among the given. */
const nameOf = (button: HTMLElement): string => button.dataset.rowButton ?? `custom${button.dataset.custom}`

export class RowButtons {
  private key = ''
  /** Each row's buttons by the row's id, and where they were last put: moved only when that changes. */
  private groups = new Map<string, { group: HTMLElement; top: string; left: string }>()
  private widths = new Map<string, number>()
  /** Whether each row's indicator is hidden: the eye shows it again. */
  private hidden = new Map<string, boolean>()
  private readonly cleanups: Array<() => void> = []

  constructor(private readonly root: HTMLElement, private readonly owner: RowButtonsOwner) {
    ensureStyleElement('candl-charts-row-buttons', STYLE)
    const listen = <K extends keyof HTMLElementEventMap>(type: K, handler: (event: HTMLElementEventMap[K]) => void): void => {
      root.addEventListener(type, handler)
      this.cleanups.push(() => root.removeEventListener(type, handler))
    }
    listen('click', (event) => this.onClick(event))
    listen('keydown', (event) => this.onKey(event))
    listen('focusin', (event) => owner.focus((event.target as Element).closest<HTMLElement>('[data-row]')?.dataset.row ?? null))
    listen('focusout', (event) => {
      if (!root.contains(event.relatedTarget as Node | null)) owner.focus(null)
    })
  }

  /** Draw them again on the next render (the buttons or the language changed). */
  reset(): void {
    this.key = ''
  }

  /** Puts each row's buttons just after its text; returns how wide each row's are. */
  render(rows: readonly LegendRowBox[]): ReadonlyMap<string, number> {
    const { show, buttons } = this.owner.group()
    const key = rows.map((row) => `${row.id}|${row.hidden}|${row.source}`).join('~') + `#${show}#${buttons.length}#${localeVersion()}`
    if (key !== this.key) {
      this.key = key
      this.build(rows, show, buttons)
    }
    // The rows move with the crosshair (a value's text grows and shrinks): no reading of the page's layout here,
    // and a row's buttons are only moved when their place changed.
    const { top, left } = this.owner.place()
    const hovered = this.owner.hovered()
    for (const row of rows) {
      const held = this.groups.get(row.id)
      if (!held) continue
      const rowTop = `${top + row.y}px`
      const rowLeft = `${left + Math.round(row.right)}px`
      if (held.top !== rowTop) held.group.style.top = held.top = rowTop
      if (held.left !== rowLeft) held.group.style.left = held.left = rowLeft
      held.group.classList.toggle('is-shown', show === 'always' || row.id === hovered)
    }
    return this.widths
  }

  destroy(): void {
    for (const cleanup of this.cleanups.splice(0)) cleanup()
    this.root.innerHTML = ''
  }

  private build(rows: readonly LegendRowBox[], show: ControlsShow, buttons: readonly Entry[]): void {
    const said = words()
    const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
    // A row drawn again (its eye pressed) keeps the keyboard on the same button.
    const focused = this.root.contains(document.activeElement) ? document.activeElement as HTMLElement : null
    const was = focused && { row: focused.closest<HTMLElement>('[data-row]')?.dataset.row, button: nameOf(focused) }
    const titles = { settings: said.indicatorSettings, source: said.indicatorSource, remove: said.removeIndicator }
    this.widths = new Map()
    this.hidden = new Map(rows.map((row) => [row.id, row.hidden]))
    this.root.innerHTML = rows.map((row) => {
      const shown = rowButtons(buttons, row)
      this.widths.set(row.id, rowButtonsWidth(shown.length, touch))
      const markup = shown.map((button, at) => {
        const stop = `tabindex="${at === 0 ? 0 : -1}"`
        if (typeof button !== 'string') {
          const title = escapeHtml(button.title)
          return `<button type="button" data-custom="${buttons.indexOf(button)}" ${stop} aria-label="${title}" title="${title}">${iconMarkup(button.icon, button)}</button>`
        }
        const title = escapeHtml(button === 'visibility' ? (row.hidden ? said.showIndicator : said.hideIndicator) : titles[button])
        const svg = button === 'visibility' ? (row.hidden ? ICONS.eyeOff : ICONS.eye) : ICONS[button]
        return `<button type="button" data-row-button="${button}" ${stop} aria-label="${title}" title="${title}">${svg}</button>`
      }).join('')
      return `<div class="candl-row-buttons" role="toolbar" aria-label="${escapeHtml(said.indicator)}" data-show="${show}" data-row="${escapeHtml(row.id)}">${markup}</div>`
    }).join('')
    this.groups = new Map([...this.root.querySelectorAll<HTMLElement>('[data-row]')].map((group) => [group.dataset.row ?? '', { group, top: '', left: '' }]))
    const again = was?.row ? [...this.groups.get(was.row)?.group.querySelectorAll<HTMLButtonElement>('button') ?? []].find((button) => nameOf(button) === was.button) : undefined
    if (again) this.focusButton(again)
  }

  /** The row's Tab stop moves to `button`, and the focus with it. */
  private focusButton(button: HTMLButtonElement): void {
    button.closest('[data-row]')?.querySelectorAll<HTMLButtonElement>('button').forEach((other) => {
      other.tabIndex = other === button ? 0 : -1
    })
    button.focus({ preventScroll: true })
  }

  private onClick(event: MouseEvent): void {
    const button = (event.target as Element).closest<HTMLElement>('button')
    const id = button?.closest<HTMLElement>('[data-row]')?.dataset.row
    if (!button || !id) return
    const { host } = this.owner
    const custom = button.dataset.custom
    if (custom !== undefined) {
      const entry = this.owner.group().buttons[Number(custom)]
      if (entry && typeof entry !== 'string') this.owner.run(() => entry.onClick({ chart: host.chart, indicatorId: id }))
      return
    }
    switch (button.dataset.rowButton as IndicatorButton | undefined) {
      case 'visibility': host.setIndicatorVisible(id, this.hidden.get(id) ?? true); break
      case 'settings': (host.chart as { openIndicatorSettings(id: string): void }).openIndicatorSettings(id); break
      case 'source': host.openSource(id); break
      case 'remove':
        host.removeIndicator(id)
        this.owner.leave()
        break
    }
  }

  /** Left and Right (Home, End) go along a row's buttons; Up and Down to the same button on the row above or below. */
  private onKey(event: KeyboardEvent): void {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const button = (event.target as Element).closest<HTMLButtonElement>('button')
    const group = button?.closest<HTMLElement>('[data-row]')
    if (!button || !group) return
    const own = [...group.querySelectorAll<HTMLButtonElement>('button')]
    const at = own.indexOf(button)
    let next: HTMLButtonElement | undefined
    if (event.key === 'ArrowRight') next = own[(at + 1) % own.length]
    else if (event.key === 'ArrowLeft') next = own[(at - 1 + own.length) % own.length]
    else if (event.key === 'Home') next = own[0]
    else if (event.key === 'End') next = own[own.length - 1]
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const groups = [...this.root.querySelectorAll<HTMLElement>('[data-row]')].sort((a, b) => parseFloat(a.style.top) - parseFloat(b.style.top))
      const theirs = [...groups[groups.indexOf(group) + (event.key === 'ArrowDown' ? 1 : -1)]?.querySelectorAll<HTMLButtonElement>('button') ?? []]
      next = theirs[Math.min(at, theirs.length - 1)]
    } else return
    event.preventDefault()
    event.stopPropagation()
    if (next) this.focusButton(next)
  }
}
