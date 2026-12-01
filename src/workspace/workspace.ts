/**
 * Several charts in one container, laid out in a grid, and desktops: separate
 * sets of them. Made by initWorkspace(); its own chunk, fetched only then.
 *
 * Each chart is a normal Chart made with the workspace's options. Its bars (the
 * top bar, the drawing sidebar, the bottom bar, the right bar) and its menus
 * and dialogs go in a layer over the whole workspace (a ChartFrame), and only
 * the active chart's layer shows: one top bar, one sidebar, one bottom and right
 * bar, acting on the active chart, as on candl.live. The grid sits inside the
 * room the active chart's bars take.
 */
import { Chart } from '../api/chart'
import { frames, type ChartChrome, type ChartFrame } from '../api/chrome'
import type { ChartState } from '../api/state'
import { DEFAULT_TOP_BAR_ITEMS, type TopBarItem } from '../api/top-bar-options'
import type { ChartOptions, ChartTheme, DataLoader, Period, SymbolInfo } from '../api/types'
import { Grid } from './grid'
import { chartCount, isLayoutId, layoutIcon, LAYOUT_IDS, PHONE_LAYOUTS, type LayoutId } from './layouts'
import {
  addDesktop, blankDesktop, canRemove, DEFAULT_DESKTOP_ID, DesktopError, loadLocal, readWorkspaceState, removeDesktop as without,
  renameDesktop as renamed, saveLocal, STORAGE_KEY, uniqueName, type DesktopState, type WorkspaceState,
} from './state'
import { carried, DEFAULT_SYNC, ghostOf, syncFrom, turnedOn, viewRule, type LayoutSync, type Shown } from './sync'
import { fill, layoutName, wsWords } from './words'

export type { LayoutId } from './layouts'
export type { LayoutSync } from './sync'
export type { DesktopState, WorkspaceState } from './state'

/** Where a workspace keeps its desktops, or your own hooks to keep them. */
export interface WorkspaceDesktopsOptions {
  /** `'local'`: the browser's localStorage under `key` (default); `false`: not at all (use `load` and `save`). */
  storage?: 'local' | false
  /** The localStorage key. Default `candl-charts.workspace.v1`; give each workspace on a page its own. */
  key?: string
  /** The desktops to start with, in place of what the browser kept: a state getState gave, or null for none. */
  load?: () => WorkspaceState | null | undefined | Promise<WorkspaceState | null | undefined>
  /** Called with the whole state after changes settle (a second or less), and when the page is left. */
  save?: (state: WorkspaceState) => void
  /** Called at once when a desktop is made, renamed, switched to or deleted. */
  onChange?: (state: WorkspaceState) => void
}

/** initWorkspace's options: every chart option, given to each chart, and the workspace's own. */
export interface WorkspaceOptions extends ChartOptions {
  /** The data loader every chart uses; each asks it for its own symbol and period. */
  dataLoader?: DataLoader
  /** A new chart's market and period, when there is no chart yet to take them from. */
  symbol?: SymbolInfo
  period?: Period
  /** The layout of a first visit. Default `'1'`. */
  layout?: LayoutId
  /** What the charts share on a first visit. All off by default. */
  sync?: Partial<LayoutSync>
  /** Options for chart `index` (0 is the top left), over the shared ones. */
  chartOptions?: (index: number) => ChartOptions | undefined
  /** The layout button in the top bar. Default true (with `topBar`). */
  layoutMenu?: boolean
  /** The desktops button in the top bar. Default true (with `topBar`). */
  desktopMenu?: boolean
  desktops?: WorkspaceDesktopsOptions
}

export interface DesktopInfo {
  id: string
  name: string
  active: boolean
}

export interface WorkspaceEventMap {
  layoutChange: { layout: LayoutId; maximized: boolean }
  activeChartChange: { index: number; chart: Chart }
  desktopChange: { type: 'create' | 'duplicate' | 'rename' | 'switch' | 'remove'; id: string; desktops: DesktopInfo[] }
  syncChange: { sync: LayoutSync }
}
export type WorkspaceEventName = keyof WorkspaceEventMap

const OWN_OPTIONS = ['dataLoader', 'symbol', 'period', 'layout', 'sync', 'chartOptions', 'layoutMenu', 'desktopMenu', 'desktops'] as const
const SAVE_AFTER = 400
const made = new WeakMap<HTMLElement, Workspace>()

/** One chart of the workspace: its cell in the grid, its layer for the bars, and what the sync last saw it show. */
interface Slot {
  cell: HTMLDivElement
  layer: HTMLDivElement
  chart: Chart
  chrome: ChartChrome | null
  room: [number, number, number, number]
  /** How much of its left edge the sidebar floats over: the sidebar's width in the grid's left column, else 0. */
  covered: number
  /** Whether its logo shows: one CandL mark, at the bottom left of the charts, as on candl.live. */
  logo: boolean
  shown: Shown | null
  offs: Array<() => void>
  /** 12 hours or not, as the workspace last set it (undefined while the slot is made). */
  hours?: boolean
}

