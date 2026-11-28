import type { ChartColors } from '../../chart/themes'
import { onLocaleChange } from '../../core/locale'
import { MOST_USED } from '../../indicators/popularity'
import type { Chart } from '../chart'
import type { ChartChrome } from '../chrome'
import { ensureStyleElement, escapeHtml } from '../html'
import { builtinIndicators, resolveIndicator } from '../indicators'
import type { IndicatorMenuOptions } from '../top-bar-options'
import { icon } from '../ui/icons'
import { ensureKitStyle } from '../ui/style'
import { filled, indicatorWords as words } from '../ui/words-indicators'
import { paint, svg } from '../ui-tokens'
import {
  customIndicators, loadFavourites, menuEntries, MenuActions, popupSections, resolveMenuOptions, saveFavourites, toggledFavourite, type MenuEntry, type PopupSection,
} from './menu-model'

// candl.live's indicator window: 760 by 680 at most, 16 px in; Built-ins and Custom tabs; a search
// with the count on the chart and Clear all; sections in a tinted box, two columns of 48 px rows,
// each a 46 px badge, the name and a line under it, and a star.
const STYLE = `
.candl-imodal-back { padding-top: var(--candl-imodal-top, 18px); grid-template-rows: minmax(0, 1fr); }
.candl-imodal-back[hidden] { display: none; }
.candl-imodal { width: min(760px, 100%); height: min(680px, 100%); color: var(--cb-muted); }
.candl-imodal .candl-window-head { margin-bottom: 10px; }
.candl-imodal-tabs { flex: none; margin-bottom: 12px; display: inline-flex; align-self: flex-start; gap: 16px; }
.candl-imodal .candl-imodal-tabs button { height: 32px; padding: 0 2px; display: inline-flex; align-items: center; gap: 6px; border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--cb-muted); font: inherit; font-size: 13px; cursor: pointer; }
.candl-imodal-tabs button:hover { color: var(--cb-fg); }
.candl-imodal-tabs svg { width: 16px; height: 16px; }
.candl-imodal-tabs button[aria-selected="true"] { color: var(--cb-fg); font-weight: 500; border-bottom-color: var(--cb-fg); }
.candl-imodal-controls { flex: none; display: grid; grid-template-columns: minmax(180px, 1fr) auto auto; align-items: center; gap: 9px; }
.candl-imodal-search { height: 32px; padding: 0 9px; display: flex; align-items: center; gap: 7px; border: 1px solid var(--cb-border); border-radius: 4px; background: var(--cb-field); color: var(--cb-muted); }
.candl-imodal-search:focus-within { color: var(--cb-fg); border-color: var(--cb-ring); }
.candl-imodal-search svg { width: 16px; height: 16px; flex: none; }
.candl-ui .candl-imodal-search input:focus-visible { outline: none; }
.candl-imodal-search input { width: 100%; min-width: 0; border: 0; outline: 0; background: transparent; color: var(--cb-fg); font: inherit; font-size: 14px; }
.candl-imodal-search input::placeholder { color: var(--cb-muted); }
.candl-imodal-count { color: var(--cb-muted); font-size: 13px; white-space: nowrap; }
.candl-imodal .candl-imodal-clear { height: 32px; padding: 0 11px; border: 0; border-radius: 4px; background: transparent; color: var(--cb-fg); font: inherit; font-size: 16px; cursor: pointer; white-space: nowrap; }
.candl-imodal-clear:hover:not(:disabled) { background: var(--cb-hover); }
.candl-imodal-clear:disabled { color: var(--cb-muted); cursor: default; opacity: 0.48; }
.candl-imodal-sections { flex: 1; min-height: 0; margin-top: 13px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; align-content: start; overflow: auto; scrollbar-width: thin; scrollbar-color: var(--cb-border) transparent; }
.candl-imodal-section { min-width: 0; padding: 7px; border-radius: 4px; background: color-mix(in srgb, var(--cb-fg) 3%, transparent); }
.candl-imodal .candl-imodal-toggle, .candl-imodal-head { width: 100%; padding: 4px 8px 6px; display: flex; align-items: center; gap: 6px; border: 0; background: transparent; color: var(--cb-hint); font: inherit; font-size: 11px; font-weight: 500; letter-spacing: 0.06em; text-transform: uppercase; text-align: left; }
.candl-imodal-toggle { cursor: pointer; }
.candl-imodal-toggle:hover, .candl-imodal-toggle:focus-visible { color: var(--cb-fg); }
.candl-imodal-toggle svg { width: 14px; height: 14px; flex: none; }
.candl-imodal-section.is-collapsed .candl-imodal-toggle svg { transform: rotate(-90deg); }
.candl-imodal-section.is-collapsed .candl-imodal-list { display: none; }
.candl-imodal-toggle span:last-child { margin-left: auto; font-weight: 400; letter-spacing: 0; }
.candl-imodal-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 3px; }
.candl-imodal-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; }
.candl-imodal .candl-imodal-choice { width: 100%; min-height: 48px; padding: 6px 8px; display: grid; grid-template-columns: 46px minmax(0, 1fr) auto; align-items: center; gap: 9px; border: 0; border-radius: 4px; background: transparent; color: var(--cb-muted); font: inherit; text-align: left; cursor: pointer; }
.candl-imodal-choice:hover, .candl-imodal-choice:focus-visible { color: var(--cb-fg); background: var(--cb-hover); outline: none; }
.candl-imodal-badge { width: 46px; height: 30px; padding: 0 3px; display: grid; place-items: center; overflow: hidden; border-radius: 4px; background: color-mix(in srgb, currentColor 9%, transparent); font-size: 11px; font-weight: 500; letter-spacing: -0.01em; white-space: nowrap; }
.candl-imodal-text { min-width: 0; display: grid; gap: 2px; }
.candl-imodal-text strong, .candl-imodal-text small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.candl-imodal-text strong { color: inherit; font-size: 14px; font-weight: 400; }
.candl-imodal-text small { color: var(--cb-hint); font-size: 12px; }
.candl-imodal-check { color: var(--cb-accent-text); font-size: 11px; font-weight: 600; letter-spacing: 0.02em; }
.candl-imodal-check:empty { display: none; }
.candl-imodal-star { width: 32px; height: 32px; padding: 0; display: grid; place-items: center; border: 0; border-radius: 4px; background: transparent; color: var(--cb-muted); cursor: pointer; }
.candl-imodal-star:hover, .candl-imodal-star:focus-visible { background: var(--cb-hover); color: var(--cb-fg); }
.candl-imodal-star svg { width: 20px; height: 20px; }
.candl-imodal-star[aria-pressed="true"] { color: color-mix(in srgb, #f2b84b 78%, var(--cb-fg)); }
.candl-imodal-star[aria-pressed="true"] svg { fill: currentColor; }
.candl-imodal-empty { margin: 8px; color: var(--cb-hint); font-size: 13px; }
.candl-imodal-back.is-sheet { padding: 0; place-items: end stretch; }
.candl-imodal-back.is-sheet .candl-imodal { width: 100%; height: 85%; border-radius: 10px 10px 0 0; }
.candl-imodal-back.is-sheet .candl-imodal-list { grid-template-columns: minmax(0, 1fr); }
.candl-imodal-back.is-sheet .candl-imodal-controls { grid-template-columns: minmax(0, 1fr) auto; }
.candl-imodal-back.is-sheet .candl-imodal-count { display: none; }
`

