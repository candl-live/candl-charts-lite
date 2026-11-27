import type { ChartColors } from '../../chart/themes'
import { onLocaleChange } from '../../core/locale'
import { uiWords as words } from './words'
import type { Chart } from '../chart'
import { escapeHtml } from '../html'
import { builtinIndicators } from '../indicators'
import type { IndicatorMenuOptions } from '../top-bar-options'
import { customIndicators, groupEntries, menuEntries, MenuActions, resolveMenuOptions, searchEntries, type MenuEntry } from './menu-model'
import { ensureStyle, ICONS, paint } from './style'

/** Below this width (the chart's) the menu is a sheet across the bottom. */
const SHEET_BELOW = 600
let menus = 0

/**
 * The indicator menu: a search box, the indicators it may add (favourites
 * first, then by category), and what is on the chart, each with show or hide,
 * remove and its inputs. A dialog inside the chart's container.
 */
export class IndicatorMenu {
  readonly element: HTMLDivElement
  /** The element the menu opens beside (the top bar's button), when there is one. */
  anchor: (() => HTMLElement | null) | null = null
  /** Told when the menu opens or closes. */
  onOpenChange: ((open: boolean) => void) | null = null
  private readonly id = `candl-imenu-${++menus}`
  private readonly search: HTMLInputElement
  private readonly body: HTMLDivElement
  private readonly actions: MenuActions
  private options: IndicatorMenuOptions
  private found: MenuEntry[] = []
  private active = 0
  /** The indicators whose inputs are open. */
  private readonly editing = new Set<string>()
  private returnFocus: HTMLElement | null = null
  private readonly cleanups: Array<() => void> = []

  constructor(private readonly container: HTMLElement, chart: Chart, options: IndicatorMenuOptions, theme: 'light' | 'dark', colors: ChartColors, private readonly top: () => number) {
    ensureStyle()
    this.options = options
    this.actions = new MenuActions(chart)
    const element = document.createElement('div')
    element.className = 'candl-imenu'
    element.setAttribute('role', 'dialog')
    element.setAttribute('aria-labelledby', `${this.id}-title`)
    element.hidden = true
    element.innerHTML = `<div class="candl-imenu-head"><h3 id="${this.id}-title"></h3><button type="button" data-close>${ICONS.close}</button></div>`
      + `<input class="candl-imenu-search" type="search" role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls="${this.id}-list" autocomplete="off" spellcheck="false">`
      + '<div class="candl-imenu-body"></div>'
    this.element = element
    this.search = element.querySelector('input') as HTMLInputElement
    this.body = element.querySelector('.candl-imenu-body') as HTMLDivElement
    container.appendChild(element)
    this.setTheme(theme, colors)
    this.words()

    const listen = <K extends keyof HTMLElementEventMap>(target: HTMLElement | Document, type: K, handler: (event: HTMLElementEventMap[K]) => void): void => {
      target.addEventListener(type, handler as EventListener)
      this.cleanups.push(() => target.removeEventListener(type, handler as EventListener))
    }
    // The menu's presses and keys are its own, not the chart's (a drag, Delete on a drawing).
    listen(element, 'pointerdown', (event) => event.stopPropagation())
    listen(element, 'wheel', (event) => event.stopPropagation())
    listen(element, 'keydown', (event) => this.onKey(event))
    listen(element, 'click', (event) => this.onClick(event))
    listen(element, 'change', (event) => this.onInput(event))
    listen(this.search, 'input', () => {
      this.active = 0
      this.render()
    })
    listen(document, 'pointerdown', (event) => {
      const target = event.target as Node
      if (!element.hidden && !element.contains(target) && !this.anchor?.()?.contains(target)) this.close(false)
    })
    this.cleanups.push(onLocaleChange(() => {
      this.words()
      if (this.isOpen()) this.render()
    }))
    // Indicators added or removed elsewhere (a call, the legend's buttons) show here too.
    this.cleanups.push(chart.on('indicatorChange', (event) => {
      if (event.type === 'remove') this.editing.delete(event.id)
      if (this.isOpen() && event.type !== 'update') this.render()
    }))
  }

  isOpen(): boolean {
    return !this.element.hidden
  }

  open(): void {
    if (!this.isOpen()) {
      const focused = document.activeElement
      this.returnFocus = focused instanceof HTMLElement && focused !== document.body ? focused : null
      this.element.hidden = false
      this.search.value = ''
      this.active = 0
      this.onOpenChange?.(true)
    }
    this.render()
    this.place()
    this.search.focus({ preventScroll: true })
  }