type Menus = InstanceType<typeof import('./workspace-menus')['WorkspaceMenus']>

/** A chart's state with nothing on it: its market, period and look only. */
const blankChart = (state: ChartState): ChartState => ({ ...state, indicators: [], drawings: [], visibleRange: null })

/** A market's identity: its provider, its provider's id and its ticker. */
const marketOf = (symbol: SymbolInfo | null): string | null => symbol ? `${String(symbol.provider ?? '')} ${String(symbol.nativeId ?? '')} ${symbol.ticker}` : null

const shownOf = (chart: Chart): Shown => {
  const period = chart.getPeriod()
  return { ticker: chart.getSymbol()?.ticker ?? null, market: marketOf(chart.getSymbol()), period: period ? `${period.span}${period.type}` : null }
}

/** Several charts in a grid, and desktops of them. Made by initWorkspace(); end it with dispose(). */
export class Workspace {
  /** @internal */ readonly root: HTMLElement
  private readonly grid: Grid
  private readonly slots: Slot[] = []
  private state: WorkspaceState
  private layout: LayoutId = '1'
  private sync: LayoutSync = { ...DEFAULT_SYNC }
  private sizes: DesktopState['sizes'] = null
  private active = 0
  private maximized = false
  /** Charts of slots the layout doesn't hold now, kept for when it grows. */
  private parked: ChartState[] = []
  private readonly listeners = new Map<WorkspaceEventName, Set<(event: never) => void>>()
  private readonly cleanups: Array<() => void> = []
  private menus: Menus | null = null
  private menusLoad: Promise<Menus | null> | null = null
  private syncing = false
  private restoring = false
  /** The chart under the pointer: its scrolls move the others. */
  private driver: Slot | null = null
  private saveTimer: ReturnType<typeof setTimeout> | null = null
  private disposed = false
  private madeRelative = false
  /** The container's style attribute as it was given (put back when the workspace goes). */
  private readonly givenStyle: string | null
  private theme: ChartTheme
  // 12 or 24 hours, for every chart.
  private hour12: boolean | null = null

  /** @internal Use initWorkspace(). */
  constructor(root: HTMLElement, private readonly options: WorkspaceOptions, saved: WorkspaceState | null) {
    this.root = root
    this.givenStyle = root.getAttribute('style')
    this.theme = options.theme === 'dark' ? 'dark' : 'light'
    if (getComputedStyle(root).position === 'static') {
      root.style.position = 'relative'
      this.madeRelative = true
    }
    root.classList.add('candl-ws')
    this.grid = new Grid(root, {
      resized: (sizes, done) => {
        this.sizes = sizes
        this.relayout(done)
        if (done) this.scheduleSave()
      },
      relayout: () => this.relayout(),
      reset: () => {
        this.sizes = null
        this.relayout()
        this.scheduleSave()
      },
      key: (event) => this.onKey(event),
    })
    const first = saved ?? { version: 1, active: DEFAULT_DESKTOP_ID, desktops: [{ ...blankDesktop(DEFAULT_DESKTOP_ID, wsWords().desktopDefault, null, syncFrom(options.sync)), layout: isLayoutId(options.layout) ? options.layout : '1' }] }
    this.state = first
    this.applyDesktop(this.current())
    const leave = (): void => this.flush()
    window.addEventListener('pagehide', leave)
    this.cleanups.push(() => window.removeEventListener('pagehide', leave))
    made.set(root, this)
  }

  // ----- the charts ---------------------------------------------------------------

  /** The charts the layout holds, in reading order (chart 0 is the top left). */
  charts(): Chart[] {
    return this.slots.map((slot) => slot.chart)
  }

  /** The chart the top bar and the other bars act on. */
  activeChart(): Chart {
    return this.slots[this.active]!.chart
  }

  /** Make a chart the active one, by its index or itself. */
  setActiveChart(target: number | Chart): void {
    this.alive()
    const index = typeof target === 'number' ? target : this.slots.findIndex((slot) => slot.chart === target)
    if (index < 0 || index >= this.slots.length || index === this.active) return
    const before = this.slots[this.active]
    const after = this.slots[index]!
    // One drawing tool for every chart: one picked with a chart active draws on whichever is pressed next.
    const tool = before?.chart.getDrawingTool() ?? null
    if (tool && before) {
      before.chart.setDrawingTool(null)
      after.chart.setDrawingTool(tool)
    }
    this.active = index
    this.relayout()
    this.emit('activeChartChange', { index, chart: after.chart })
    this.scheduleSave()
  }

  /** The data loader every chart uses (each asks it for its own symbol and period). */
  setDataLoader(loader: DataLoader): void {
    this.alive()
    this.options.dataLoader = loader
    for (const slot of this.slots) slot.chart.setDataLoader(loader)
  }

