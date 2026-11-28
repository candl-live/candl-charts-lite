// The right-click menus. A chart loads this on its first right-click.
import { formatPrice } from '../../chart/scales'
import type { ChartChrome } from '../chrome'
import { paint } from '../ui-tokens'
import { openContextMenu, type MenuEntry } from './menu'
import { chartMenuEntries, drawingMenuEntries, indicatorMenuEntries, menuOptions, priceAxisEntries, withoutExcluded } from './menu-entries'
import { ROW } from '../../surface/layers/legend-row'
import { ui } from './words'


/**
 * What was right-clicked, as candl.live picks it: a drawing being placed is let go; the time axis
 * has no menu; the price axis has its own; then an indicator's legend row, a drawing (picked even
 * if it wasn't selected), an indicator's plot, and else the chart's own menu (a selected drawing
 * is let go first). An indicator pane away from a plot gets the chart's menu too.
 */
export function openMenu(chrome: ChartChrome, event: MouseEvent): void {
  const { host } = chrome
  const options = menuOptions(chrome)
  const box = host.host.getBoundingClientRect()
  const x = event.clientX - box.left
  const y = event.clientY - box.top
  const layer = host.drawings()
  if (layer?.isDrafting()) {
    layer.cancelDraft()
    return
  }
  const w = ui()
  const show = (entries: MenuEntry[], label: string): void => {
    const kept = withoutExcluded(entries, options.exclude)
    if (kept.length === 0) return
    const menu = openContextMenu(host.container, kept, { x: event.clientX, y: event.clientY }, {
      label,
      paint: (element) => paint(element, host.theme(), host.colors()),
      onClose: () => chrome.closers.delete(menu.close),
    })
    chrome.closers.add(menu.close)
  }
  const region = host.surface.axisRegionAt(x, y)
  if (region === 'time') return
  if (region === 'price') {
    if (options.priceAxis !== false) show(priceAxisEntries(chrome, () => chrome.dialog((dialogs) => dialogs.openChartSettings(chrome, 'scales'))), w.menuPriceScale)
    return
  }
  // On a legend row: its backing, the buttons' room after the text included.
  const row = host.controls.rowBoxes.find((entry) => Math.abs(entry.y - y) <= ROW.height / 2 && x >= host.crosshair.inset - ROW.pad && x <= entry.right + host.controls.rowWidth(entry.id) + ROW.pad)
  const indicator = row?.id ?? host.indicators.indicatorAt(x, y)
  const drawing = row ? null : layer?.drawingAt(x, y) ?? null
  if (drawing !== null && layer) {
    if (options.drawing === false) return
    host.indicators.select(null)
    const selected = layer.getSelectedIds()
    if (!selected.includes(drawing)) layer.selectIds([drawing])
    else if (selected[0] !== drawing) layer.selectIds([drawing, ...selected.filter((id) => id !== drawing)])
    show(drawingMenuEntries(chrome, drawing), w.menuDrawing)
    return
  }
  if (indicator) {
    if (options.indicator === false) return
    layer?.selectIds([])
    host.indicators.select(indicator)
    show(indicatorMenuEntries(chrome, indicator), w.menuIndicator)
    return
  }
  if (options.chart === false) return
  if (layer && layer.getSelectedIds().length > 0) layer.selectIds([])
  const frame = host.surface.getFrame()
  const main = frame ? y >= frame.plotTop && y <= frame.plotTop + frame.plotHeight : false
  const price = main ? host.surface.priceAtY(y) : null
  show(chartMenuEntries(chrome, price !== null && Number.isFinite(price) ? formatPrice(price, host.surface.precision) : null, x), w.menuChart)
}
