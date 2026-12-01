import type { ChartColors } from '../../chart/themes'
import { onLocaleChange, words as pageWords } from '../../core/locale'
import { checkWords, uiWords as words } from './words'
import { ENGLISH as KEY_WORDS } from '../ui/words-provider'
import { activeProvider, keyOn, nameOf, providerIcon, searchOn } from '../adapters/registry'
import type { Chart } from '../chart'
import type { ChartChrome } from '../chrome'
import type { CustomButton, MainButtonContext } from '../controls'
import { escapeHtml, iconMarkup } from '../html'
import type { ChartType } from '../styles'
import type { TopBarItem, TopBarSettings } from '../top-bar-options'
import type { Period } from '../types'
import { CHART_TYPE_GROUPS, chartTypeIcon, chartTypeName } from './chart-types'
import { DropMenu } from './drop-menu'
import type { IndicatorMenu } from './indicator-menu'
import { usableItems, usablePeriods, withKeyItem, withWorkspaceItems } from './items'
import { watchTyping } from './type-to-search'
import { CUSTOM_MAX, customPeriod, customUnits, periodLabel, periodName, periodSections, sameLength, samePeriod, unitWord, type Section } from './periods'
import { ensureStyle, ICONS, paint } from './style'

export { periodLabel } from './periods'

/** The key button's name: the page's word over English. */
const keyWords = (): typeof KEY_WORDS => ({ ...KEY_WORDS, ...(pageWords() as Partial<typeof KEY_WORDS>) })
const fill = (text: string, values: Record<string, string>): string => text.replace(/\{(\w+)\}/g, (whole, key: string) => values[key] ?? whole)

/** Items with a thin line between two of them when they stand side by side (but none between the time frame and the chart type, which go together). */
const BLOCKS: ReadonlySet<TopBarItem> = new Set(['symbol', 'apiProviderKey', 'periods', 'chartType', 'indicators'])
const SEPARATOR = '<span class="candl-topbar-sep" role="separator" aria-orientation="vertical"></span>'
const CHEVRON = ICONS.chevron
type Drop = 'periods' | 'chartType' | 'screenshot'

/**
 * The bar along the top of the chart: its items in the order given (the
 * market, the time frame and chart type menus, the indicator menu's button,
 * the light/dark switch, the picture download and buttons of your own).
 * Arrow keys move along it.
 */
export class TopBar {
  readonly element: HTMLDivElement
  private settings: TopBarSettings | null = null
  private readonly cleanups: Array<() => void> = []
  private periodMenu: DropMenu | null = null
  private typeMenu: DropMenu | null = null
  private shotMenu: DropMenu | null = null
  /** The time frame menu's folded sections. */
  private readonly folded = new Set<Section>()
  private colors: ChartColors
  /** The API_PROVIDER_KEY picker, its own chunk, made on the key button's first press. */
  private picker: import('../ui/provider-picker').ProviderPicker | null = null
  /** The adapters' part for this chart (its session watch), once fetched. */
  private adapters: import('../adapters/runtime').AdapterRuntime | null = null
  private gone = false
  /** Typing on the chart opens the symbol search: watched once. */
  private typing = false
  private keyWatch = false

  constructor(private readonly container: HTMLElement, private readonly chart: Chart, private readonly menu: () => IndicatorMenu | null,
    private readonly toggleMenu: () => void, theme: 'light' | 'dark', colors: ChartColors, private readonly addPeriod: (period: Period) => void,
    private readonly chrome?: ChartChrome) {
    ensureStyle()
    checkWords()
    this.colors = colors
    this.element = document.createElement('div')
    this.element.className = 'candl-topbar'
    this.element.setAttribute('role', 'toolbar')
    container.appendChild(this.element)
    paint(this.element, theme, colors)
    const listen = <K extends keyof HTMLElementEventMap>(type: K, handler: (event: HTMLElementEventMap[K]) => void): void => {
      this.element.addEventListener(type, handler)
      this.cleanups.push(() => this.element.removeEventListener(type, handler))
    }
    // The bar's presses and keys are its own, not the chart's.
    listen('pointerdown', (event) => event.stopPropagation())
    listen('keydown', (event) => this.onKey(event))
    listen('click', (event) => this.onClick(event))
    this.cleanups.push(onLocaleChange(() => {
      checkWords()
      this.render()
      for (const drop of this.drops()) if (drop.isOpen()) drop.render()
    }))
    // Full screen: on the chart's container; Escape or the browser can end it too.
    const screen = (): void => this.fullscreenButton()
    document.addEventListener('fullscreenchange', screen)
    this.cleanups.push(() => document.removeEventListener('fullscreenchange', screen))
    this.attachMenu()
  }

