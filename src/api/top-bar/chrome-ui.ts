import type { ChartChrome } from '../chrome'
import { TOP_BAR_HEIGHT } from '../top-bar-options'
import { IndicatorMenu } from './indicator-menu'
import { TopBar } from './top-bar'

/** The top bar and the indicator menu on one chart, kept as its chrome says. */
export class ChromeUi {
  private readonly menu: IndicatorMenu
  private bar: TopBar | null = null

  constructor(private readonly chrome: ChartChrome) {
    const { chart, container } = chrome.host
    this.menu = new IndicatorMenu(container, chart, chrome.menuOptions, chrome.host.theme(), chrome.host.colors(), () => (chrome.settings.show ? TOP_BAR_HEIGHT : 0))
    this.update()
  }

  /** The bar's settings, the menu's options or a call to open it changed. */
  update(): void {
    const { chrome } = this
    const { host } = chrome
    if (chrome.settings.show) {
      this.bar ??= new TopBar(host.container, host.chart, () => this.menu, host.theme(), host.colors())
      this.bar.update(chrome.settings)
    } else {
      this.bar?.destroy()
      this.bar = null
    }
    if (chrome.openPending) {
      chrome.openPending = false
      this.menu.open()
    }
  }

  open(): void {
    this.menu.open()
  }

  close(): void {
    this.menu.close()
  }

  /** The period, the theme or the styles changed. */
  sync(): void {
    const { host } = this.chrome
    const theme = host.theme()
    const colors = host.colors()
    this.bar?.sync(theme, colors)
    this.menu.setTheme(theme, colors)
  }

  destroy(): void {
    this.bar?.destroy()
    this.menu.destroy()
    this.bar = null
  }
}