  // ----- the layout -----------------------------------------------------------------

  getLayout(): LayoutId {
    return this.layout
  }

  /** Every layout's id, name and how many charts it holds, in the menu's order. */
  getLayouts(): Array<{ id: LayoutId; name: string; charts: number }> {
    return LAYOUT_IDS.map((id) => ({ id, name: layoutName(id), charts: chartCount(id) }))
  }

  /** Lay the charts out as `id` (see getLayouts): charts are made or kept for later as the count changes. */
  setLayout(id: LayoutId): void {
    this.alive()
    if (!isLayoutId(id)) {
      console.warn(`[candl-charts] setLayout: no layout is called "${String(id)}"`)
      return
    }
    if (id === this.layout && !this.maximized) return
    this.layout = id
    this.sizes = null
    this.maximized = false
    this.fitSlots()
    this.relayout()
    this.emit('layoutChange', { layout: id, maximized: false })
    this.scheduleSave()
  }

  /** The active chart fills the grid (true), or the layout comes back (false). With one chart there is nothing to do. */
  setMaximized(on: boolean): void {
    this.alive()
    const next = on && this.slots.length > 1
    if (next === this.maximized) return
    this.maximized = next
    this.relayout()
    this.emit('layoutChange', { layout: this.layout, maximized: next })
    this.scheduleSave()
  }

  isMaximized(): boolean {
    return this.maximized
  }

  getSync(): LayoutSync {
    return { ...this.sync }
  }

  /** What the charts share. A switch turned on lines the others up with the active chart at once. */
  setSync(sync: Partial<LayoutSync>): void {
    this.alive()
    const before = this.sync
    this.sync = syncFrom(sync, before)
    const on = turnedOn(before, this.sync)
    const source = this.slots[this.active]!
    if (on.includes('symbol') || on.includes('interval')) this.carry(source, { symbol: on.includes('symbol'), period: on.includes('interval') })
    if (on.includes('time') || on.includes('dateRange')) this.viewFrom(source, true)
    if (!this.sync.crosshair) this.ghosts(null, source)
    this.emit('syncChange', { sync: this.getSync() })
    this.scheduleSave()
  }

  // ----- desktops ---------------------------------------------------------------------

  getDesktops(): DesktopInfo[] {
    return this.state.desktops.map(({ id, name }) => ({ id, name, active: id === this.state.active }))
  }

  /** A new desktop with one chart (the active chart's market and period, nothing on it), shown at once. */
  createDesktop(name?: string): DesktopInfo {
    this.alive()
    const w = wsWords()
    const blank = blankDesktop('new', uniqueName(this.state, w.desktopNew), blankChart(this.slots[this.active]!.chart.getState()), syncFrom(this.options.sync))
    return this.added(() => addDesktop(this.capture(), name ?? '', blank), 'create')
  }

  /** A copy of a desktop (the one shown unless `id` names another), shown at once. */
  duplicateDesktop(id?: string, name?: string): DesktopInfo {
    this.alive()
    return this.added(() => {
      const state = this.capture()
      const from = state.desktops.find((desktop) => desktop.id === (id ?? state.active))
      if (!from) throw new DesktopError('missing', String(id))
      return addDesktop(state, name ?? '', { ...from, name: uniqueName(state, fill(wsWords().desktopCopy, { name: from.name })) })
    }, 'duplicate')
  }

  switchDesktop(id: string): void {
    this.alive()
    if (id === this.state.active) return
    const state = this.capture()
    if (!state.desktops.some((desktop) => desktop.id === id)) throw this.error(new DesktopError('missing', id))
    this.state = { ...state, active: id }
    this.applyDesktop(this.current())
    this.changedDesktops('switch', id)
  }

  renameDesktop(id: string, name: string): void {
    this.alive()
    try {
      this.state = renamed(this.state, id, name)
    } catch (error) {
      throw this.error(error)
    }
    this.changedDesktops('rename', id)
  }

  /** Delete a desktop and everything in it. Default, and the last desktop, can't be deleted. */
  removeDesktop(id: string): void {
    this.alive()
    const wasShown = id === this.state.active
    try {
      this.state = without(this.capture(), id)
    } catch (error) {
      throw this.error(error)
    }
    if (wasShown) this.applyDesktop(this.current())
    this.changedDesktops('remove', id)
  }

  /** @internal Whether the desktops menu may offer Delete for `id`. */
  canRemoveDesktop(id: string): boolean {
    return canRemove(this.state, id)
  }

  // ----- saving -----------------------------------------------------------------------

  /** Every desktop as plain JSON: keep it wherever you like and give it to setState. */
  getState(): WorkspaceState {
    return structuredClone(this.capture())
  }