  /** The indicator menu is there: it opens under the Indicators button, which says when it is open. */
  attachMenu(): void {
    const menu = this.menu()
    if (!menu) return
    menu.anchor = () => this.button('indicators')
    menu.onOpenChange = (open) => {
      this.button('indicators')?.setAttribute('aria-expanded', String(open))
      if (open) this.closeDrops()
    }
  }

  private drops(): DropMenu[] {
    return [this.periodMenu, this.typeMenu, this.shotMenu].filter((drop): drop is DropMenu => drop !== null)
  }

  update(settings: TopBarSettings): void {
    this.settings = { ...settings, items: this.withLayout(this.withKey(usableItems(settings.items))), periods: usablePeriods(settings.periods) }
    this.render()
    this.watchAdapters()
    if (this.periodMenu?.isOpen()) this.periodMenu.render()
  }

  /** On a chart of its own with the `layouts` option: the layout and desktops buttons, as in a workspace. */
  private withLayout(items: TopBarSettings['items']): TopBarSettings['items'] {
    return !this.chrome?.options.layouts || this.chrome.host.frame ? items : withWorkspaceItems(items)
  }

  /** The items with the API_PROVIDER_KEY picker where the apiProviderKey option puts it (withKeyItem). */
  private withKey(items: TopBarSettings['items']): TopBarSettings['items'] {
    return withKeyItem(items, !!this.chrome && keyOn(this.chrome.options))
  }

  /** The period, the chart type, the market or the theme changed: the buttons say so, in the chart's colours. */
  sync(theme: 'light' | 'dark', colors: ChartColors): void {
    this.colors = colors
    paint(this.element, theme, colors)
    for (const drop of this.drops()) {
      drop.setTheme(theme, colors)
      if (drop.isOpen()) drop.render()
    }
    this.button('theme')?.setAttribute('aria-checked', String(this.chart.getTheme() === 'dark'))
    this.picker?.setTheme()
    const w = words()
    const period = this.button('periods')
    if (period) this.periodButton(period, w)
    const type = this.button('chartType')
    if (type) this.typeButton(type, w)
    const market = this.element.querySelector<HTMLElement>('[data-item="symbol"]')
    if (market) this.symbolItem(market)
    // Another market: the session prompt is for the chart's provider.
    if (this.button('apiProviderKey') && !!this.element.querySelector('[data-ended]') !== (this.endedProvider() !== null)) return this.render()
    const key = this.button('apiProviderKey')
    if (key) this.keyButton(key)
    this.fullscreenButton()
    const frame = this.chrome?.host.frame
    for (const name of ['layout', 'desktops'] as const) {
      const button = this.button(name)
      const shown = button && frame?.item(name)
      if (!button || !shown) continue
      const inner = shown.icon + (shown.text ? `<strong>${escapeHtml(shown.text)}</strong>` : '')
      if (button.dataset.shows !== inner) button.innerHTML = button.dataset.shows = inner
      button.setAttribute('aria-label', shown.label)
      button.setAttribute('aria-expanded', String(shown.open))
      button.title = shown.label
    }
  }

  destroy(): void {
    this.gone = true
    for (const cleanup of this.cleanups.splice(0)) cleanup()
    for (const drop of this.drops()) drop.destroy()
    this.picker?.destroy()
    this.picker = null
    const menu = this.menu()
    if (menu) {
      menu.anchor = null
      menu.onOpenChange = null
    }
    this.element.remove()
  }

