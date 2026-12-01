import type { CustomButton, MainButtonContext } from '../controls'
import { isIcon } from '../html'
import { isPeriod } from '../period'
import type { TopBarItem, TopBarPeriod } from '../top-bar-options'

export const TOP_BAR_ITEMS: readonly TopBarItem[] = ['symbol', 'periods', 'chartType', 'indicators', 'theme', 'screenshot', 'fullscreen', 'spacer', 'apiProviderKey', 'layout', 'desktops']

type Item = TopBarItem | CustomButton<MainButtonContext>

const warn = (message: string): void => console.warn(`[candl-charts] topBar: ${message}`)

/** The items the bar can show, in order: a name it doesn't know, or a button of your own without an icon, title and onClick, is left out with a warning. */
export function usableItems(items: readonly unknown[]): Item[] {
  const out: Item[] = []
  for (const item of items) {
    if (typeof item === 'string') {
      if (TOP_BAR_ITEMS.includes(item as TopBarItem)) out.push(item as TopBarItem)
      else warn(`no item is called "${item}"; they are: ${TOP_BAR_ITEMS.join(', ')}`)
    } else if (item && typeof item === 'object' && typeof (item as Item & object).onClick === 'function'
      && typeof (item as CustomButton<MainButtonContext>).title === 'string' && isIcon((item as CustomButton<MainButtonContext>).icon)) {
      out.push(item as CustomButton<MainButtonContext>)
    } else {
      warn('a button of your own needs an icon (SVG markup or an element), a title and an onClick function')
    }
  }
  return out
}

/** The periods the bar can offer: anything that isn't a period is left out, with a warning. */
export function usablePeriods(periods: readonly unknown[]): TopBarPeriod[] {
  const out: TopBarPeriod[] = []
  for (const period of periods) {
    if (!isPeriod(period)) warn(`${JSON.stringify(period)} is not a period, e.g. { span: 1, type: 'day' }`)
    else {
      const label = (period as TopBarPeriod).label
      out.push({ span: period.span, type: period.type, ...(typeof label === 'string' ? { label } : {}) })
    }
  }
  return out
}

/** The items with the layout button before the picture's and the desktops button before full screen (at the end
 *  without them), as a workspace puts them, unless the items place them. */
export function withWorkspaceItems<T>(items: readonly (T | TopBarItem)[]): Array<T | TopBarItem> {
  const out = [...items]
  for (const [item, before] of [['layout', 'screenshot'], ['desktops', 'fullscreen']] as const) {
    if (out.includes(item)) continue
    const at = out.indexOf(before)
    out.splice(at < 0 ? out.length : at, 0, item)
  }
  return out
}

/** The items with the API_PROVIDER_KEY picker: where they place it, else right after the market (after the spacer,
 *  or at the end, without one); none when it's off. */
export function withKeyItem<T>(items: readonly (T | TopBarItem)[], on: boolean): Array<T | TopBarItem> {
  if (!on) return items.filter((item) => item !== 'apiProviderKey')
  if (items.includes('apiProviderKey')) return [...items]
  const at = items.indexOf('symbol') + 1 || items.indexOf('spacer') + 1 || items.length
  return [...items.slice(0, at), 'apiProviderKey', ...items.slice(at)]
}