  /** Put back what getState gave (or a single chart's getState, or a list of desktops). Throws a TypeError for anything else. */
  setState(state: WorkspaceState): void {
    this.alive()
    this.state = readWorkspaceState(structuredClone(state))
    // The state's own hours.
    this.hour12 = null
    this.applyDesktop(this.current())
    this.changedDesktops('switch', this.state.active)
  }

  // ----- events and the end ------------------------------------------------------------

  /** Listen for 'layoutChange', 'activeChartChange', 'desktopChange' or 'syncChange'; returns a function that stops listening. */
  on<Name extends WorkspaceEventName>(event: Name, handler: (event: WorkspaceEventMap[Name]) => void): () => void {
    this.alive()
    const set = this.listeners.get(event) ?? new Set()
    this.listeners.set(event, set)
    set.add(handler as (event: never) => void)
    return () => set.delete(handler as (event: never) => void)
  }

  isDisposed(): boolean {
    return this.disposed
  }

  /** Saves, removes every chart and what the workspace added, and leaves the container as it was. */
  dispose(): void {
    if (this.disposed) return
    this.flush()
    this.disposed = true
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.menus?.destroy()
    this.menus = null
    for (const cleanup of this.cleanups.splice(0)) cleanup()
    while (this.slots.length > 0) this.dropSlot()
    this.grid.destroy()
    this.root.classList.remove('candl-ws')
    this.root.removeAttribute('data-multi')
    for (const name of ['--cws-bg', '--cws-accent', '--cws-border']) this.root.style.removeProperty(name)
    if (this.madeRelative) this.root.style.position = ''
    if (this.givenStyle === null && this.root.style.length === 0) this.root.removeAttribute('style')
    this.listeners.clear()
    made.delete(this.root)
  }

  // ----- for the menus ----------------------------------------------------------------------

  /** @internal The active chart's theme and colours, for the menus. */
  look(): { theme: ChartTheme; colors: ReturnType<ChartChrome['host']['colors']> } | null {
    const chrome = this.slots[this.active]?.chrome
    return chrome ? { theme: chrome.host.theme(), colors: chrome.host.colors() } : null
  }

  /** @internal The top bar's button for a menu, on the active chart's layer. */
  button(name: 'layout' | 'desktops'): HTMLElement | null {
    return this.slots[this.active]?.layer.querySelector<HTMLElement>(`button[data-item="${name}"]`) ?? null
  }

  // @internal Opens a menu once the active chart's top bar has its button (the bar is drawn a moment after the chart).
  openMenu(name: 'layout' | 'desktops', tries = 60): void {
    if (this.disposed) return
    const button = this.button(name)
    if (button) {
      if (!this.menus?.isOpen(name)) this.press(name, button)
    } else if (tries > 0) requestAnimationFrame(() => this.openMenu(name, tries - 1))
  }

  /** @internal The grid's box, and whether it is laid out as on a phone. */
  box(): { width: number; height: number; phone: boolean } {
    return this.grid.box()
  }

  /** @internal The top bars say what changed: the layout's icon, the desktop's name, a menu opened or closed. */
  refreshBars(): void {
    for (const slot of this.slots) slot.chrome?.sync()
  }

  // ----- inside ---------------------------------------------------------------------------

  private current(): DesktopState {
    return this.state.desktops.find((desktop) => desktop.id === this.state.active) ?? this.state.desktops[0]!
  }

  private added(make: () => WorkspaceState, type: 'create' | 'duplicate'): DesktopInfo {
    let state: WorkspaceState
    try {
      state = make()
    } catch (error) {
      throw this.error(error)
    }
    const desktop = state.desktops[state.desktops.length - 1]!
    this.state = { ...state, active: desktop.id }
    this.applyDesktop(desktop)
    this.changedDesktops(type, desktop.id)
    return { id: desktop.id, name: desktop.name, active: true }
  }

  private changedDesktops(type: WorkspaceEventMap['desktopChange']['type'], id: string): void {
    this.refreshBars()
    this.emit('desktopChange', { type, id, desktops: this.getDesktops() })
    this.flush()
    if (this.options.desktops?.onChange) this.call(this.options.desktops.onChange, this.getState())
  }

  /** A DesktopError in the page's words. */
  private error(error: unknown): Error {
    if (!(error instanceof DesktopError)) return error instanceof Error ? error : new Error(String(error))
    const w = wsWords()
    const text = { taken: w.desktopTaken, max: w.desktopMax, locked: w.desktopLocked, missing: w.desktopMissing }[error.code]
    return new Error(fill(text, { name: error.detail, count: error.detail }))
  }

  /** The state with the shown desktop as it is now. */
  private capture(): WorkspaceState {
    if (this.restoring || this.slots.length === 0) return this.state
    const charts = this.slots.map((slot) => slot.chart.getState())
    const desktop: DesktopState = {
      ...this.current(), layout: this.layout, sync: { ...this.sync }, sizes: this.sizes ? structuredClone(this.sizes) : null,
      active: this.active, maximized: this.maximized, charts: [...charts, ...this.parked.slice(charts.length)],
    }
    this.state = { ...this.state, desktops: this.state.desktops.map((entry) => (entry.id === desktop.id ? desktop : entry)) }
    return this.state
  }