  private button(item: TopBarItem): HTMLElement | null {
    return this.element.querySelector<HTMLElement>(`button[data-item="${item}"]`)
  }

  private render(): void {
    const settings = this.settings
    if (!settings) return
    const w = words()
    this.element.setAttribute('aria-label', w.topBar)
    const dark = this.chart.getTheme() === 'dark'
    const open = this.menu()?.isOpen() ?? false
    const parts = settings.items.map((item, index) => {
      const previous = settings.items[index - 1]
      const before = typeof item === 'string' && BLOCKS.has(item) && BLOCKS.has(previous as TopBarItem) && !(previous === 'periods' && item === 'chartType') ? SEPARATOR : ''
      if (typeof item !== 'string') {
        const title = escapeHtml(item.title)
        return `<button type="button" data-custom="${index}" aria-label="${title}" title="${title}">${iconMarkup(item.icon, item)}</button>`
      }
      switch (item) {
        case 'symbol':
          return before + (settings.onSymbolClick || (this.chrome && searchOn(this.chrome.options))
            ? `<button type="button" class="candl-topbar-symbol" data-item="symbol"${settings.onSymbolClick ? '' : ' aria-haspopup="dialog"'}></button>`
            : '<span class="candl-topbar-symbol" data-item="symbol"></span>')
        case 'periods':
          return `${before}<button type="button" class="has-more" data-item="periods" aria-haspopup="menu" aria-expanded="${!!this.periodMenu?.isOpen()}"><strong></strong></button>`
        case 'chartType':
          return `${before}<button type="button" class="has-more" data-item="chartType" aria-haspopup="menu" aria-expanded="${!!this.typeMenu?.isOpen()}"></button>`
        case 'indicators':
          return `${before}<button type="button" data-item="indicators" aria-haspopup="dialog" aria-expanded="${open}" title="${escapeHtml(w.indicators)}">${ICONS.indicators}<strong>${escapeHtml(w.indicators)}</strong></button>`
        case 'theme':
          // The icon shows the theme it is in, as the drawing sidebar's does.
          return `<button type="button" data-item="theme" role="switch" aria-checked="${dark}" aria-label="${escapeHtml(w.darkTheme)}" title="${escapeHtml(w.darkTheme)}">${dark ? ICONS.moon : ICONS.sun}</button>`
        case 'screenshot':
          return `<button type="button" class="has-more" data-item="screenshot" aria-haspopup="menu" aria-expanded="${!!this.shotMenu?.isOpen()}" aria-label="${escapeHtml(w.screenshot)}" title="${escapeHtml(w.screenshot)}">${ICONS.camera}</button>`
        case 'fullscreen':
          return '<button type="button" data-item="fullscreen"></button>'
        case 'layout':
        case 'desktops': {
          // A workspace's: its layout menu and its desktops menu. On a chart of its own with the `layouts` option, the
          // same buttons for one chart and the Default desktop: a press turns the chart into a workspace.
          if (this.chrome?.host.frame) return `<button type="button" class="has-more" data-item="${item}" aria-haspopup="menu"></button>`
          if (!this.chrome?.options.layouts) return ''
          const label = escapeHtml(item === 'layout' ? `${w.layoutMenu}: ${w.layoutName1}` : `${w.desktopButton}: ${w.desktopDefault}`)
          const inner = item === 'layout' ? ICONS.layout : `${ICONS.desktop}<strong>${escapeHtml(w.desktopDefault)}</strong>`
          return `<button type="button" class="has-more" data-item="${item}" aria-haspopup="menu" aria-expanded="false" aria-label="${label}" title="${label}">${inner}</button>`
        }
        case 'apiProviderKey': {
          // Its icon and name follow the chart's provider (keyButton).
          const gone = this.endedProvider()
          const ended = gone === null || !this.chrome ? '' : escapeHtml(fill(keyWords().providerExpired, { provider: nameOf(this.chrome, gone) }))
          return `${before}<button type="button" class="candl-apikey${ended ? ' has-ended' : ''}" data-item="apiProviderKey" aria-haspopup="dialog" aria-expanded="${!!this.picker?.isOpen()}"></button>`
            + (ended ? `<button type="button" class="candl-apikey-ended" data-ended aria-haspopup="dialog" title="${ended}">${ended}</button>` : '')
        }
        default:
          return '<span class="candl-topbar-spacer"></span>'
      }
    })
    this.element.innerHTML = parts.join('')
    this.sync(this.chart.getTheme(), this.colors)
  }

