// The right-click menus' items, candl.live's for what the package has: the chart's, the price
// axis's, a drawing's and an indicator's. The bar over a selection opens the same ones from its More.
import type { ChartChrome } from '../chrome'
import type { MenuEntry } from './menu'

/** A drawing's menu (it is selected first). */
export function drawingMenuEntries(_chrome: ChartChrome, _id: string): MenuEntry[] {
  return []
}

/** An indicator's menu: Move to, Show/Hide, Settings…, Remove. */
export function indicatorMenuEntries(_chrome: ChartChrome, _id: string): MenuEntry[] {
  return []
}