  /** Close; with `restore`, focus goes back to where it was when the menu opened. */
  close(restore = true): void {
    if (!this.isOpen()) return
    const hadFocus = this.element.contains(document.activeElement)
    this.element.hidden = true
    this.onOpenChange?.(false)
    if (restore && hadFocus) {
      const back = this.returnFocus?.isConnected ? this.returnFocus : this.container
      back.focus({ preventScroll: true })
    }
    this.returnFocus = null
  }

  toggle(): void {
    if (this.isOpen()) this.close()
    else this.open()
  }

  setOptions(options: IndicatorMenuOptions): void {
    this.options = options
    if (this.isOpen()) this.render()
  }

  setTheme(theme: 'light' | 'dark', colors: ChartColors): void {
    paint(this.element, theme, colors)
  }

  destroy(): void {
    for (const cleanup of this.cleanups.splice(0)) cleanup()
    this.element.remove()
  }

  private words(): void {
    const w = words()
    ;(this.element.querySelector('h3') as HTMLElement).textContent = w.indicators
    const close = this.element.querySelector('[data-close]') as HTMLElement
    close.setAttribute('aria-label', w.closeMenu)
    close.title = w.closeMenu
    this.search.placeholder = w.searchIndicators
    this.search.setAttribute('aria-label', w.searchIndicators)
  }

  /** Beside the top bar's button, kept inside the chart; across the bottom on a narrow chart. */
  private place(): void {
    const box = this.container.getBoundingClientRect()
    const sheet = box.width < SHEET_BELOW
    this.element.classList.toggle('is-sheet', sheet)
    if (sheet) return
    const top = this.top() + 6
    const at = this.anchor?.()?.getBoundingClientRect()
    const width = Math.min(360, box.width - 16)
    const left = at ? at.left - box.left : (box.width - width) / 2
    this.element.style.left = `${Math.max(8, Math.min(left, box.width - width - 8))}px`
    this.element.style.top = `${top}px`
    this.element.style.maxHeight = `${Math.max(160, box.height - top - 8)}px`
  }

  /** The lists again, from what the chart has now; focus stays on the same control. */
  private render(): void {
    const w = words()
    const focusKey = (document.activeElement as HTMLElement | null)?.dataset?.focus
    const builtins = builtinIndicators()
    const customs = customIndicators()
    const settings = resolveMenuOptions(this.options, builtins, customs)
    const query = this.search.value
    this.found = searchEntries(menuEntries(builtins, customs, settings), query)
    const groups = groupEntries(this.found, w.favorites, settings.favorites, query.trim() !== '')
    // The keyboard goes through the entries in the order they show.
    this.found = groups.flatMap((group) => group.entries)
    this.active = Math.max(0, Math.min(this.active, this.found.length - 1))

    const on = this.actions.list()
    const rows = on.map((indicator) => {
      const name = escapeHtml(indicator.name)
      const inputs = Object.entries(indicator.params)
      const label = `${name}${inputs.length > 0 ? ` <small>${inputs.map(([, value]) => escapeHtml(String(value))).join(' ')}</small>` : ''}`
      const open = this.editing.has(indicator.id) && inputs.length > 0
      const panel = `${this.id}-in-${escapeHtml(indicator.id)}`
      const button = (action: string, title: string, icon: string, extra = ''): string =>
        `<button type="button" data-action="${action}" data-id="${escapeHtml(indicator.id)}" data-focus="${action}:${escapeHtml(indicator.id)}" aria-label="${escapeHtml(`${title} ${indicator.name}`)}" title="${escapeHtml(title)}"${extra}>${icon}</button>`
      return `<li><div class="candl-imenu-row${indicator.visible ? '' : ' is-hidden'}"><span>${label}</span>`
        + (inputs.length > 0 ? button('edit', w.editInputs, ICONS.sliders, ` aria-expanded="${open}" aria-controls="${panel}"`) : '')
        + button('visibility', indicator.visible ? w.hideIndicator : w.showIndicator, indicator.visible ? ICONS.eye : ICONS.eyeOff, ` aria-pressed="${!indicator.visible}"`)
        + button('remove', w.removeIndicator, ICONS.remove)
        + '</div>'
        + (open ? `<div class="candl-imenu-inputs" id="${panel}" role="group" aria-label="${escapeHtml(`${indicator.name}: ${w.editInputs}`)}">${inputs.map(([key, value]) =>
          `<label>${escapeHtml(key)}<input type="text" inputmode="decimal" data-id="${escapeHtml(indicator.id)}" data-key="${escapeHtml(key)}" data-focus="in:${escapeHtml(indicator.id)}:${escapeHtml(key)}" value="${escapeHtml(String(value))}"></label>`).join('')}</div>` : '')
        + '</li>'
    }).join('')
    const onChart = `<section class="candl-imenu-on" aria-label="${escapeHtml(w.onTheChart)}"><h4>${escapeHtml(w.onTheChart)}</h4>`
      + (on.length > 0 ? `<ul>${rows}</ul>` : `<p class="candl-imenu-empty">${escapeHtml(w.noIndicatorsOnChart)}</p>`) + '</section>'

    let index = 0
    const list = groups.map((group, g) => {
      const heading = `${this.id}-g${g}`
      return `<div role="group" aria-labelledby="${heading}"><div class="candl-imenu-heading" id="${heading}" role="presentation">${escapeHtml(group.title)}</div>`
        + group.entries.map((entry) => {
          const at = index++
          return `<div class="candl-imenu-option${at === this.active ? ' is-active' : ''}" role="option" id="${this.id}-o${at}" data-index="${at}" aria-selected="${at === this.active}" aria-label="${escapeHtml(`${entry.name}, ${entry.title}`)}"><b>${escapeHtml(entry.name)}</b><span>${escapeHtml(entry.title)}</span></div>`
        }).join('') + '</div>'
    }).join('')
    const listbox = `<div role="listbox" id="${this.id}-list" aria-label="${escapeHtml(w.indicators)}">${list}</div>`
      + (this.found.length === 0 ? `<p class="candl-imenu-empty" role="status">${escapeHtml(w.noIndicatorsFound)}</p>` : '')
    this.body.innerHTML = onChart + listbox
    this.markActive(false)
    if (focusKey) {
      const again = [...this.body.querySelectorAll<HTMLElement>('[data-focus]')].find((element) => element.dataset.focus === focusKey)
      if (again) again.focus({ preventScroll: true })
      else if (this.element.contains(document.activeElement) || document.activeElement === document.body) this.search.focus({ preventScroll: true })
    }
  }

