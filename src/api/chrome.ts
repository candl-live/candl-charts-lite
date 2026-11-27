import type { ChartColors } from '../chart/themes'
import type { ChartEvents } from './events'
import { DEFAULT_LOGO, resolveLogo, type LogoOptions, type LogoSettings } from './logo'
import { TOOLBAR_WIDTH } from './toolbar-width'
import { defaultTopBar, resolveTopBar, TOP_BAR_HEIGHT, type IndicatorMenuOptions, type TopBarOptions, type TopBarSettings } from './top-bar-options'
import type { ChartTheme } from './types'

type Instance<T extends abstract new (...args: never) => unknown> = InstanceType<T>
/** The top bar and the indicator menu, as their own chunk brings them. */
type ChromeUi = Instance<typeof import('./top-bar-feature')['ChromeUi']>
type ChartLogo = Instance<typeof import('./logo-feature')['ChartLogo']>

/** What the chart hands the room-keeping, the top bar's chunk and the logo's. */
export interface ChromeHost {
  /** The chart itself: the bar and the menu work through its public methods. */
  chart: import('./chart').Chart
  container: HTMLElement
  /** The box the chart draws in. */
  host: HTMLElement
  surface: import('../surface/chart-surface').ChartSurface
  cleared: Promise<boolean>
  events: ChartEvents
  disposed(): boolean
  theme(): ChartTheme
  colors(): ChartColors
  /** The drawing sidebar's element, once it is there. */
  sidebar(): HTMLElement | null
  /** The chart's box moved: redraw at its size and place the buttons again. */
  relayout(): void
}

/**
 * Keeps the room round the chart (the top bar above, the drawing sidebar left)
 * and brings in the top bar and the indicator menu (when one of them is asked
 * for) and the logo each fetched when first needed.
 */
export class ChartChrome {
  settings: TopBarSettings = defaultTopBar()
  readonly menuOptions: IndicatorMenuOptions
  /** openIndicatorMenu was called before the chunk arrived. */
  openPending = false
  private sidebarRoom: boolean
  private ui: ChromeUi | null = null
  private loaded: Promise<boolean> | null = null
  private logoSettings: LogoSettings
  private logo: ChartLogo | null = null
  private logoLoad: Promise<boolean> | null = null

  constructor(readonly host: ChromeHost, topBar: boolean | TopBarOptions | undefined, menu: IndicatorMenuOptions | undefined, sidebar: boolean, logo: LogoOptions | undefined) {
    this.menuOptions = menu ?? {}
    this.sidebarRoom = sidebar
    this.settings = resolveTopBar(this.settings, topBar)
    this.logoSettings = resolveLogo({ ...DEFAULT_LOGO }, logo)
    this.place()
    this.sync()
    if (this.settings.show) void this.load()
  }

  /** Resolves once the parts asked for have loaded: false when one failed. */
  ready(): Promise<boolean> {
    return Promise.all([this.loaded, this.logoLoad]).then((parts) => !parts.includes(false))
  }

  getTopBar(): TopBarSettings {
    return { show: this.settings.show, items: [...this.settings.items], periods: this.settings.periods.map((period) => ({ ...period })) }
  }

  setTopBar(options: boolean | TopBarOptions): void {
    this.settings = resolveTopBar(this.settings, options)
    this.place()
    if (this.ui) this.ui.update()
    else if (this.settings.show) void this.load()
  }

  openMenu(): void {
    if (this.ui) this.ui.open()
    else {
      this.openPending = true
      void this.load()
    }
  }

  closeMenu(): void {
    this.openPending = false
    this.ui?.close()
  }

  getLogo(): LogoSettings {
    return { ...this.logoSettings }
  }

  setLogo(options: LogoOptions): void {
    this.logoSettings = resolveLogo(this.logoSettings, options)
    this.sync()
  }

  placeLogo(): void {
    this.logo?.place()
  }

  /** A picture of the chart with the logo on it, when it shows. */
  picture(canvas: HTMLCanvasElement): HTMLCanvasElement {
    return this.logo ? this.logo.picture(canvas, this.host.theme(), this.host.colors().text) : canvas
  }

  /** The period, the theme or the styles changed: the bar, the menu and the logo follow. */
  sync(): void {
    this.ui?.sync()
    const { host } = this
    if (this.logo) this.logo.update(this.logoSettings, host.theme(), host.colors().text)
    else if (this.logoSettings.show) {
      this.logoLoad ??= this.fetch(() => import('./logo-feature'), 'logo', (feature) => {
        this.logo = new feature.ChartLogo(host.host, host.surface)
        this.sync()
      }, () => {
        this.logoLoad = null
      })
    }
  }

  /** Room for the drawing sidebar: kept while it loads and shows, given back when there is none. */
  setSidebarRoom(on: boolean): void {
    this.sidebarRoom = on
    this.place()
  }

  destroy(): void {
    this.logo?.destroy()
    this.ui?.destroy()
    this.ui = this.logo = null
  }

  /** The chart's box: below the top bar, right of the sidebar (which starts below the bar). */
  place(): void {
    const top = `${this.settings.show ? TOP_BAR_HEIGHT : 0}px`
    const left = `${this.sidebarRoom ? TOOLBAR_WIDTH : 0}px`
    const sidebar = this.host.sidebar()
    if (sidebar) sidebar.style.top = top
    const style = this.host.host.style
    if (style.top === top && style.left === left) return
    style.top = top
    style.left = left
    this.host.relayout()
  }

  private load(): Promise<boolean> {
    this.loaded ??= this.fetch(() => import('./top-bar-feature'), 'topBar', (feature) => {
      this.ui = new feature.ChromeUi(this)
    }, () => {
      this.loaded = null
      // No bar came: the chart takes back the room it kept for it.
      this.settings = { ...this.settings, show: false }
      this.place()
    })
    return this.loaded
  }

  /** A chunk: `use` takes it; when it fails, a warning, `undo`, the error event, and the next call tries again. */
  private fetch<T>(load: () => Promise<T>, chunk: 'topBar' | 'logo', use: (feature: T) => void, undo: () => void): Promise<boolean> {
    const { host } = this
    return host.cleared.then((ok) => ok && load().then((feature) => {
      if (host.disposed()) return false
      use(feature)
      return true
    }, (error: unknown) => {
      console.warn(`[candl-charts] the ${chunk} chunk failed to load`, error)
      if (host.disposed()) return false
      undo()
      host.events.emit('error', { phase: 'chunk', chunk, error })
      return false
    }))
  }
}