/** Below this width (the chart's) the popup is a sheet across the bottom; below the second, its editor stacks its parts. */
const SHEET_BELOW = 600
const NARROW_BELOW = 480
let popups = 0

/** A built-in's place in the most-used order (its id's), the rest after. */
function popularity(name: string): number {
  const at = MOST_USED.indexOf(resolveIndicator(name)?.id ?? '')
  return at < 0 ? MOST_USED.length : at
}

/** A built-in's name as the popup lists it, for whichever name or alias it was added by. */
function builtinName(name: string): string {
  const upper = name.trim().toUpperCase()
  return builtinIndicators().find((entry) => entry.name === upper || entry.aliases.includes(upper))?.name ?? name
}

/** The badges candl.live gives long names. */
const BADGES: Record<string, string> = { STOCHRSI: 'SRSI', SUPERTREND: 'ST', ICHIMOKU: 'ICH', AUTOFIB: 'AF', KELTNER: 'KC', DONCHIAN: 'DC', MARIBBON: 'MAR', MOMENTUM: 'MOM', MOONPHASES: 'MOON', UPDOWNVOLUME: 'UDV' }

/** A badge that fits its 46 px: a short name as it is, a known long one by its code, any other cut to five letters. */
const badgeText = (name: string): string => (name.length <= 5 ? name : BADGES[name] ?? name.slice(0, 5))

