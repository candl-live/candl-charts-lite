import type { ChartColors } from '../../chart/themes'
import { onLocaleChange } from '../../core/locale'
import { uiWords as words } from './words'
import type { Chart } from '../chart'
import type { CustomButton, MainButtonContext } from '../controls'
import { escapeHtml, iconMarkup } from '../html'
import type { TopBarPeriod, TopBarSettings } from '../top-bar-options'
import type { Period } from '../types'
import type { IndicatorMenu } from './indicator-menu'
import { usableItems, usablePeriods } from './items'
import { ensureStyle, ICONS, paint } from './style'

const UNITS: Record<Period['type'], string> = { second: 's', minute: 'm', hour: 'h', day: 'D', week: 'W', month: 'M', year: 'Y' }

/** What a period's button says: its label, or e.g. '15m', '4h', '1D'. */
export function periodLabel(period: TopBarPeriod): string {
  return period.label ?? `${period.span}${UNITS[period.type]}`
}

const samePeriod = (a: Period | null, b: Period): boolean => a !== null && a.span === b.span && a.type === b.type

/**
 * The bar along the top of the chart: its items in the order given (the
 * period buttons, the indicator menu's button, the light/dark switch, the
 * picture download and buttons of your own). Arrow keys move along it.
 */
export class TopBar {
  readonly element: HTMLDivElement
  private settings: TopBarSettings | null = null
  private readonly cleanups: Array<() => void> = []

  constructor(container: HTMLElement, private readonly chart: Chart, private readonly menu: () => IndicatorMenu | null, theme: 'light' | 'dark', colors: ChartColors) {
    ensureStyle()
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
    this.cleanups.push(onLocaleChange(() => this.render()))
    const menuNow = menu()
    if (menuNow) {
      menuNow.anchor = () => this.element.querySelector<HTMLElement>('[data-item="indicators"]')
      menuNow.onOpenChange = (open) => this.element.querySelector('[data-item="indicators"]')?.setAttribute('aria-expanded', String(open))
    }
  }

  update(settings: TopBarSettings): void {
    this.settings = { show: settings.show, items: usableItems(settings.items), periods: usablePeriods(settings.periods) }
    this.render()
  }

  /** The period or the theme changed: light the right buttons, in the chart's colours. */
  sync(theme: 'light' | 'dark', colors: ChartColors): void {
    paint(this.element, theme, colors)
    const period = this.chart.getPeriod()
    for (const button of this.element.querySelectorAll<HTMLElement>('[data-period]')) {
      const offered = this.settings?.periods[Number(button.dataset.period)]
      button.setAttribute('aria-pressed', String(!!offered && samePeriod(period, offered)))
    }
    this.element.querySelector('[data-item="theme"]')?.setAttribute('aria-checked', String(this.chart.getTheme() === 'dark'))
  }

  destroy(): void {
    for (const cleanup of this.cleanups.splice(0)) cleanup()
    const menu = this.menu()
    if (menu) {
      menu.anchor = null
      menu.onOpenChange = null
    }
    this.element.remove()
  }

  private render(): void {
    const settings = this.settings
    if (!settings) return
    const w = words()
    this.element.setAttribute('aria-label', w.topBar)
    const period = this.chart.getPeriod()
    const dark = this.chart.getTheme() === 'dark'
    const open = this.menu()?.isOpen() ?? false
    const parts = settings.items.map((item, index) => {
      if (typeof item !== 'string') {
        const title = escapeHtml(item.title)
        return `<button type="button" data-custom="${index}" aria-label="${title}" title="${title}">${iconMarkup(item.icon, item)}</button>`
      }
      switch (item) {
        case 'periods':
          return `<div class="candl-topbar-group" role="group" aria-label="${escapeHtml(w.periods)}">${settings.periods.map((offered, at) =>
            `<button type="button" data-period="${at}" aria-pressed="${samePeriod(period, offered)}">${escapeHtml(periodLabel(offered))}</button>`).join('')}</div><span class="candl-topbar-sep"></span>`
        case 'indicators':
          return `<button type="button" data-item="indicators" aria-haspopup="dialog" aria-expanded="${open}">${ICONS.indicators}<span>${escapeHtml(w.indicators)}</span></button>`
        case 'theme':
          return `<button type="button" data-item="theme" role="switch" aria-checked="${dark}" aria-label="${escapeHtml(w.darkTheme)}" title="${escapeHtml(w.darkTheme)}">${dark ? ICONS.sun : ICONS.moon}</button>`
        case 'screenshot':
          return `<button type="button" data-item="screenshot" aria-label="${escapeHtml(w.screenshot)}" title="${escapeHtml(w.screenshot)}">${ICONS.camera}</button>`
        default:
          return '<span class="candl-topbar-spacer"></span>'
      }
    })
    this.element.innerHTML = parts.join('')
  }

  private onClick(event: MouseEvent): void {
    const button = (event.target as Element).closest<HTMLButtonElement>('button')
    const settings = this.settings
    if (!button || !settings) return
    if (button.dataset.period !== undefined) {
      const offered = settings.periods[Number(button.dataset.period)]
      if (offered && !samePeriod(this.chart.getPeriod(), offered)) this.chart.setPeriod({ span: offered.span, type: offered.type })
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
      case 'indicators':
        this.menu()?.toggle()
        break
      case 'theme':
        this.chart.setTheme(this.chart.getTheme() === 'dark' ? 'light' : 'dark')
        // The icon shows the theme a press goes to.
        this.render()
        this.element.querySelector<HTMLElement>('[data-item="theme"]')?.focus()
        break
      case 'screenshot':
        this.download()
        break
    }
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

  /** Left and right (Home, End) move along the bar's buttons. */
  private onKey(event: KeyboardEvent): void {
    event.stopPropagation()
    const buttons = [...this.element.querySelectorAll<HTMLElement>('button')]
    const at = buttons.indexOf(document.activeElement as HTMLElement)
    if (at < 0) return
    const next = event.key === 'ArrowRight' ? at + 1 : event.key === 'ArrowLeft' ? at - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : null
    if (next === null) return
    event.preventDefault()
    buttons[(next + buttons.length) % buttons.length].focus()
  }
}
