// A chart of its own turned into a workspace in its container: toWorkspace(), and the layout and desktops buttons
// a chart's top bar has with the `layouts` option. A chunk of its own, fetched when one of them is used, or when the
// chart's container kept a workspace from before.
import type { Chart } from '../api/chart'
import { layoutsKey } from '../api/chrome'
import type { LayoutId } from './layouts'
import { blankDesktop, DEFAULT_DESKTOP_ID, type WorkspaceState } from './state'
import { syncFrom, type LayoutSync } from './sync'
import type { ChartState } from '../api/state'
import { wsWords } from './words'
import { savedState, Workspace, type WorkspaceOptions } from './workspace'

/**
 * The desktops the workspace starts with: kept ones as they were (restoring), or with the chart as chart 1 of the one
 * shown (made active there); else one Default desktop holding the chart.
 */
export function firstState(saved: WorkspaceState | null, chart: ChartState, restore: boolean, name: string, sync?: Partial<LayoutSync>): WorkspaceState {
  if (saved && restore) return saved
  if (saved) return { ...saved, desktops: saved.desktops.map((desktop) => (desktop.id === saved.active ? { ...desktop, active: 0, charts: [chart, ...desktop.charts.slice(1)] } : desktop)) }
  return { version: 1, active: DEFAULT_DESKTOP_ID, desktops: [blankDesktop(DEFAULT_DESKTOP_ID, name, chart, syncFrom(sync))] }
}

const turning = new WeakSet<Chart>()

/**
 * A chart of its own turned into a workspace in its container (toWorkspace, and the button the `layouts` option
 * puts in the top bar): the chart's options (less `layouts`), the data loader set on it unless adapters give the
 * bars, and its state as chart 1 of the desktop shown, which keeps its other charts. The chart is disposed.
 */
export async function workspaceFromChart(chart: Chart, given: { layout?: LayoutId; menu?: 'layout' | 'desktops'; restore?: boolean } = {}): Promise<Workspace | null> {
  if (chart.isDisposed() || turning.has(chart)) return null
  turning.add(chart)
  try {
    const { options, loader } = chart.origin()
    const layouts = typeof options.layouts === 'object' && options.layouts !== null ? options.layouts : {}
    const own: WorkspaceOptions = { ...options, theme: chart.getTheme(), desktops: { key: layoutsKey(chart.container), ...layouts.desktops }, sync: layouts.sync }
    delete own.layouts
    if (!options.adapters?.length && loader) own.dataLoader = loader
    const saved = await savedState(own.desktops!)
    if (chart.isDisposed()) return null
    const state = chart.getState()
    own.symbol = state.symbol ?? undefined
    own.period = state.period ?? undefined
    const first = firstState(saved, state, !!given.restore, wsWords().desktopDefault, layouts.sync)
    const root = chart.container
    chart.destroy()
    const workspace = new Workspace(root, own, first)
    if (given.layout) workspace.setLayout(given.layout)
    if (given.menu) workspace.openMenu(given.menu)
    try {
      layouts.onWorkspace?.(workspace)
    } catch (error) {
      console.error('[candl-charts] layouts.onWorkspace threw', error)
    }
    return workspace
  } finally {
    turning.delete(chart)
  }
}
