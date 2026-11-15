import { Chart } from './api/chart'
import { builtinIndicators } from './api/indicators'
import { supportedDrawingTools } from './api/drawings'
import { defaultStyles } from './api/styles'
import type { ChartStyles } from './api/styles'
import type { ChartOptions } from './api/types'

export { Chart }
export type { ChartIndicator, CreateIndicatorOptions } from './api/chart'
export type { CrosshairOptions, CrosshairParts, LegendOptions, LegendParts } from './api/options'
export type { ChartStyles, ChartStylesInput, ChartType, LineStyle } from './api/styles'
export type { ControlGroup, ControlsOptions, ControlsShow, CustomButton, IndicatorButton, MainButton, PriceAxisButton, MainButtonContext, PaneButton, PaneButtonContext } from './api/controls'
export type { CustomIndicatorCalc, CustomIndicatorOptions, IndicatorInfo, IndicatorPane } from './api/indicators'

export type { ChartDrawing, DrawingOptions, DrawingToolInfo } from './api/drawings'

/** Every drawing tool: the name setDrawingTool takes, its full name, its group and how it's placed. */
export function getSupportedDrawingTools() {
  return supportedDrawingTools()
}

/** Every built-in indicator: the name createIndicator takes, its full name, where it draws and its inputs. */
export function getSupportedIndicators() {
  return builtinIndicators()
}
export type {
  ChartOptions,
  ChartTheme,
  DataLoader,
  DataLoaderGetBarsParams,
  DataLoaderSubscribeBarParams,
  DataLoaderUnsubscribeBarParams,
  DataLoadMore,
  DataLoadType,
  BarData,
  Period,
  PeriodType,
  SymbolInfo,
} from './api/types'

/** Every style a new chart starts with in the light or dark theme, colours written out. */
export function getDefaultStyles(theme: 'light' | 'dark' = 'light'): ChartStyles {
  return defaultStyles(theme === 'dark' ? 'dark' : 'light')
}

export const version = '0.0.0'

const charts = new Map<HTMLElement, Chart>()

function containerOf(target: string | HTMLElement): HTMLElement | null {
  if (typeof target === 'string') return typeof document === 'undefined' ? null : document.getElementById(target)
  return target instanceof HTMLElement ? target : null
}

/**
 * Put a chart in a container, given as an element or its id. Returns null when
 * there's no such container. A container that already holds a chart returns it.
 */
export function init(container: string | HTMLElement, options?: ChartOptions): Chart | null {
  const element = containerOf(container)
  if (!element) return null
  const existing = charts.get(element)
  if (existing && !existing.isDisposed()) return existing
  const chart = new Chart(element, options)
  charts.set(element, chart)
  return chart
}

/** Remove a chart, given as the chart, its container or the container's id. */
export function dispose(target: Chart | string | HTMLElement): void {
  const element = target instanceof Chart ? target.container : containerOf(target)
  if (!element) return
  charts.get(element)?.destroy()
  charts.delete(element)
}