  /** Show a desktop: its layout, sync and sizes, and each chart as it kept it. */
  private applyDesktop(desktop: DesktopState): void {
    this.restoring = true
    try {
      this.layout = desktop.layout
      this.sync = { ...desktop.sync }
      this.sizes = desktop.sizes ? structuredClone(desktop.sizes) : null
      this.parked = [...desktop.charts]
      this.maximized = false
      this.ghosts(null)
      // The charts on screen take the desktop's states; a desktop with fewer charts than slots keeps the rest blank.
      for (const slot of this.slots) slot.shown = null
      this.fitSlots(true)
      this.slots.forEach((slot, index) => {
        // A slot the desktop kept no chart for: the first chart's market, nothing on it.
        const saved = desktop.charts[index] ?? (desktop.charts[0] ? blankChart(desktop.charts[0]) : null)
        if (saved) this.restore(slot, saved)
        slot.shown = shownOf(slot.chart)
      })
      this.active = Math.min(Math.max(0, desktop.active), this.slots.length - 1)
      this.maximized = desktop.maximized && this.slots.length > 1
      this.theme = this.slots[0]?.chart.getTheme() ?? this.theme
    } finally {
      this.restoring = false
    }
    this.sameHours()
    this.relayout()
    this.emit('layoutChange', { layout: this.layout, maximized: this.maximized })
  }

  /**
   * A chart as a desktop kept it. Its drawings are put back only when there are some to put back or to clear, and
   * only for another desktop (`drawings`): a market's drawings are kept per market and shared by its charts, so a
   * chart coming back to a bigger layout shows them as they are now.
   */
  private restore(slot: Slot, saved: ChartState, drawings = true): void {
    try {
      slot.chart.setState(this.usable(saved.symbol) ? saved : { ...saved, symbol: null }, { drawings: false })
      if (drawings && (saved.drawings.length > 0 || slot.chart.exportDrawings() !== '[]')) slot.chart.importDrawings(JSON.stringify(saved.drawings))
    } catch (error) {
      console.warn('[candl-charts] a chart of this desktop could not be put back', error)
    }
  }

  /** As many charts as the layout holds: new ones take what was kept for their slot, or the active chart's market. */
  private fitSlots(restoring = false): void {
    const count = chartCount(this.layout)
    while (this.slots.length > count) {
      // The chart in use stays on screen: it trades places with the last slot kept.
      if (this.active >= count && !restoring) {
        const keep = this.slots[this.active]!
        this.slots[this.active] = this.slots[count - 1]!
        this.slots[count - 1] = keep
        this.grid.order(this.slots.map((slot) => slot.cell))
        this.active = count - 1
      }
      if (!restoring) this.parked[this.slots.length - 1] = this.slots[this.slots.length - 1]!.chart.getState()
      this.dropSlot()
    }
    const template = this.slots[Math.min(this.active, this.slots.length - 1)]?.chart
    while (this.slots.length < count) {
      const index = this.slots.length
      const slot = this.makeSlot(index)
      const kept = this.parked[index]
      // Restoring, the desktop's own state goes on after; else a slot's kept chart comes back, or one like the active chart.
      if (kept && !restoring) this.restore(slot, kept, false)
      else if (!kept) this.startLike(slot.chart, template)
      if (!restoring) this.sameHours()
      slot.shown = shownOf(slot.chart)
    }
    if (this.active >= count) this.active = 0
  }

  // Every chart on `hour12`, else the workspace's, else the active chart's.
  private sameHours(hour12 = this.hour12): void {
    const hours = this.hour12 = hour12 ?? this.slots[this.active]?.chart.getStyles().hour12 ?? null
    this.together(() => this.slots.forEach((slot) => {
      if (hours !== null && slot.chart.getStyles().hour12 !== hours) slot.chart.setStyles({ hour12: hours })
      slot.hours = slot.chart.getStyles().hour12
    }))
  }

  // Whether a kept or default market can load: not when it names a provider none of the adapters given has (the
  // chart then asks for a market to be picked, rather than saying the provider is missing).
  private usable(symbol: SymbolInfo | null | undefined): boolean {
    const adapters = this.options.adapters ?? []
    const provider = symbol?.provider
    return adapters.length === 0 || typeof provider !== 'string' || provider === '' || adapters.some((adapter) => adapter.providers?.some((entry) => entry.id === provider))
  }

  /** A new chart on `template`'s market, period and chart type (else the options'). */
  private startLike(chart: Chart, template: Chart | undefined): void {
    const symbol = template?.getSymbol() ?? this.options.symbol
    const period = template?.getPeriod() ?? this.options.period
    if (symbol && this.usable(symbol)) chart.setSymbol(symbol)
    if (period) chart.setPeriod(period)
    if (template) {
      chart.setTheme(template.getTheme())
      chart.setStyles({ candle: { type: template.getStyles().candle.type } })
    }
  }

