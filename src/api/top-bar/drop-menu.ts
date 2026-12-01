import type { ChartColors } from '../../chart/themes'
import { ensureStyle, paint } from './style'

/** Below this width (the chart's) a menu is a sheet across the bottom, as the indicator menu is. */
const SHEET_BELOW = 600
const ITEMS = '[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]'

/** What a drop-down shows, and what a press in it does. */
export interface DropMenuView {
  /** Its contents: a role="menu" element with menu items (buttons), and anything after it (a row of inputs). */
  render(): string
  /** A menu item or another button in it was pressed: true closes the menu (a view that changed calls render). */
  press(button: HTMLButtonElement): boolean
  /** Enter in one of its inputs. */
  enter?(input: HTMLInputElement | HTMLSelectElement): void
  /** It opened or closed. */
  openChange?(open: boolean): void
}

/**
 * A drop-down from a button in the top bar (the time frame menu, the chart
 * type menu): a menu inside the chart's container, under its button. Up and
 * down move through its items, Enter or Space picks one, Escape closes it and
 * puts focus back on its button; a press outside closes it.
 */
export class DropMenu {
  readonly element: HTMLDivElement
  private readonly cleanups: Array<() => void> = []

  constructor(private readonly container: HTMLElement, className: string, private readonly anchor: () => HTMLElement | null,
    private readonly top: () => number, private readonly view: DropMenuView, theme: 'light' | 'dark', colors: ChartColors) {
    ensureStyle()
    const element = document.createElement('div')
    element.className = `candl-pop ${className}`
    element.hidden = true
    container.appendChild(element)
    this.element = element
    paint(element, theme, colors)
    const listen = <K extends keyof HTMLElementEventMap>(target: HTMLElement | Document, type: K, handler: (event: HTMLElementEventMap[K]) => void): void => {
      target.addEventListener(type, handler as EventListener)
      this.cleanups.push(() => target.removeEventListener(type, handler as EventListener))
    }
    // Its presses, wheel and keys are its own, not the chart's.
    listen(element, 'pointerdown', (event) => event.stopPropagation())
    listen(element, 'wheel', (event) => event.stopPropagation())
    listen(element, 'keydown', (event) => this.onKey(event))
    listen(element, 'click', (event) => {
      const button = (event.target as Element).closest<HTMLButtonElement>('button')
      if (button && this.view.press(button)) this.close()
    })
    listen(document, 'pointerdown', (event) => {
      const target = event.target as Node
      if (this.isOpen() && !element.contains(target) && !this.anchor()?.contains(target)) this.close(false)
    })
    // Focus leaving it (Tab past its last input) closes it.
    listen(element, 'focusout', (event) => {
      const next = event.relatedTarget as Node | null
      if (next && this.isOpen() && !element.contains(next) && !this.anchor()?.contains(next)) this.close(false)
    })
  }

  isOpen(): boolean {
    return !this.element.hidden
  }

  /** Open under its button, focus on the item that is on (or the first). */
  open(): void {
    if (!this.isOpen()) {
      this.element.hidden = false
      this.view.openChange?.(true)
    }
    this.render()
    this.place()
    const items = this.items()
    ;(items.find((item) => item.getAttribute('aria-checked') === 'true') ?? items[0])?.focus({ preventScroll: true })
  }

  /** Close; with `restore` (and focus in it), focus goes back to its button. */
  close(restore = true): void {
    if (!this.isOpen()) return
    const hadFocus = this.element.contains(document.activeElement)
    this.element.hidden = true
    this.view.openChange?.(false)
    if (restore && hadFocus) (this.anchor() ?? this.container).focus({ preventScroll: true })
  }

  toggle(): void {
    if (this.isOpen()) this.close()
    else this.open()
  }

  /** Its contents again; focus stays on the same control. */
  render(): void {
    const focused = document.activeElement as HTMLElement | null
    const key = focused && this.element.contains(focused) ? focused.dataset.key : undefined
    this.element.innerHTML = this.view.render()
    const again = key ? this.element.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`) : null
    if (again) again.focus({ preventScroll: true })
    else if (key !== undefined) this.items()[0]?.focus({ preventScroll: true })
  }

  setTheme(theme: 'light' | 'dark', colors: ChartColors): void {
    paint(this.element, theme, colors)
  }

  destroy(): void {
    for (const cleanup of this.cleanups.splice(0)) cleanup()
    this.element.remove()
  }

  /** The items that show (a folded section's are left out). */
  private items(): HTMLElement[] {
    return [...this.element.querySelectorAll<HTMLElement>(ITEMS)].filter((item) => item.offsetParent !== null)
  }

  /** 8 px under its button, from its left edge (or ending at its right edge when there's no room), kept inside the chart; across the bottom on a narrow chart. */
  private place(): void {
    const box = this.container.getBoundingClientRect()
    const sheet = box.width < SHEET_BELOW
    this.element.classList.toggle('is-sheet', sheet)
    if (sheet) return
    const at = this.anchor()?.getBoundingClientRect()
    const top = (at ? at.bottom - box.top : this.top()) + 8
    const width = this.element.offsetWidth
    let left = at ? at.left - box.left : 8
    if (at && left + width > box.width - 8) left = at.right - box.left - width
    this.element.style.left = `${Math.max(8, Math.min(left, box.width - width - 8))}px`
    this.element.style.top = `${top}px`
    this.element.style.maxHeight = `${Math.max(160, box.height - top - 8)}px`
  }

  private onKey(event: KeyboardEvent): void {
    // Keys pressed in it stay in it: the chart's own (Delete, Escape, undo) don't act on them.
    event.stopPropagation()
    if (event.key === 'Escape') {
      event.preventDefault()
      this.close()
      return
    }
    const target = event.target as HTMLElement
    if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) {
      // An input keeps its own arrows; Enter in it is the row's button.
      if (event.key === 'Enter') {
        event.preventDefault()
        this.view.enter?.(target)
      }
      return
    }
    const items = this.items()
    const at = items.indexOf(target)
    const next = event.key === 'ArrowDown' ? at + 1 : event.key === 'ArrowUp' ? (at < 0 ? items.length - 1 : at - 1)
      : event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : null
    if (next === null || items.length === 0) return
    event.preventDefault()
    items[(next + items.length) % items.length].focus({ preventScroll: true })
  }
}