  /** The key button: the icon of the provider the chart uses while it is in use (see activeProvider), else the key; its name says which. */
  private keyButton(button: HTMLElement): void {
    const chrome = this.chrome
    const on = chrome && this.endedProvider() === null ? activeProvider(chrome.options, this.chart.getSymbol()?.provider, Date.now()) : null
    const w = keyWords()
    const label = !on ? w.providerConnect : on.user ? fill(w.providerAs, { provider: on.provider.name, user: on.user }) : on.provider.name
    const shows = on ? on.provider.id : ''
    if (button.dataset.shows !== shows) {
      button.innerHTML = on ? providerIcon(on.provider) : ICONS.key
      button.dataset.shows = shows
    }
    button.setAttribute('aria-label', label)
    button.title = label
  }

  /** The time frame button: the period written short, its full name for screen readers. */
  private periodButton(button: HTMLElement, w: ReturnType<typeof words>): void {
    const period = this.chart.getPeriod()
    const offered = period ? this.settings?.periods.find((entry) => samePeriod(period, entry)) : undefined
    const shown = offered ?? period
    const text = shown ? periodLabel(shown) : '–'
    const name = shown ? `${w.periods}: ${periodName(shown, w)}` : w.periods
    const strong = button.querySelector('strong')
    if (strong && strong.textContent !== text) strong.textContent = text
    button.setAttribute('aria-label', name)
    button.title = w.periods
  }

  /** The chart type button: the type's icon, its name for screen readers and as its tooltip. */
  private typeButton(button: HTMLElement, w: ReturnType<typeof words>): void {
    const type = this.chartType()
    if (button.dataset.type !== type) {
      button.dataset.type = type
      button.innerHTML = chartTypeIcon(type)
    }
    button.setAttribute('aria-label', `${w.chartTypeMenu}: ${chartTypeName(w, type)}`)
    button.title = chartTypeName(w, type)
  }

  /** The market: its logo (when it has one) and ticker; its name is the tooltip. */
  private symbolItem(element: HTMLElement): void {
    const symbol = this.chart.getSymbol()
    const logo = symbol && typeof symbol.logo === 'string' && /^(https?:|data:image\/|\/|\.)/.test(symbol.logo)
      ? `<img class="candl-topbar-logo" src="${escapeHtml(symbol.logo)}" alt="" width="20" height="20" referrerpolicy="no-referrer">` : ''
    // No market yet, with the search on: the button says what it does.
    const searching = !symbol && element.tagName === 'BUTTON' && !this.settings?.onSymbolClick
    const shown = symbol ? `${logo}<strong>${escapeHtml(symbol.ticker)}</strong>` : searching ? `${ICONS.search}<strong>${escapeHtml(words().symbolSearch)}</strong>` : ''
    if (element.dataset.shows !== shown) {
      element.dataset.shows = shown
      element.innerHTML = shown
    }
    const name = symbol?.name && symbol.name !== symbol.ticker ? symbol.name : ''
    if (name) element.title = name
    else element.removeAttribute('title')
    element.hidden = !symbol && !searching
  }

  private chartType(): ChartType {
    return this.chart.getStyles().candle.type
  }

  private closeDrops(except?: DropMenu): void {
    for (const drop of this.drops()) if (drop !== except) drop.close(false)
  }