  private chartOptions(index: number): ChartOptions {
    const shared: Record<string, unknown> = { ...this.options }
    for (const key of OWN_OPTIONS) delete shared[key]
    const own = { ...(shared as ChartOptions), ...this.options.chartOptions?.(index) }
    own.theme = this.theme
    const drawings = own.drawings
    if (drawings) {
      own.drawings = { ...drawings, onChange: () => {
        this.scheduleSave()
        drawings.onChange?.()
      } }
    }
    const topBar = own.topBar
    if (topBar) {
      const given = typeof topBar === 'object' && topBar.items ? [...topBar.items] : [...DEFAULT_TOP_BAR_ITEMS]
      const add = (item: TopBarItem, before: TopBarItem): void => {
        if (given.includes(item)) return
        const at = given.indexOf(before)
        given.splice(at < 0 ? given.length : at, 0, item)
      }
      if (this.options.layoutMenu !== false) add('layout', 'screenshot')
      if (this.options.desktopMenu !== false) add('desktops', 'fullscreen')
      own.topBar = { ...(typeof topBar === 'object' ? topBar : {}), items: given }
    }
    return own
  }

  private makeSlot(index: number): Slot {
    const cell = document.createElement('div')
    const layer = document.createElement('div')
    layer.className = 'candl-ws-chrome'
    this.root.appendChild(layer)
    const slot = { cell, layer, chrome: null, room: [0, 0, 0, 0], covered: 0, logo: true, shown: null, offs: [] } as unknown as Slot
    const frame: ChartFrame = {
      layer,
      attach: (chrome) => (slot.chrome = chrome),
      room: (top, right, bottom, left) => {
        const was = slot.room.join()
        slot.room = [top, right, bottom, left]
        if (slot.chart && this.slots[this.active] === slot && was !== slot.room.join()) this.relayout()
      },
      changed: () => this.changed(slot),
      covered: () => slot.covered,
      item: (name) => this.item(name),
      press: (name, button) => this.press(name, button),
    }
    this.grid.add(cell)
    frames.set(cell, frame)
    try {
      slot.chart = new Chart(cell, this.chartOptions(index))
    } finally {
      frames.delete(cell)
    }
    this.slots.push(slot)
    const { chart } = slot
    const listen = (target: HTMLElement, type: string, handler: (event: Event) => void, capture = false): void => {
      target.addEventListener(type, handler, capture)
      slot.offs.push(() => target.removeEventListener(type, handler, capture))
    }
    // A press on a chart makes it the active one before the chart itself sees the press.
    const activate = (): void => this.setActiveChart(this.slots.indexOf(slot))
    listen(cell, 'pointerdown', activate, true)
    listen(cell, 'contextmenu', activate, true)
    listen(cell, 'pointerenter', () => (this.driver = slot))
    listen(cell, 'pointerleave', () => {
      if (this.driver === slot) this.driver = null
    })
    slot.offs.push(
      chart.on('crosshairMove', (point) => {
        if (this.sync.crosshair) this.ghosts(point && point.time !== null ? { time: point.time, price: point.price } : null, slot)
      }),
      chart.on('visibleRangeChange', () => {
        this.viewFrom(slot)
        this.scheduleSave()
      }),
      chart.on('dataLoaded', ({ type }) => type === 'init' && this.align(slot)),
      chart.on('indicatorChange', () => this.scheduleSave()),
    )
    if (this.options.dataLoader) chart.setDataLoader(this.options.dataLoader)
    return slot
  }

  private dropSlot(): void {
    const slot = this.slots.pop()
    if (!slot) return
    if (this.driver === slot) this.driver = null
    for (const off of slot.offs.splice(0)) off()
    slot.chart.destroy()
    slot.layer.remove()
    this.grid.remove(slot.cell)
  }

  /** A chart's symbol, period, theme or styles changed: the others follow as the sync says, and the theme is the workspace's. */
  private changed(slot: Slot): void {
    if (!slot.chart || this.restoring || this.disposed) return
    const before = slot.shown
    const now = shownOf(slot.chart)
    slot.shown = now
    if (this.syncing) return
    const theme = slot.chart.getTheme()
    if (theme !== this.theme) {
      this.theme = theme
      this.together(() => this.slots.forEach((other) => other !== slot && other.chart.setTheme(theme)))
      this.paint()
      this.scheduleSave()
    }
    // Hours set on one chart: the others follow.
    const hour12 = slot.chart.getStyles().hour12
    if (slot.hours !== undefined && hour12 !== slot.hours) {
      this.sameHours(hour12)
      this.scheduleSave()
    }
    if (!before || (now.market === before.market && now.period === before.period)) return
    const carry = carried(this.sync, { symbol: now.market !== before.market, period: now.period !== before.period })
    if (carry.symbol || carry.period) this.carry(slot, carry)
    this.scheduleSave()
  }

