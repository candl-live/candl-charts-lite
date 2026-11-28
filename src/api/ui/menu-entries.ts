// The right-click menus' items, candl.live's for what the package has: the chart's, the price
// axis's, a drawing's and an indicator's. The bar over a selection opens the same ones from its More.
// Alerts, templates, rename, groups and trading rows are candl.live's own and are left out.
import type { IntervalVisibility } from '../../chart/interval-visibility'
import type { ChartChrome } from '../chrome'
import type { ChartStylesInput } from '../styles'
import type { ContextMenuOptions } from '../ui-options'
import { icon } from './icons'
import type { MenuEntry, MenuItem } from './menu'
import { fill, ui } from './words'

/** The menus' options as given: everything on, nothing left out, unless they say so. */
export function menuOptions(chrome: ChartChrome): ContextMenuOptions {
  const given = chrome.options.contextMenu
  return typeof given === 'object' && given !== null ? given : {}
}

/** `entries` without the items `exclude` names, and without the separators that leaves doubled or at an end. */
export function withoutExcluded(entries: MenuEntry[], exclude: readonly string[] = []): MenuEntry[] {
  const out: MenuEntry[] = []
  for (const entry of entries) {
    if ('separator' in entry) {
      if (out.length > 0 && !('separator' in out[out.length - 1])) out.push(entry)
    } else if (!entry.id || !exclude.includes(entry.id)) out.push(entry)
  }
  if (out.length > 0 && 'separator' in out[out.length - 1]) out.pop()
  return out
}

/** Groups of items, a separator between each two, empty groups left out. */
function grouped(groups: MenuEntry[][]): MenuEntry[] {
  return groups.filter((group) => group.length > 0).flatMap((group, index) => (index === 0 ? group : [{ separator: true } as const, ...group]))
}

const copyText = (text: string): void => {
  void navigator.clipboard?.writeText(text).catch(() => undefined)
}

/** The chart's own menu: on its background, and on an indicator pane away from a plot. `price`: the price under the pointer, written as the axis writes it. */
export function chartMenuEntries(chrome: ChartChrome, price: string | null, x: number): MenuEntry[] {
  const { chart } = chrome.host
  const layer = chrome.host.drawings()
  const w = ui()
  const drawings = layer?.getClearableDrawingCount() ?? 0
  const indicators = chart.getIndicators().length
  return grouped([
    [{ id: 'resetView', label: w.menuResetView, icon: icon('reset'), run: () => chrome.host.surface.resetView() }],
    [
      ...(price !== null ? [{ id: 'copyPrice', label: fill(w.menuCopyPrice, { price }), run: () => copyText(price) }] : []),
      ...(layer ? [{ id: 'paste', label: w.menuPaste, icon: icon('clipboard'), disabled: !layer.hasClipboard(), run: () => layer.pasteClipboard() }] : []),
    ],
    layer ? [{ id: 'lockCursor', label: w.menuLockCursor, checked: layer.cursorLockTime() !== null, run: () => layer.setCursorLock(layer.cursorLockTime() !== null ? null : layer.timeAtX(x)) }] : [],
    [{ id: 'objectTree', label: w.menuObjectTree, run: () => chart.setRightBar({ show: true, open: 'layers' }) }],
    [
      ...(drawings > 0 ? [{ id: 'removeDrawings', label: fill(drawings === 1 ? w.menuRemoveDrawing : w.menuRemoveDrawings, { count: drawings }), run: () => chart.clearDrawings() }] : []),
      ...(indicators > 0 ? [{
        id: 'removeIndicators',
        label: fill(indicators === 1 ? w.menuRemoveIndicator : w.menuRemoveIndicators, { count: indicators }),
        run: () => chart.getIndicators().forEach((indicator) => chart.removeIndicator(indicator.id)),
      }] : []),
    ],
    [{ id: 'settings', label: w.menuSettings, icon: icon('settings'), run: () => chart.openChartSettings() }],
  ])
}

/** The price axis's menu: Auto, the ratio lock, Invert; the scale's mode; its labels and lines; More settings…. */
/** The price-to-bar ratio as the axis menu shows it beside Lock price to bar ratio. */
const ratioText = (ratio: number | null): string | undefined =>
  ratio === null ? undefined : ratio >= 100 ? ratio.toFixed(2) : ratio.toPrecision(6).replace(/\.?0+$/, '')

