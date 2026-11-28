import type { ChartChrome } from '../chrome'
import { TOP_BAR_HEIGHT } from '../top-bar-options'
import type { IndicatorMenu } from './indicator-menu'
import { TopBar } from './top-bar'

/** The top bar and the indicator menu on one chart, kept as its chrome says. The menu is its own chunk, fetched when first opened. */
export class ChromeUi {
  private menu: IndicatorMenu | null = null
  private menuLoad: Promise<IndicatorMenu | null> | null = null
  private bar: TopBar | null = null
  private gone = false

  constructor(private readonly chrome: ChartChrome) {
    this.update()
  }

  /** The bar's settings, the menu's options or a call to open it changed. */
  update(): void {
    const { chrome } = this
    const { host } = chrome
    if (chrome.settings.show) {
      this.bar ??= new TopBar(host.container, host.chart, () => this.menu, () => this.withMenu((menu) => menu.toggle()), host.theme(), host.colors(), (period) => {
        // A period of your own, from the custom row: listed for this chart from now on.
        chrome.settings = { ...chrome.settings, periods: [...chrome.settings.periods, period] }
        this.bar?.update(chrome.settings)
      }, chrome)
      this.bar.update(chrome.settings)
    } else {
      this.bar?.destroy()
      this.bar = null
    }
    if (chrome.openPending) {
      const script = chrome.scriptPending
      chrome.openPending = false
      chrome.scriptPending = null
      if (script) this.openScript(script)
      else this.open()
    }
  }

  open(): void {
    this.withMenu((menu) => menu.open())
  }

  /** The menu on its Custom tab, its editor on indicator `id`'s code. */
  openScript(id: string): void {
    this.withMenu((menu) => menu.openScript(id))
  }

  close(): void {
    this.menu?.close()
  }

  /** The period, the theme or the styles changed. */
  sync(): void {
    const { host } = this.chrome
    const theme = host.theme()
    const colors = host.colors()
    this.bar?.sync(theme, colors)
    this.menu?.setTheme(theme, colors)
  }

  destroy(): void {
    this.gone = true
    this.bar?.destroy()
    this.menu?.destroy()
    this.bar = this.menu = null
  }

  /** The indicator menu, fetched and made the first time: then `use` it. A failure warns, says so in an error event, and the next try fetches again. */
  private withMenu(use: (menu: IndicatorMenu) => void): void {
    if (this.menu) {
      use(this.menu)
      return
    }
    const { host, menuOptions } = this.chrome
    this.menuLoad ??= import('./indicator-menu').then(({ IndicatorMenu }) => {
      if (this.gone || host.disposed()) return null
      this.menu = new IndicatorMenu(host.container, host.chart, menuOptions, host.theme(), host.colors(), () => (this.chrome.settings.show ? TOP_BAR_HEIGHT : 0), this.chrome)
      this.bar?.attachMenu()
      return this.menu
    }, (error: unknown) => {
      console.warn('[candl-charts] the indicatorMenu chunk failed to load', error)
      this.menuLoad = null
      if (!host.disposed()) host.events.emit('error', { phase: 'chunk', chunk: 'indicatorMenu', error })
      return null
    })
    void this.menuLoad.then((menu) => {
      if (menu) use(menu)
    })
  }
}