  /** Changes made by the sync itself: they don't sync back. */
  private together(change: () => void): void {
    const was = this.syncing
    this.syncing = true
    try {
      change()
    } finally {
      this.syncing = was
    }
  }

  private carry(from: Slot, what: { symbol: boolean; period: boolean }): void {
    const symbol = from.chart.getSymbol()
    const period = from.chart.getPeriod()
    this.together(() => {
      for (const slot of this.slots) {
        if (slot === from) continue
        if (what.symbol && symbol && marketOf(slot.chart.getSymbol()) !== marketOf(symbol)) slot.chart.setSymbol(symbol)
        if (what.period && period) slot.chart.setPeriod(period)
        slot.shown = shownOf(slot.chart)
      }
    })
  }

  /** The time window `from` shows goes to the others (date range: the same; time: the same right edge). Only the chart being moved leads. */
  private viewFrom(from: Slot, force = false): void {
    const rule = viewRule(this.sync)
    if (!rule || this.syncing || this.restoring || this.slots.length < 2) return
    if (!force && from !== (this.driver ?? this.slots[this.active])) return
    const range = from.chart.getVisibleRange()
    if (!range) return
    this.together(() => {
      for (const slot of this.slots) {
        if (slot === from) continue
        if (rule === 'range') slot.chart.setVisibleRange(range)
        else slot.chart.scrollToTime(range.to)
      }
    })
  }

  /** A chart's first bars arrived: it lines up with the active chart (or, the active one, the others with it). */
  private align(slot: Slot): void {
    const active = this.slots[this.active]
    if (!active || !viewRule(this.sync)) return
    if (slot === active) this.viewFrom(slot, true)
    else {
      const range = active.chart.getVisibleRange()
      if (!range) return
      this.together(() => (viewRule(this.sync) === 'range' ? slot.chart.setVisibleRange(range) : slot.chart.scrollToTime(range.to)))
    }
  }

  /** The crosshair of `from` on the other charts (null: none on any). */
  private ghosts(point: { time: number; price: number | null } | null, from?: Slot): void {
    for (const slot of this.slots) {
      if (slot === from || !slot.chrome) continue
      const ghost = from?.shown && slot.shown ? ghostOf(point, from.shown, slot.shown) : null
      const crosshair = slot.chrome.host.crosshair
      if (!ghost && !crosshair.ghost) continue
      crosshair.ghost = ghost
      slot.chrome.host.surface.invalidate()
    }
  }

  /** The grid, the active chart's layer and the bars' buttons, as things are now. */
  private relayout(bars = true): void {
    if (this.disposed || this.slots.length === 0) return
    const active = this.slots[this.active]!
    const shown = this.grid.place(this.layout, this.sizes, active.room, this.slots.map((slot) => slot.cell), this.active, this.maximized)
    // A phone shows up to three charts: the active one is among them.
    if (!shown.includes(this.active)) {
      this.active = shown[0] ?? 0
      this.relayout(bars)
      return
    }
    // The sidebar floats over the charts in the grid's left column, as on candl.live: their legend starts past it.
    const sidebar = active.room[3]
    // One logo: the bottom chart of the left column's (each chart's own logo option still decides whether it shows at all).
    const left = this.slots.filter((slot) => slot.cell.style.display !== 'none' && parseFloat(slot.cell.style.left) < 1)
    const logoSlot = left.reduce<Slot | null>((low, slot) => (!low || parseFloat(slot.cell.style.top) > parseFloat(low.cell.style.top) ? slot : low), null)
    this.slots.forEach((slot, index) => {
      const covered = sidebar && slot.cell.style.display !== 'none' && parseFloat(slot.cell.style.left) < 1 ? sidebar : 0
      if (covered !== slot.covered) {
        slot.covered = covered
        slot.chrome?.place()
      }
      const logo = slot === logoSlot
      if (logo !== slot.logo) {
        slot.logo = logo
        const own = this.chartOptions(index).logo
        if (own !== false) slot.chart.setLogo(logo ? (typeof own === 'object' ? { ...own, show: own.show !== false } : true) : false)
      }
      slot.layer.hidden = index !== this.active
      slot.cell.classList.toggle('is-active', index === this.active)
      slot.cell.setAttribute('aria-label', `${fill(wsWords().layoutChartLabel, { n: index + 1 })}${slot.shown?.ticker ? `: ${slot.shown.ticker}` : ''}`)
    })
    this.paint()
    if (!bars) return
    this.menus?.refresh()
    this.refreshBars()
  }

  /** The workspace's ground and frames in the active chart's colours. */
  private paint(): void {
    const look = this.look()
    if (!look) return
    this.root.style.setProperty('--cws-bg', look.colors.bg)
    this.root.style.setProperty('--cws-accent', look.colors.accent)
    this.root.style.setProperty('--cws-border', look.theme === 'dark' ? 'rgba(255, 255, 255, 0.13)' : '#d7dbe3')
  }