export function priceAxisEntries(chrome: ChartChrome, openSettings: (tab: 'scales') => void): MenuEntry[] {
  const { chart, surface } = chrome.host
  const w = ui()
  const styles = chart.getStyles()
  const mark = styles.candle.priceMark
  const set = (change: ChartStylesInput): void => chart.setStyles(change)
  const check = (label: string, checked: boolean, run: () => void): MenuItem => ({ label, checked, run })
  const mode = (id: string, label: string, value: 'regular' | 'percent' | 'indexed' | 'log'): MenuItem => ({
    id, label, radio: true, checked: surface.priceMode === value, run: () => surface.setPriceMode(value),
  })
  return [
    { id: 'auto', label: w.menuAuto, checked: surface.isPriceAuto(), run: () => surface.setPriceAuto(!surface.isPriceAuto()) },
    { id: 'lockRatio', label: w.menuLockRatio, checked: surface.lockRatio !== null, hint: ratioText(surface.currentPriceToBarRatio()), disabled: surface.priceMode === 'log', run: () => surface.setLockRatio(surface.lockRatio === null) },
    { id: 'mainOnly', label: w.menuMainOnly, checked: surface.mainSeriesOnly, run: () => surface.setMainSeriesOnly(!surface.mainSeriesOnly) },
    { id: 'invert', label: w.menuInvert, checked: surface.priceInverted, run: () => surface.setPriceInverted(!surface.priceInverted) },
    { separator: true },
    mode('regular', w.menuRegular, 'regular'),
    mode('percent', w.menuPercent, 'percent'),
    mode('indexed', w.menuIndexed, 'indexed'),
    mode('log', w.menuLog, 'log'),
    { separator: true },
    {
      id: 'labels',
      label: w.menuLabels,
      submenu: () => [
        check(w.menuLastValueLabel, mark.last.text.show, () => set({ candle: { priceMark: { last: { text: { show: !mark.last.text.show } } } } })),
        check(w.menuHighLowLabels, mark.high.show, () => set({ candle: { priceMark: { high: { show: !mark.high.show }, low: { show: !mark.high.show } } } })),
        check(w.menuIndicatorValueLabels, styles.indicator.lastValueMark.show, () => set({ indicator: { lastValueMark: { show: !styles.indicator.lastValueMark.show } } })),
        check(w.menuCountdown, mark.last.countdown, () => set({ candle: { priceMark: { last: { countdown: !mark.last.countdown } } } })),
      ],
    },
    {
      id: 'lines',
      label: w.menuLines,
      submenu: () => [
        check(w.menuPriceLine, mark.last.line.show, () => set({ candle: { priceMark: { last: { line: { show: !mark.last.line.show } } } } })),
        check(w.menuHighLowLines, mark.highLowLines, () => set({ candle: { priceMark: { highLowLines: !mark.highLowLines } } })),
      ],
    },
    { separator: true },
    { id: 'moreSettings', label: w.menuMoreSettings, icon: icon('settings'), run: () => openSettings('scales') },
  ]
}

const INTERVALS: ReadonlyArray<[IntervalVisibility, 'menuIntervalsAll' | 'menuIntervalsCurrent' | 'menuIntervalsAbove' | 'menuIntervalsBelow']> = [
  ['all', 'menuIntervalsAll'], ['current-only', 'menuIntervalsCurrent'], ['current-and-above', 'menuIntervalsAbove'], ['current-and-below', 'menuIntervalsBelow'],
]

/** A drawing's menu (it is selected first): Visual order, Visibility on intervals; Clone, Copy; Lock, Hide, Delete; Settings…. */
export function drawingMenuEntries(chrome: ChartChrome, id: string): MenuEntry[] {
  const { chart } = chrome.host
  const layer = chrome.host.drawings()
  const drawing = layer?.findDrawing(id)
  if (!layer || !drawing) return []
  const w = ui()
  const visibility = drawing.intervalVisibility ?? 'all'
  return [
    {
      id: 'visualOrder',
      label: w.menuVisualOrder,
      icon: icon('bring-front'),
      submenu: [
        { label: w.menuBringToFront, run: () => layer.bringSelectionToFront() },
        { label: w.menuSendToBack, run: () => layer.sendSelectionToBack() },
      ],
    },
    {
      id: 'intervals',
      label: w.menuIntervals,
      icon: icon('interval'),
      hint: w[`${INTERVALS.find(([value]) => value === visibility)?.[1] ?? 'menuIntervalsAll'}Short`],
      submenu: INTERVALS.map(([value, word]) => ({
        label: w[word], radio: true, checked: value === visibility, run: () => layer.setDrawingsIntervalVisibility([id], value),
      })),
    },
    { separator: true },
    { id: 'clone', label: w.menuClone, icon: icon('clone'), run: () => layer.duplicateSelected() },
    { id: 'copy', label: w.menuCopy, icon: icon('copy'), run: () => void layer.copySelection() },
    { separator: true },
    { id: 'lock', label: drawing.locked ? w.menuUnlock : w.menuLock, icon: icon(drawing.locked ? 'unlock' : 'lock'), run: () => chart.setDrawingLocked(id, !drawing.locked) },
    { id: 'hide', label: w.menuHide, icon: icon('eye'), run: () => chart.setDrawingVisible(id, false) },
    { id: 'delete', label: w.menuDelete, icon: icon('trash'), danger: true, run: () => chart.removeDrawing(id) },
    { separator: true },
    { id: 'drawingSettings', label: w.menuSettings, icon: icon('settings'), run: () => chrome.dialog((dialogs) => dialogs.openDrawingSettings(chrome, id)) },
  ]
}

/** An indicator's menu: Move to; Show or Hide, Settings…; Remove. */
export function indicatorMenuEntries(chrome: ChartChrome, id: string): MenuEntry[] {
  const { chart } = chrome.host
  const indicator = chart.getIndicators().find((entry) => entry.id === id)
  if (!indicator) return []
  const w = ui()
  return [
    {
      id: 'moveTo',
      label: w.menuMoveTo,
      submenu: ([['main', w.menuMainChart], ['separate', w.menuNewPane]] as const).map(([pane, label]) => ({
        label, radio: true, checked: indicator.pane === pane, run: () => void (indicator.pane !== pane && chart.updateIndicator(id, { pane })),
      })),
    },
    { separator: true },
    { id: 'visibility', label: indicator.visible ? w.menuHide : w.menuShow, run: () => chart.setIndicatorVisible(id, !indicator.visible) },
    { id: 'indicatorSettings', label: w.menuSettings, run: () => chart.openIndicatorSettings(id) },
    { separator: true },
    { id: 'remove', label: w.menuRemove, danger: true, run: () => chart.removeIndicator(id) },
  ]
}
