import { Chart } from './api/chart'
import { builtinIndicators } from './api/indicators'
import { supportedDrawingTools } from './api/drawings'
import { defaultStyles } from './api/styles'
import type { ChartStyles } from './api/styles'
import type { ChartOptions } from './api/types'
import type { LayoutId, Workspace, WorkspaceOptions } from './workspace/workspace'

export { Chart }
export type { ChartIndicator, CreateIndicatorOptions } from './api/chart'
export type { ChartErrorEvent, ChartEventHandler, ChartEventMap, ChartEventName, ChartPointerEvent, DataLoadedEvent, IndicatorChangeEvent, LoadingEvent, VisibleRange } from './api/events'
export type { BottomBarOptions, BottomBarRange, BottomBarSettings, IndicatorMenuOptions, RightBarItem, RightBarOptions, RightBarSettings, TopBarItem, TopBarOptions, TopBarPeriod, TopBarSettings } from './api/top-bar-options'
export type { LogoOptions, LogoSettings } from './api/logo'
export type { ApiProviderKey, ApiProviderKeyExpiredEvent, ApiProviderKeyOptions, ContextMenuItem, ContextMenuOptions } from './api/ui-options'
export type { ChartAdapter, Instrument, ProviderAdapter, ProviderContext, ProviderField, ProviderKey, ProviderLoginResult, SymbolChangeEvent, SymbolSearchOptions } from './api/adapters/types'
export type { LoadingOptions } from './api/loading'
export type { ChartState, SavedIndicator, SetStateOptions } from './api/state'
export { getLocale, setLocale, type ChartWords, type LocaleOptions } from './core/locale'
export { LoadTimeoutError } from './api/feed'
export type { IndicatorColors, IndicatorParams, UpdateIndicatorOptions } from './api/indicator-update'
export type { CrosshairOptions, CrosshairParts, LegendOptions, LegendParts } from './api/options'
export type { ChartStyles, ChartStylesInput, ChartType, LineStyle } from './api/styles'
export type { ControlGroup, ControlsOptions, ControlsShow, CustomButton, IndicatorButton, MainButton, PriceAxisButton, MainButtonContext, PaneButton, PaneButtonContext } from './api/controls'
export type { CustomIndicatorCalc, CustomIndicatorOptions, IndicatorInfo, IndicatorPane } from './api/indicators'
export type { CustomScript } from './api/scripts'
export type { ScriptCompileError, ScriptIndicatorOptions } from './api/script-api'

export type { ChartDrawing, DrawingOptions, DrawingToolInfo } from './api/drawings'
export type { DesktopInfo, DesktopState, LayoutId, LayoutSync, Workspace, WorkspaceDesktopsOptions, WorkspaceEventMap, WorkspaceEventName, WorkspaceOptions, WorkspaceState } from './workspace/workspace'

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
  LayoutsOptions,
  Period,
  PeriodType,
  SymbolInfo,
} from './api/types'

/** Every style a new chart starts with in the light or dark theme, colours written out. */
export function getDefaultStyles(theme: 'light' | 'dark' = 'light'): ChartStyles {
  return defaultStyles(theme === 'dark' ? 'dark' : 'light')
}

declare const __CANDL_CHARTS_VERSION__: string

/** The package's version, as package.json has it. */
export const version: string = typeof __CANDL_CHARTS_VERSION__ === 'string' ? __CANDL_CHARTS_VERSION__ : '0.0.0'

// Weakly held: a container taken off the page (and its chart) can be collected even if dispose() was never called.
const charts = new WeakMap<HTMLElement, Chart>()

/** An element from this page or from a frame of it (whose HTMLElement is another one), also where there is no DOM at all. */
function isElement(value: unknown): value is HTMLElement {
  return typeof value === 'object' && value !== null && (value as Node).nodeType === 1 && typeof (value as HTMLElement).appendChild === 'function'
}

function containerOf(target: unknown): HTMLElement | null {
  if (typeof target === 'string') return typeof document === 'undefined' ? null : document.getElementById(target)
  return isElement(target) ? target : null
}

/**
 * Put a chart in a container, given as an element or its id. Returns null when
 * there's no such container. A container that already holds a chart returns
 * that chart as it is: the options given are not applied to it (dispose() it
 * first for a new one).
 */
export function init(container: string | HTMLElement, options?: ChartOptions): Chart | null {
  const element = containerOf(container)
  if (!element) return null
  const existing = charts.get(element)
  if (existing && !existing.isDisposed()) {
    if (options !== undefined) console.warn('[candl-charts] init: this container already holds a chart, which is returned as it is; the options given were not applied (call dispose() first for a new chart)')
    return existing
  }
  const chart = new Chart(element, options)
  charts.set(element, chart)
  chart.onDestroy(() => {
    if (charts.get(element) === chart) charts.delete(element)
  })
  return chart
}

/**
 * Several charts in one container, in a layout, with desktops: separate sets of
 * them. Its code is fetched now (a chunk of its own), so it resolves once the
 * workspace is there; null when there's no such container. See docs/workspace.md.
 */
export function initWorkspace(container: string | HTMLElement, options?: WorkspaceOptions): Promise<Workspace | null> {
  const element = containerOf(container)
  return element ? import('./workspace/workspace').then((module) => module.createWorkspace(element, options ?? {})) : Promise.resolve(null)
}

/** A chart made by init() as a workspace in its container, the chart as chart 1 (docs/workspace.md). */
export function toWorkspace(chart: Chart, options?: { layout?: LayoutId }): Promise<Workspace | null> {
  return import('./workspace/from-chart').then((module) => module.workspaceFromChart(chart, options))
}

/** Remove a chart, given as the chart, its container or the container's id. A chart already removed is left alone. */
export function dispose(target: Chart | string | HTMLElement): void {
  if (target instanceof Chart) {
    // The chart itself, not whichever chart its container holds by now.
    target.destroy()
    return
  }
  const element = containerOf(target)
  if (!element) return
  charts.get(element)?.destroy()
}