  /** Light the active entry and tell the search box which it is. */
  private markActive(scroll: boolean): void {
    for (const option of this.body.querySelectorAll<HTMLElement>('[role="option"]')) {
      const on = Number(option.dataset.index) === this.active
      option.classList.toggle('is-active', on)
      option.setAttribute('aria-selected', String(on))
      if (on && scroll) option.scrollIntoView({ block: 'nearest' })
    }
    if (this.found.length > 0) this.search.setAttribute('aria-activedescendant', `${this.id}-o${this.active}`)
    else this.search.removeAttribute('aria-activedescendant')
  }

  private add(entry: MenuEntry | undefined): void {
    if (!entry) return
    this.actions.add(entry.name)
  }

  private onKey(event: KeyboardEvent): void {
    // Keys pressed in the menu stay in it: the chart's own (Delete, Escape, undo) don't act on them.
    event.stopPropagation()
    if (event.key === 'Escape') {
      event.preventDefault()
      this.close()
      return
    }
    if (event.target !== this.search) return
    const count = this.found.length
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (count === 0) return
      this.active = (this.active + (event.key === 'ArrowDown' ? 1 : -1) + count) % count
      this.markActive(true)
    } else if (event.key === 'Home' && event.ctrlKey || event.key === 'End' && event.ctrlKey) {
      event.preventDefault()
      this.active = event.key === 'Home' ? 0 : Math.max(0, count - 1)
      this.markActive(true)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      this.add(this.found[this.active])
    }
  }

  private onClick(event: MouseEvent): void {
    const target = event.target as Element
    if (target.closest('[data-close]')) {
      this.close()
      return
    }
    const option = target.closest<HTMLElement>('[role="option"]')
    if (option) {
      this.active = Number(option.dataset.index)
      this.add(this.found[this.active])
      return
    }
    const button = target.closest<HTMLButtonElement>('button[data-action]')
    const id = button?.dataset.id
    if (!button || !id) return
    if (button.dataset.action === 'remove') this.actions.remove(id)
    else if (button.dataset.action === 'visibility') this.actions.toggle(id)
    else if (button.dataset.action === 'edit') {
      if (this.editing.has(id)) this.editing.delete(id)
      else this.editing.add(id)
      this.render()
    }
  }

  /** An input box was changed: the indicator takes a number, anything else is marked and put back. */
  private onInput(event: Event): void {
    const input = event.target as HTMLInputElement
    const { id, key } = input.dataset
    if (!id || !key) return
    const ok = this.actions.setInput(id, key, input.value)
    input.setAttribute('aria-invalid', String(!ok))
    if (!ok) {
      const current = this.actions.list().find((indicator) => indicator.id === id)?.params[key]
      if (current !== undefined) input.value = String(current)
      return
    }
    // The row's summary shows the new inputs.
    const row = input.closest('li')?.querySelector('.candl-imenu-row > span small')
    const indicator = this.actions.list().find((entry) => entry.id === id)
    if (row && indicator) row.textContent = Object.values(indicator.params).join(' ')
  }
}