  /** The full screen button: what a press does now (enter or leave). */
  private fullscreenButton(): void {
    const button = this.button('fullscreen')
    if (!button) return
    const on = this.isFullscreen()
    const w = words()
    const name = on ? w.exitFullscreen : w.fullscreen
    if (button.dataset.on !== String(on)) {
      button.dataset.on = String(on)
      button.innerHTML = on ? ICONS.minimize : ICONS.maximize
    }
    button.setAttribute('aria-label', name)
    button.title = name
  }

  private isFullscreen(): boolean {
    return document.fullscreenElement === this.screen()
  }

  /** What full screen shows: the chart's container, or the whole workspace it is in. */
  private screen(): HTMLElement {
    return this.container.closest<HTMLElement>('.candl-ws') ?? this.container
  }

  /** Open or close a drop-down; the others close. */
  private toggleDrop(drop: DropMenu): void {
    if (!drop.isOpen()) {
      this.closeDrops(drop)
      this.menu()?.close(false)
    }
    drop.toggle()
  }

  private drop(item: Drop): DropMenu {
    const made = item === 'periods' ? this.periodMenu : item === 'chartType' ? this.typeMenu : this.shotMenu
    if (made) return made
    const top = (): number => this.element.offsetHeight
    const anchor = (): HTMLElement | null => this.button(item)
    const openChange = (open: boolean): void => this.button(item)?.setAttribute('aria-expanded', String(open))
    const theme = this.chart.getTheme()
    if (item === 'screenshot') {
      return this.shotMenu = new DropMenu(this.container, 'candl-pop-shot', anchor, top, {
        render: () => {
          const w = words()
          const choice = (key: string, icon: string, label: string): string =>
            `<button type="button" class="candl-pop-choice" role="menuitem" tabindex="-1" data-shot="${key}" data-key="${key}">${icon}<span>${escapeHtml(label)}</span></button>`
          return `<div class="candl-pop-heading" role="presentation">${escapeHtml(w.screenshot)}</div><div role="menu" aria-label="${escapeHtml(w.screenshot)}">`
            + choice('download', ICONS.download, w.screenshotDownload) + choice('copy', ICONS.copy, w.screenshotCopy) + choice('open', ICONS.open, w.screenshotOpen) + '</div>'
        },
        press: (button) => {
          const action = button.dataset.shot
          if (action === 'download') this.download()
          else if (action === 'copy') void this.copy()
          else if (action === 'open') this.openPicture()
          return !!action
        },
        openChange,
      }, theme, this.colors)
    }
    if (item === 'chartType') {
      return this.typeMenu = new DropMenu(this.container, 'candl-pop-types', anchor, top, {
        render: () => this.typeMarkup(),
        press: (button) => {
          const type = button.dataset.type as ChartType | undefined
          if (type && type !== this.chartType()) this.chart.setStyles({ candle: { type } })
          return !!type
        },
        openChange,
      }, theme, this.colors)
    }
    const menu: DropMenu = this.periodMenu = new DropMenu(this.container, 'candl-pop-periods', anchor, top, {
      render: () => this.periodMarkup(),
      press: (button) => {
        const settings = this.settings
        if (!settings) return false
        if (button.dataset.section) {
          const section = button.dataset.section as Section
          if (!this.folded.delete(section)) this.folded.add(section)
          menu.render()
          return false
        }
        if (button.dataset.add !== undefined) return this.addCustom()
        const offered = settings.periods[Number(button.dataset.period)]
        if (offered && !samePeriod(this.chart.getPeriod(), offered)) this.chart.setPeriod({ span: offered.span, type: offered.type })
        return !!offered
      },
      enter: () => {
        if (this.addCustom()) menu.close()
      },
      openChange,
    }, theme, this.colors)
    return menu
  }