function focusRow(button: HTMLButtonElement): void {
  button.focus()
  button.scrollIntoView({ block: 'nearest' })
}

/**
 * The indicator popup, candl.live's indicator window: Built-ins (the favourites, then every
 * built-in, the most used first; a search ranks them) and Custom (the indicators made with
 * createCustomIndicator). A press adds one and keeps the window open for more; the star keeps a
 * favourite in this browser. A dialog over the chart; Escape closes it.
 */
export class IndicatorMenu {
  readonly element: HTMLDivElement
  /** The element the popup opens from (the top bar's button), when there is one. */
  anchor: (() => HTMLElement | null) | null = null
  /** Told when the popup opens or closes. */
  onOpenChange: ((open: boolean) => void) | null = null
  private readonly id = `candl-imodal-${++popups}`
  private readonly window: HTMLElement
  private readonly search: HTMLInputElement
  private readonly sections: HTMLDivElement
  private readonly actions: MenuActions
  private options: IndicatorMenuOptions
  private tab: 'builtins' | 'custom' = 'builtins'
  private favourites: string[] | null = null
  private readonly collapsed = new Set<string>()
  private confirming = false
  private returnFocus: HTMLElement | null = null
  /** The script editor on the Custom tab, from its chunk; where it goes. */
  private editor: import('../script-editor/editor').ScriptEditor | null = null
  private readonly editorHost: HTMLDivElement
  private readonly cleanups: Array<() => void> = []