  /** The top bar's buttons for the layout and desktops menus. */
  private item(name: 'layout' | 'desktops'): { icon: string; label: string; text: string; open: boolean } {
    const w = wsWords()
    const open = this.menus?.isOpen(name) ?? false
    if (name === 'layout') return { icon: layoutIcon(this.box().phone ? PHONE_LAYOUTS[Math.min(2, chartCount(this.layout) - 1)]! : this.layout, true), label: `${w.layoutMenu}: ${layoutName(this.layout)}`, text: '', open }
    const icon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.5 14.5V18.5M9.5 18.5H15.5"/><rect x="5.5" y="5.5" width="14" height="9" rx="1.5"/></svg>'
    return { icon, label: `${w.desktopButton}: ${this.current().name}`, text: this.current().name, open }
  }

  /** A press on the layout or desktops button: its menu (a chunk of its own, fetched the first time) opens or closes. */
  private press(name: 'layout' | 'desktops', button: HTMLElement): void {
    this.menusLoad ??= import('./workspace-menus').then(({ WorkspaceMenus }) => {
      if (this.disposed) return null
      return (this.menus = new WorkspaceMenus(this))
    }, (error: unknown) => {
      console.warn('[candl-charts] the workspace menus failed to load', error)
      this.menusLoad = null
      return null
    })
    void this.menusLoad.then((menus) => menus?.toggle(name, button))
  }

  /** Tab and Shift+Tab move between the charts, as on candl.live; Alt+Enter maximizes the active chart or puts the layout back. */
  private onKey(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.defaultPrevented) return
    const target = event.target as HTMLElement
    if (target.closest('input, textarea, select, [contenteditable]') || !target.closest('.candl-ws-cell')) return
    if (event.key === 'Tab' && !event.altKey) {
      const shown = this.grid.shown()
      if (shown.length < 2 && !this.maximized) return
      event.preventDefault()
      const order = this.maximized ? this.slots.map((_, index) => index) : shown
      const at = order.indexOf(this.active)
      this.setActiveChart(order[(at + (event.shiftKey ? -1 : 1) + order.length) % order.length]!)
      this.slots[this.active]!.cell.focus({ preventScroll: true })
    } else if (event.key === 'Enter' && event.altKey) {
      event.preventDefault()
      this.setMaximized(!this.maximized)
    }
  }

  private scheduleSave(): void {
    if (this.disposed || this.restoring) return
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.saveTimer = setTimeout(() => this.flush(), SAVE_AFTER)
  }

  /** Save now: the browser's storage (unless off) and the host's save hook. */
  private flush(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.saveTimer = null
    if (this.disposed || this.restoring) return
    const state = this.getState()
    const options = this.options.desktops ?? {}
    if (options.storage !== false) saveLocal(options.key ?? STORAGE_KEY, state)
    if (options.save) this.call(options.save, state)
  }

  private call<T>(hook: (value: T) => void, value: T): void {
    try {
      hook(value)
    } catch (error) {
      console.error('[candl-charts] a workspace hook threw', error)
    }
  }

  private emit<Name extends WorkspaceEventName>(name: Name, event: WorkspaceEventMap[Name]): void {
    for (const handler of [...(this.listeners.get(name) ?? [])]) {
      try {
        (handler as (event: WorkspaceEventMap[Name]) => void)(event)
      } catch (error) {
        console.error(`[candl-charts] a workspace ${name} handler threw`, error)
      }
    }
  }

  private alive(): void {
    if (this.disposed) throw new Error('This workspace was disposed; call initWorkspace() for a new one.')
  }
}

// The desktops kept from before: the host's load hook, else the browser (unless off); null for none or what can't be read.
export async function savedState(desktops: WorkspaceDesktopsOptions): Promise<WorkspaceState | null> {
  try {
    const loaded = desktops.load ? await desktops.load() : null
    return loaded ? readWorkspaceState(loaded) : desktops.storage === false ? null : loadLocal(desktops.key ?? STORAGE_KEY)
  } catch (error) {
    console.warn('[candl-charts] the workspace\'s saved desktops could not be read, so it starts afresh', error)
    return null
  }
}

/** Make a workspace in `root` (initWorkspace): its desktops from the host's load hook, else the browser, else a first one. */
export async function createWorkspace(root: HTMLElement, options: WorkspaceOptions): Promise<Workspace> {
  const existing = made.get(root)
  if (existing && !existing.isDisposed()) {
    console.warn('[candl-charts] initWorkspace: this container already holds a workspace, which is returned as it is; the options given were not applied (call dispose() first for a new one)')
    return existing
  }
  return new Workspace(root, { ...options }, await savedState(options.desktops ?? {}))
}