  /** The custom row's period: set it, and list it for this chart. False (the number marked) when it isn't one. */
  private addCustom(): boolean {
    const root = this.periodMenu?.element
    const input = root?.querySelector<HTMLInputElement>('input[data-key="count"]')
    const unit = root?.querySelector<HTMLSelectElement>('select[data-key="unit"]')
    if (!input || !unit) return false
    const typed = customPeriod(input.value, unit.value, this.customUnits())
    input.setAttribute('aria-invalid', String(!typed))
    if (!typed) {
      input.focus()
      return false
    }
    // A listed period as long as the one typed (60 minutes, 1 hour) is that one.
    const periods = this.settings?.periods ?? []
    const listed = periods.find((entry) => samePeriod(typed, entry)) ?? periods.find((entry) => sameLength(typed, entry))
    const period = listed ? { span: listed.span, type: listed.type } : typed
    if (!this.settings?.periods.some((entry) => samePeriod(period, entry))) this.addPeriod(period)
    if (!samePeriod(this.chart.getPeriod(), period)) this.chart.setPeriod(period)
    return true
  }

  /** The custom row's units: topBar.customPeriodUnits as given to init, else all of them. */
  private customUnits(): ReturnType<typeof customUnits> {
    const given = this.chrome?.options.topBar
    return customUnits(typeof given === 'object' && given !== null ? given.customPeriodUnits : undefined)
  }

  private periodMarkup(): string {
    const settings = this.settings
    if (!settings) return ''
    const w = words()
    const current = this.chart.getPeriod()
    const sections = periodSections(settings.periods).map(({ section, entries }) => {
      const open = !this.folded.has(section)
      const title = escapeHtml(unitWord(w, section, true))
      return `<div class="candl-pop-section${open ? '' : ' is-folded'}" role="group" aria-label="${title}">`
        + `<button type="button" class="candl-pop-toggle" role="menuitem" tabindex="-1" data-section="${section}" data-key="s-${section}" aria-expanded="${open}"><span>${title}</span>${CHEVRON}</button>`
        + `<div class="candl-pop-list">${entries.map(({ period, at }) => {
          const on = samePeriod(current, period)
          return `<button type="button" class="candl-pop-choice" role="menuitemradio" tabindex="-1" aria-checked="${on}" data-period="${at}" data-key="p-${period.span}${period.type}">${escapeHtml(periodName(period, w))}</button>`
        }).join('')}</div></div>`
    }).join('')
    const custom = settings.customPeriod
      ? `<div class="candl-pop-custom" role="group" aria-label="${escapeHtml(w.periodCustom)}">`
        + `<input type="number" min="1" max="${CUSTOM_MAX}" step="1" inputmode="numeric" placeholder="45" data-key="count" aria-label="${escapeHtml(w.periodCount)}">`
        + `<select data-key="unit" aria-label="${escapeHtml(w.periodUnit)}">${this.customUnits().map((unit) =>
          `<option value="${unit}">${escapeHtml(unit === 'minute' ? w.periodMin : unitWord(w, unit, false))}</option>`).join('')}</select>`
        + `<button type="button" data-add data-key="add">${escapeHtml(w.periodAdd)}</button></div>`
      : ''
    return `<div role="menu" aria-label="${escapeHtml(w.periods)}">${sections}</div>${custom}`
  }

  private typeMarkup(): string {
    const w = words()
    const current = this.chartType()
    const groups = CHART_TYPE_GROUPS.map(({ group, types }) => `<div class="candl-pop-section" role="group" aria-label="${escapeHtml(w[group])}"><div class="candl-pop-heading" role="presentation">${escapeHtml(w[group])}</div>`
      + types.map((type) => `<button type="button" class="candl-pop-choice" role="menuitemradio" tabindex="-1" aria-checked="${type === current}" data-type="${type}" data-key="t-${type}">${chartTypeIcon(type)}<span>${escapeHtml(chartTypeName(w, type))}</span></button>`).join('')
      + '</div>').join('')
    return `<div role="menu" aria-label="${escapeHtml(w.chartTypeMenu)}">${groups}</div>`
  }