  constructor(private readonly container: HTMLElement, chart: Chart, options: IndicatorMenuOptions, theme: 'light' | 'dark', colors: ChartColors, private readonly top: () => number, private readonly chrome: ChartChrome | null = null) {
    ensureKitStyle()
    ensureStyleElement('candl-charts-indicator-popup', STYLE)
    this.options = options
    this.actions = new MenuActions(chart)
    const element = document.createElement('div')
    element.className = 'candl-modal candl-imodal-back'
    element.hidden = true
    element.innerHTML = `<div class="candl-window candl-imodal" role="dialog" aria-modal="true" aria-labelledby="${this.id}-title">`
      + `<div class="candl-window-head"><strong id="${this.id}-title"></strong><button type="button" class="candl-icon-button" data-close>${icon('close')}</button></div>`
      + `<div class="candl-imodal-tabs" role="tablist"><button type="button" role="tab" data-tab="builtins" id="${this.id}-tb"></button><button type="button" role="tab" data-tab="custom" id="${this.id}-tc"></button></div>`
      + `<div class="candl-imodal-controls"><label class="candl-imodal-search">${icon('search')}<input type="search" autocomplete="off" spellcheck="false" aria-controls="${this.id}-list"></label>`
      + '<span class="candl-imodal-count" role="status"></span><button type="button" class="candl-imodal-clear" data-clear></button></div>'
      + `<div class="candl-imodal-sections" id="${this.id}-list" role="tabpanel"></div></div>`
    this.element = element
    this.window = element.firstElementChild as HTMLElement
    this.search = element.querySelector('input') as HTMLInputElement
    this.sections = element.querySelector('.candl-imodal-sections') as HTMLDivElement
    this.editorHost = document.createElement('div')
    this.editorHost.className = 'candl-imodal-editor'
    this.editorHost.hidden = true
    this.window.appendChild(this.editorHost)
    container.appendChild(element)
    this.setTheme(theme, colors)
    this.words()

    const listen = <K extends keyof HTMLElementEventMap>(target: HTMLElement | Document, type: K, handler: (event: HTMLElementEventMap[K]) => void): void => {
      target.addEventListener(type, handler as EventListener)
      this.cleanups.push(() => target.removeEventListener(type, handler as EventListener))
    }
    // Its presses, wheel and keys are its own, not the chart's (a drag, Delete on a drawing).
    for (const type of ['pointerdown', 'wheel', 'contextmenu'] as const) listen(element, type, (event) => event.stopPropagation())
    // A press on the backdrop closes it.
    listen(element, 'pointerdown', (event) => {
      if (event.target === element) this.close(false)
    })
    listen(element, 'keydown', (event) => this.onKey(event))
    listen(element, 'click', (event) => this.onClick(event))
    listen(this.search, 'input', () => this.render())
    // A chart that changes size (a phone turned, a window narrowed) gets the sheet, or loses it, while open.
    if (typeof ResizeObserver === 'function') {
      const sized = new ResizeObserver(() => {
        if (this.isOpen()) this.place()
      })
      sized.observe(container)
      this.cleanups.push(() => sized.disconnect())
    }
    this.cleanups.push(onLocaleChange(() => {
      this.words()
      this.editor?.words()
      if (this.isOpen()) this.render()
    }))
    // Indicators added or removed elsewhere (a call, the legend's buttons) count here too.
    this.cleanups.push(chart.on('indicatorChange', () => {
      if (this.isOpen()) this.renderCounts()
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
      this.tab = 'builtins'
      this.confirming = false
      this.onOpenChange?.(true)
    }
    this.place()
    this.render()
    this.search.focus({ preventScroll: true })
  }

  /** Close; with `restore`, focus goes back to where it was when the popup opened. */
  close(restore = true): void {
    if (!this.isOpen()) return
    const hadFocus = this.element.contains(document.activeElement)
    this.element.hidden = true
    this.editor?.hide()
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
    this.favourites = null
    if (this.isOpen()) this.render()
  }

  setTheme(theme: 'light' | 'dark', colors: ChartColors): void {
    paint(this.element, theme, colors)
  }

  destroy(): void {
    for (const cleanup of this.cleanups.splice(0)) cleanup()
    this.editor?.destroy()
    this.element.remove()
  }

  private words(): void {
    const w = words()
    ;(this.element.querySelector(`#${this.id}-title`) as HTMLElement).textContent = w.popupTitle
    const close = this.element.querySelector('[data-close]') as HTMLElement
    close.setAttribute('aria-label', w.popupClose)
    close.title = w.popupClose
    this.element.querySelector('[role="tablist"]')!.setAttribute('aria-label', w.popupSource)
    ;(this.element.querySelector('[data-tab="builtins"]') as HTMLElement).textContent = w.popupBuiltins
    // candl.live's { } before Custom.
    ;(this.element.querySelector('[data-tab="custom"]') as HTMLElement).innerHTML = `${svg('<path d="M8.5 4.5H8a2 2 0 0 0-2 2v3.2c0 .9-.7 1.8-1.8 2.3 1.1.5 1.8 1.4 1.8 2.3v3.2a2 2 0 0 0 2 2h.5M15.5 4.5h.5a2 2 0 0 1 2 2v3.2c0 .9.7 1.8 1.8 2.3-1.1.5-1.8 1.4-1.8 2.3v3.2a2 2 0 0 1-2 2h-.5"/>')}${escapeHtml(w.popupCustom)}`
    this.search.placeholder = w.popupSearch
    this.search.setAttribute('aria-label', w.popupSearch)
  }

  /** Open on the Custom tab, its editor on indicator `uid`'s code (the legend row's { }). */
  openScript(uid: string): void {
    this.open()
    this.tab = 'custom'
    this.render(uid)
  }

  /** Over the chart below the top bar; a sheet across the bottom on a narrow chart. */
  private place(): void {
    const width = this.container.getBoundingClientRect().width
    this.element.classList.toggle('is-sheet', width < SHEET_BELOW)
    this.element.classList.toggle('is-narrow', width < NARROW_BELOW)
    this.element.style.setProperty('--candl-imodal-top', `${this.top() + 24}px`)
  }

  private entries(): MenuEntry[] {
    const builtins = builtinIndicators()
    const customs = customIndicators()
    const settings = resolveMenuOptions(this.options, builtins, customs)
    this.favourites ??= loadFavourites(settings.favorites)
    return menuEntries(builtins, customs, { ...settings, favorites: this.favourites })
  }

  /** Whether the Custom tab is the script editor (it needs the chart's parts, which the chart hands in). */
  private editorOn(): boolean {
    return this.chrome !== null && this.options.editor !== false
  }

  /** The Custom tab's editor, fetched the first time; on `uid`'s code when given. */
  private showEditor(uid?: string): void {
    const chrome = this.chrome
    if (!chrome) return
    this.window.classList.add('is-custom')
    this.editorHost.hidden = false
    if (this.editor) return this.editor.show(uid)
    void chrome.part('scriptEditor', () => import('../script-editor/editor')).then((feature) => {
      if (!feature || !this.isOpen() || this.tab !== 'custom') return
      this.editor ??= new feature.ScriptEditor(chrome, this.editorHost, {
        page: () => (this.options.custom === false ? [] : customIndicators().map((entry) => ({ name: entry.name, title: entry.title }))),
        storage: this.options.storeScripts !== false,
      })
      this.editor.show(uid)
    })
  }

  /** The tab's sections again, from what the chart has now; focus stays on the same control. */
  private render(uid?: string): void {
    const w = words()
    const focusKey = (document.activeElement as HTMLElement | null)?.dataset?.focus
    for (const button of this.element.querySelectorAll<HTMLElement>('[data-tab]')) {
      const on = button.dataset.tab === this.tab
      button.setAttribute('aria-selected', String(on))
      button.tabIndex = on ? 0 : -1
    }
    this.sections.setAttribute('aria-labelledby', `${this.id}-${this.tab === 'builtins' ? 'tb' : 'tc'}`)
    this.editorHost.setAttribute('aria-labelledby', `${this.id}-tc`)
    this.editorHost.setAttribute('role', 'tabpanel')
    if (this.tab === 'custom' && this.editorOn()) return this.showEditor(uid)
    this.window.classList.remove('is-custom')
    this.editorHost.hidden = true
    this.editor?.hide()
    const entries = this.entries()
    const query = this.search.value
    const sections: PopupSection[] = this.tab === 'custom'
      ? [{ key: 'custom', entries: entries.filter((entry) => entry.custom) }]
      : popupSections(entries, this.favourites ?? [], query, popularity)
    const counts = this.counts()
    const title = (section: PopupSection): string => (section.key === 'favourites' ? w.popupFavourites : section.key === 'custom' ? w.popupCustom : w.popupAll)
    this.sections.innerHTML = sections.map((section) => {
      const rows = section.entries.map((entry) => this.row(entry, counts.get(entry.name) ?? 0)).join('')
      if (section.key === 'results') {
        const head = section.entries.length === 0 ? filled(w.popupNoMatch, { query: query.trim() }) : section.entries.length === 1 ? w.popupResult : filled(w.popupResults, { count: section.entries.length })
        return `<section class="candl-imodal-section"><div class="candl-imodal-head" role="status">${escapeHtml(head)}</div><div class="candl-imodal-list">${rows}</div></section>`
      }
      if (section.key === 'custom' && section.entries.length === 0) return `<p class="candl-imodal-empty">${escapeHtml(w.popupNoCustom)}</p>`
      const folded = this.collapsed.has(section.key)
      return `<section class="candl-imodal-section${folded ? ' is-collapsed' : ''}"><button type="button" class="candl-imodal-toggle" data-section="${section.key}" data-focus="section:${section.key}" aria-expanded="${!folded}">${icon('chevron-down')}<span>${escapeHtml(title(section))}</span><span>${section.entries.length}</span></button>`
        + `<div class="candl-imodal-list">${rows}</div></section>`
    }).join('')
    this.renderCounts()
    if (focusKey) [...this.sections.querySelectorAll<HTMLElement>('[data-focus]')].find((element) => element.dataset.focus === focusKey)?.focus({ preventScroll: true })
  }

  private row(entry: MenuEntry, count: number): string {
    const w = words()
    const name = escapeHtml(entry.name)
    const star = entry.favorite
    const detail = Object.keys(entry.params).length === 0 ? w.popupNoInputs : entry.category
    return `<div class="candl-imodal-row"><button type="button" class="candl-imodal-choice" data-add="${name}" data-focus="add:${name}" aria-label="${escapeHtml(filled(w.popupAdd, { name: entry.title }))}">`
      + `<span class="candl-imodal-badge" title="${name}">${escapeHtml(badgeText(entry.name))}</span><span class="candl-imodal-text"><strong>${escapeHtml(entry.title)}</strong><small>${escapeHtml(detail)}</small></span>`
      + `<span class="candl-imodal-check" data-count="${name}">${count > 0 ? `×${count}` : ''}</span></button>`
      + (entry.custom ? '' : `<button type="button" class="candl-imodal-star" data-star="${name}" data-focus="star:${name}" aria-pressed="${star}" aria-label="${escapeHtml(filled(star ? w.popupUnstarName : w.popupStarName, { name: entry.title }))}" title="${escapeHtml(star ? w.popupUnstar : w.popupStar)}">${icon('star')}</button>`)
      + '</div>'
  }

  /** How many of each are on the chart, by the name the popup lists it by. */
  private counts(): Map<string, number> {
    const counts = new Map<string, number>()
    for (const indicator of this.actions.list()) {
      const name = builtinName(indicator.name)
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
    return counts
  }

  /** The "n active" line, Clear all, and each row's ×n. */
  private renderCounts(): void {
    const w = words()
    const total = this.actions.list().length
    const count = this.element.querySelector('.candl-imodal-count') as HTMLElement
    count.textContent = filled(w.popupActive, { count: total })
    const clear = this.element.querySelector('[data-clear]') as HTMLButtonElement
    if (total === 0) this.confirming = false
    clear.disabled = total === 0
    clear.textContent = this.confirming ? w.popupClearConfirm : w.popupClearAll
    const counts = this.counts()
    for (const mark of this.sections.querySelectorAll<HTMLElement>('[data-count]')) {
      const n = counts.get(mark.dataset.count ?? '') ?? 0
      mark.textContent = n > 0 ? `×${n}` : ''
    }
  }

  /** The rows' add buttons, as they show (none in a folded section). */
  private choices(): HTMLButtonElement[] {
    return [...this.sections.querySelectorAll<HTMLButtonElement>('[data-add]')].filter((button) => button.getClientRects().length > 0)
  }

  private onKey(event: KeyboardEvent): void {
    // Keys pressed here stay here: the chart's own (Delete, Escape, undo) don't act on them.
    event.stopPropagation()
    if (event.key === 'Escape') {
      event.preventDefault()
      this.close()
      return
    }
    const target = event.target as HTMLElement
    if (target.matches('[role="tab"]') && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault()
      this.setTab(this.tab === 'builtins' ? 'custom' : 'builtins', true)
      return
    }
    if (event.key === 'Tab') {
      // Focus stays in the window.
      const stops = [...this.window.querySelectorAll<HTMLElement>('button:not(:disabled), input, textarea, [tabindex="0"]')].filter((stop) => stop.getClientRects().length > 0 && stop.tabIndex >= 0)
      const first = stops[0]
      const last = stops[stops.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last?.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first?.focus()
      }
      return
    }
    const rows = this.choices()
    if (target === this.search) {
      // Down goes into the rows shown; Enter adds the top match.
      if (event.key === 'ArrowDown' && rows[0]) {
        event.preventDefault()
        focusRow(rows[0])
      } else if (event.key === 'Enter' && this.search.value.trim() && rows[0]) {
        event.preventDefault()
        rows[0].click()
      }
      return
    }
    const choice = target.closest<HTMLButtonElement>('[data-add]')
    if (!choice || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return
    event.preventDefault()
    const next = rows[rows.indexOf(choice) + (event.key === 'ArrowDown' ? 1 : -1)]
    if (next) focusRow(next)
    else if (event.key === 'ArrowUp') this.search.focus()
  }

  private setTab(tab: 'builtins' | 'custom', focus: boolean): void {
    this.tab = tab
    this.render()
    if (focus) this.element.querySelector<HTMLElement>(`[data-tab="${tab}"]`)?.focus()
  }

  private onClick(event: MouseEvent): void {
    const target = event.target as Element
    if (target.closest('[data-close]')) {
      this.close()
      return
    }
    const tab = target.closest<HTMLElement>('[data-tab]')?.dataset.tab
    if (tab === 'builtins' || tab === 'custom') {
      this.setTab(tab, false)
      return
    }
    const section = target.closest<HTMLElement>('[data-section]')
    if (section) {
      const key = section.dataset.section ?? ''
      if (this.collapsed.has(key)) this.collapsed.delete(key)
      else this.collapsed.add(key)
      section.closest('section')?.classList.toggle('is-collapsed', this.collapsed.has(key))
      section.setAttribute('aria-expanded', String(!this.collapsed.has(key)))
      return
    }
    const star = target.closest<HTMLElement>('[data-star]')?.dataset.star
    if (star) {
      this.favourites = toggledFavourite(this.favourites ?? [], star)
      saveFavourites(this.favourites)
      this.render()
      return
    }
    if (target.closest('[data-clear]')) {
      // Everything at once: a second press says yes.
      if (!this.confirming) {
        this.confirming = true
        this.renderCounts()
        return
      }
      this.confirming = false
      for (const indicator of this.actions.list()) this.actions.remove(indicator.id)
      this.renderCounts()
      return
    }
    const add = target.closest<HTMLElement>('[data-add]')?.dataset.add
    if (add) {
      // Every press adds another; the window stays open for more.
      this.actions.add(add)
      this.renderCounts()
    }
  }
}