  private onClick(event: MouseEvent): void {
    const button = (event.target as Element).closest<HTMLButtonElement>('button')
    const settings = this.settings
    if (!button || !settings) return
    if (button.dataset.ended !== undefined) {
      this.closeDrops()
      this.openKey()
      return
    }
    if (button.dataset.custom !== undefined) {
      const item = settings.items[Number(button.dataset.custom)] as CustomButton<MainButtonContext> | undefined
      try {
        item?.onClick({ chart: this.chart })
      } catch (error) {
        console.error('[candl-charts] a top bar button threw', error)
      }
      return
    }
    switch (button.dataset.item) {
      case 'symbol':
        if (!settings.onSymbolClick) {
          this.closeDrops()
          this.openSearch()
          break
        }
        try {
          settings.onSymbolClick({ chart: this.chart })
        } catch (error) {
          console.error('[candl-charts] topBar onSymbolClick threw', error)
        }
        break
      case 'periods':
      case 'chartType':
      case 'screenshot':
        this.toggleDrop(this.drop(button.dataset.item))
        break
      case 'indicators':
        this.closeDrops()
        this.toggleMenu()
        break
      case 'apiProviderKey':
        this.closeDrops()
        this.toggleKey()
        break
      case 'fullscreen':
        if (this.isFullscreen()) void document.exitFullscreen?.()
        else void this.screen().requestFullscreen?.().catch((error: unknown) => console.warn('[candl-charts] full screen was refused', error))
        break
      case 'layout':
      case 'desktops':
        this.closeDrops()
        if (this.chrome?.host.frame) this.chrome.host.frame.press(button.dataset.item, button)
        else this.toWorkspace(button.dataset.item, button)
        break
      case 'theme':
        this.chart.setTheme(this.chart.getTheme() === 'dark' ? 'light' : 'dark')
        // The icon shows the theme a press goes to.
        this.render()
        this.button('theme')?.focus()
        break
    }
  }

  /** The adapters' part: the search and the picker it may open, and the sessions that ended (the prompt by the key button). */
  private watchAdapters(): void {
    const chrome = this.chrome
    if (!chrome?.options.adapters?.length || this.adapters) return
    // A letter or digit typed on the chart opens its symbol search (symbolSearch.typeToOpen: false turns it off).
    const search = chrome.options.symbolSearch
    if (!this.typing && searchOn(chrome.options) && (typeof search !== 'object' || search.typeToOpen !== false)) {
      this.typing = true
      this.cleanups.push(watchTyping(chrome, (take) => this.openSearch(take)))
    }
    // A login, logout or saved key (here, on another chart or in another tab): the key button shows it.
    if (!this.keyWatch) {
      this.keyWatch = true
      this.cleanups.push(chrome.host.events.on('apiProviderKeyChange', () => {
        const key = this.button('apiProviderKey')
        if (key && !this.gone) this.keyButton(key)
      }))
    }
    void chrome.part('adapters', () => import('../adapters/runtime')).then((feature) => {
      if (!feature || this.gone || chrome.host.disposed() || this.adapters) return
      const runtime = feature.runtimeOf(chrome)
      this.adapters = runtime
      if (searchOn(chrome.options)) runtime.openSearch = () => this.openSearch()
      if (keyOn(chrome.options)) runtime.openKey = () => this.openKey()
      runtime.refresh()
      this.cleanups.push(runtime.expiry.onChange(() => {
        if (!this.gone) this.render()
      }), () => {
        runtime.openSearch = null
        runtime.openKey = null
      })
      if (this.endedProvider() !== null) this.render()
    })
  }

  /** The chart's provider when its session ended and it hasn't logged in again; null otherwise. */
  private endedProvider(): string | null {
    const id = this.chart.getSymbol()?.provider
    return typeof id === 'string' && this.adapters?.expiry.ended().has(id) ? id : null
  }

  /** The symbol search over the chart: its chunk fetched the first time. */
  private openSearch(take: () => string = () => ''): void {
    const chrome = this.chrome
    if (!chrome) return
    void chrome.part('symbolSearch', () => import('../ui/symbol-search/symbol-search')).then((feature) => {
      const seed = take()
      if (!feature || this.gone || chrome.host.disposed()) return
      this.menu()?.close(false)
      this.picker?.close(false)
      this.closeDrops()
      feature.openSymbolSearch(chrome, this.button('apiProviderKey') ? () => this.openKey() : null, seed)
    })
  }

  /** The layout or desktops button on a chart of its own: the chart turns into a workspace (its chunk fetched now),
   *  this chart as chart 1, and that menu opens there. */
  private toWorkspace(name: 'layout' | 'desktops', button: HTMLElement): void {
    button.setAttribute('aria-busy', 'true')
    void import('../../workspace/from-chart').then(({ workspaceFromChart }) => workspaceFromChart(this.chart, { menu: name })).catch((error: unknown) => {
      console.warn('[candl-charts] the workspace failed to load', error)
      button.removeAttribute('aria-busy')
    })
  }

  /** The API_PROVIDER_KEY picker, open. */
  private openKey(): void {
    if (this.picker?.isOpen()) return
    this.toggleKey()
  }

  /** The API_PROVIDER_KEY picker under its button: fetched the first time, then opened or closed. */
  private toggleKey(): void {
    const chrome = this.chrome
    if (this.picker) {
      this.picker.toggle()
      return
    }
    if (!chrome) return
    void chrome.part('providerPicker', () => import('../ui/provider-picker')).then((feature) => {
      if (!feature || this.gone || chrome.host.disposed()) return
      this.picker ??= new feature.ProviderPicker(chrome, () => this.button('apiProviderKey'), (open) => this.button('apiProviderKey')?.setAttribute('aria-expanded', String(open)))
      this.picker.open()
    })
  }

  /** The chart as a PNG file, named after its symbol and period. */
  private download(): void {
    const url = this.chart.toImage()
    if (!url) return
    const period = this.chart.getPeriod()
    const name = [this.chart.getSymbol()?.ticker ?? 'chart', period ? periodLabel(period) : ''].filter(Boolean).join('-').replace(/[^\w.-]+/g, '_')
    const link = document.createElement('a')
    link.href = url
    link.download = `${name}.png`
    link.click()
  }

  /** The chart as a PNG on the clipboard, where the page may write one. */
  private async copy(): Promise<void> {
    try {
      const blob = await (await fetch(this.chart.toImage())).blob()
      await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })])
    } catch (error) {
      console.warn('[candl-charts] the picture could not be copied', error)
    }
  }

  /** The chart as a picture in a new tab. */
  private openPicture(): void {
    const url = this.chart.toImage()
    const page = url ? window.open('', '_blank') : null
    if (!page) return
    page.opener = null
    page.document.title = this.chart.getSymbol()?.ticker ?? 'Chart'
    const image = page.document.createElement('img')
    image.src = url
    image.alt = page.document.title
    page.document.body.style.margin = '0'
    page.document.body.appendChild(image)
  }

  /** Left and right (Home, End) move along the bar's buttons; down opens a menu's button. */
  private onKey(event: KeyboardEvent): void {
    event.stopPropagation()
    const buttons = [...this.element.querySelectorAll<HTMLElement>('button')]
    const at = buttons.indexOf(document.activeElement as HTMLElement)
    if (at < 0) return
    if (event.key === 'ArrowDown' && buttons[at].getAttribute('aria-haspopup') === 'menu') {
      event.preventDefault()
      const item = buttons[at].dataset.item
      if (item === 'layout' || item === 'desktops') {
        if (buttons[at].getAttribute('aria-expanded') !== 'true') buttons[at].click()
        return
      }
      const drop = this.drop(item as Drop)
      if (!drop.isOpen()) this.toggleDrop(drop)
      return
    }
    const next = event.key === 'ArrowRight' ? at + 1 : event.key === 'ArrowLeft' ? at - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : null
    if (next === null) return
    event.preventDefault()
    buttons[(next + buttons.length) % buttons.length].focus()
  }
}
