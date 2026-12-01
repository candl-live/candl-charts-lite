import type { ChartColors } from '../chart/themes'
import type { ChartEvents } from './events'
import { DEFAULT_LOGO, resolveLogo, type LogoOptions, type LogoSettings } from './logo'
import { TOOLBAR_WIDTH } from './toolbar-width'
import {
  BOTTOM_BAR_HEIGHT, defaultTopBar, resolveBottomBar, resolveRightBar, resolveTopBar, RIGHT_BAR_WIDTH, RIGHT_PANEL_WIDTH, TOP_BAR_HEIGHT,
  type BottomBarOptions, type BottomBarSettings, type IndicatorMenuOptions, type RightBarOptions, type RightBarSettings, type TopBarOptions, type TopBarSettings,
} from './top-bar-options'
import type { ChartOptions, ChartTheme } from './types'
import { attachAdapters } from './adapters/attach'
import { setEmpty } from './empty-state'
import { words } from '../core/locale'

type Instance<T extends abstract new (...args: never) => unknown> = InstanceType<T>
// The top bar and the indicator menu, as their own chunk brings them; the logo, the bottom bar and the right bar likewise.
type ChromeUi = Instance<typeof import('./top-bar-feature')['ChromeUi']>
type ChartLogo = Instance<typeof import('./logo-feature')['ChartLogo']>
type BottomBar = Instance<typeof import('./bottom-bar-feature')['BottomBar']>
type RightBar = Instance<typeof import('./right-bar-feature')['RightBar']>
// The parts that open on demand (src/api/ui/): the right-click menus, the bar over a selection, the dialogs.
type Menus = typeof import('./ui/menus-feature')
type SelectionBar = Instance<typeof import('./ui/selection-bar-feature')['SelectionBar']>
type Dialogs = typeof import('./ui/dialogs-feature')
export type Chunk = 'topBar' | 'logo' | 'bottomBar' | 'rightBar' | 'menus' | 'selectionBar' | 'dialogs' | 'providerPicker' | 'providerExpiry' | 'adapters' | 'symbolSearch' | 'rowButtons' | 'scripts' | 'scriptEditor'

/** A chart in a workspace's grid (initWorkspace): its bars, menus and dialogs go in `layer`, a layer over the whole
 *  workspace, and the workspace keeps the room they take round its grid. */
export interface ChartFrame {
  layer: HTMLElement
  attach(chrome: ChartChrome): void
  room(top: number, right: number, bottom: number, left: number): void
  /** How much of the chart's left edge the workspace's drawing sidebar floats over (px). */
  covered(): number
  /** The symbol, period, theme or styles changed. */
  changed(): void
  /** The top bar's 'layout' and 'desktops' buttons: their icon, name, text and whether their menu is open. */
  item(name: 'layout' | 'desktops'): { icon: string; label: string; text: string; open: boolean }
  press(name: 'layout' | 'desktops', button: HTMLElement): void
}

export const layoutsKey = (container: HTMLElement): string => `candl-charts.layouts.v1${container.id ? `.${container.id}` : ''}`

const keptIn = (key: string): boolean => {
  try {
    return !!localStorage.getItem(key)
  } catch {
    return false
  }
}

/** The frame a workspace made for a chart's container, read when the chart is made. */
export const frames = new WeakMap<HTMLElement, ChartFrame>()

// What the chart hands the room-keeping and the chunks it brings in.
export interface ChromeHost {
  frame?: ChartFrame
  // The chart itself: the bars and the menus work through its public methods.
  chart: import('./chart').Chart
  container: HTMLElement
  // The box the chart draws in.
  host: HTMLElement
  surface: import('../surface/chart-surface').ChartSurface
  crosshair: import('../surface/layers/crosshair-layer').CrosshairLayer
  indicators: import('../indicators/indicator-layer').IndicatorLayer
  controls: import('./controls').ChartControls
  cleared: Promise<boolean>
  events: ChartEvents
  disposed(): boolean
  // Whether a data loader is set.
  hasLoader(): boolean
  theme(): ChartTheme
  colors(): ChartColors
  // The drawing sidebar, once it is there.
  sidebar(): import('./drawing-toolbar').DrawingToolbar | null
  // The drawing tools, once loaded: the right bar's list selects a drawing with them.
  drawings(): import('../drawings/drawing-layer').DrawingLayer | null
  // The chart's box moved: redraw at its size and place the buttons again.
  relayout(): void
  // The script engine (the built-ins' and the saved scripts'), fetched when first needed; false when it failed.
  runtime(): Promise<boolean>
}

// The room round the chart (top bar, bottom bar, drawing sidebar, right bar) and the chunks
// that fill it (the bars, the indicator menu, the logo), each fetched when first needed.
export class ChartChrome {
  settings: TopBarSettings = defaultTopBar()
  bottom: BottomBarSettings = { show: false, ranges: {}, goTo: true, clock: true }
  right: RightBarSettings = { show: false, items: ['layers'], open: null }
  readonly menuOptions: IndicatorMenuOptions
  // openIndicatorMenu was called before the chunk arrived; with the indicator whose code the legend's { } asked for.
  openPending = false
  scriptPending: string | null = null
  private sidebarRoom: boolean
  private ui: ChromeUi | null = null
  private loaded: Promise<boolean> | null = null
  private logoSettings: LogoSettings
  private logo: ChartLogo | null = null
  private logoLoad: Promise<boolean> | null = null
  private bottomBar: BottomBar | null = null
  private rightBar: RightBar | null = null
  private readonly loads: Partial<Record<Chunk, Promise<boolean> | null>> = {}
  private readonly parts: Partial<Record<Chunk, Promise<unknown>>> = {}
  private selection: SelectionBar | null = null
  // The drawing tools' settings kit, from their chunk once loaded.
  kit: typeof import('./drawing-feature')['drawingKit'] | null = null
  private readonly off: () => void
  // What the open menus and dialogs do when the chart goes: close.
  readonly closers = new Set<() => void>()

  constructor(readonly host: ChromeHost, readonly options: ChartOptions, sidebar: boolean) {
    this.menuOptions = options.indicatorMenu ?? {}
    this.sidebarRoom = sidebar
    this.settings = resolveTopBar(this.settings, options.topBar)
    this.bottom = resolveBottomBar(this.bottom, options.bottomBar)
    this.right = resolveRightBar(this.right, options.rightBar)
    this.logoSettings = resolveLogo({ ...DEFAULT_LOGO }, options.logo)
    this.place()
    this.sync()
    if (this.settings.show) void this.load()
    // A right-click on the chart opens its menu (the menus' chunk, fetched on the first one); a selection, the bar over it.
    const menu = (event: MouseEvent): void => {
      if (options.contextMenu === false) return
      event.preventDefault()
      void this.part<Menus>('menus', () => import('./ui/menus-feature')).then((menus) => menus?.openMenu(this, event))
    }
    host.host.addEventListener('contextmenu', menu)
    this.off = () => host.host.removeEventListener('contextmenu', menu)
    host.indicators.onSelect(() => this.selected())
    host.frame?.attach(this)
    // A workspace this container kept opens again.
    const kept = !options.layouts || host.frame ? undefined : typeof options.layouts === 'object' ? options.layouts.desktops ?? {} : {}
    if (kept && (kept.load || (kept.storage !== false && keptIn(kept.key ?? layoutsKey(host.container))))) {
      void import('../workspace/from-chart').then((module) => module.workspaceFromChart(host.chart, { restore: true }))
    }
    // Adapters give the providers and the bars; with none and no data loader, the chart says there is no data.
    if (options.adapters?.length) attachAdapters(this)
    else {
      setTimeout(() => {
        if (!host.disposed() && !host.hasLoader()) setEmpty(host.host, host.theme(), { title: words().noData, text: words().noDataHint })
      }, 0)
    }
  }

  // A part's chunk; null when it failed (the next call tries again).
  part<T>(chunk: Chunk, load: () => Promise<T>): Promise<T | null> {
    let got: T | null = null
    return (this.parts[chunk] ??= this.fetch(load, chunk, (feature) => {
      got = feature
    }, () => delete this.parts[chunk]).then(() => got)) as Promise<T | null>
  }

  // The dialogs: chart settings, an indicator's or a drawing's settings.
  dialog(open: (dialogs: Dialogs) => void): void {
    void this.part<Dialogs>('dialogs', () => import('./ui/dialogs-feature')).then((dialogs) => dialogs && open(dialogs))
  }

  // A drawing or an indicator was picked or let go: the bar over it shows or goes.
  selected(): void {
    // The Layers panel marks what is picked.
    this.rightBar?.refresh()
    if (this.selection) this.selection.update()
    else if (this.options.selectionBar !== false && (this.host.indicators.getSelected() || this.host.drawings()?.getSelectedIds().length)) {
      void this.part('selectionBar', () => import('./ui/selection-bar-feature')).then((feature) => {
        this.selection ??= feature && new feature.SelectionBar(this)
        this.selection?.update()
      })
    }
  }

  // False when a part failed to load.
  ready(): Promise<boolean> {
    return Promise.all([this.loaded, this.logoLoad, this.loads.bottomBar, this.loads.rightBar]).then((parts) => !parts.includes(false))
  }

  getTopBar(): TopBarSettings {
    return { ...this.settings, items: [...this.settings.items], periods: this.settings.periods.map((period) => ({ ...period })) }
  }

  setTopBar(options: boolean | TopBarOptions): void {
    this.settings = resolveTopBar(this.settings, options)
    this.place()
    if (this.ui) this.ui.update()
    else if (this.settings.show) void this.load()
  }

  getBottomBar(): BottomBarSettings {
    return structuredClone(this.bottom)
  }

  setBottomBar(options: boolean | BottomBarOptions): void {
    this.bottom = resolveBottomBar(this.bottom, options)
    this.sync()
  }

  getRightBar(): RightBarSettings {
    return structuredClone(this.right)
  }

  setRightBar(options: boolean | RightBarOptions): void {
    this.right = resolveRightBar(this.right, options)
    this.sync()
  }

  openMenu(): void {
    if (this.ui) this.ui.open()
    else {
      this.openPending = true
      void this.load()
    }
  }

  // The legend row's { }: a built-in's or a saved script's code in the indicator popup's editor; a function's (or any,
  // with the editor off) read-only, in a window of its own.
  openSource(id: string): void {
    const instance = this.host.indicators.instances.find((entry) => entry.uid === id)
    if (!instance) return
    if (instance.id.startsWith('user:') || this.menuOptions.editor === false) this.dialog((dialogs) => dialogs.openIndicatorSource(this, id))
    else if (this.ui) this.ui.openScript(id)
    else {
      this.scriptPending = id
      this.openMenu()
    }
  }

  closeMenu(): void {
    this.openPending = false
    this.scriptPending = null
    this.ui?.close()
  }

  getLogo(): LogoSettings {
    return { ...this.logoSettings }
  }

  setLogo(options: LogoOptions): void {
    this.logoSettings = resolveLogo(this.logoSettings, options)
    this.sync()
  }

  placeLogo(): void {
    this.logo?.place()
  }

  picture(canvas: HTMLCanvasElement): HTMLCanvasElement {
    return this.logo ? this.logo.picture(canvas, this.host.theme(), this.host.colors().text) : canvas
  }

  changed(): void {
    this.rightBar?.refresh()
  }

  // The theme, styles, period or a bar's settings changed.
  sync(): void {
    this.ui?.sync()
    const { host } = this
    const theme = host.theme()
    const colors = host.colors()
    host.sidebar()?.setTheme(theme, colors)
    if (this.logo) this.logo.update(this.logoSettings, theme, colors)
    else if (this.logoSettings.show) {
      this.logoLoad ??= this.fetch(() => import('./logo-feature'), 'logo', (feature) => {
        this.logo = new feature.ChartLogo(host.host, host.surface)
      }, () => {
        this.logoLoad = null
      })
    }
    this.bottomBar = this.bar('bottomBar', this.bottom, this.bottomBar, () => import('./bottom-bar-feature').then((feature) => new feature.BottomBar(host.container, host.chart)))
    this.rightBar = this.bar('rightBar', this.right, this.rightBar, () => import('./right-bar-feature').then((feature) => new feature.RightBar(this)))
    this.place()
    host.frame?.changed()
  }

  setSidebarRoom(on: boolean): void {
    this.sidebarRoom = on
    this.place()
  }

  destroy(): void {
    this.off()
    for (const close of [...this.closers]) close()
    this.selection?.destroy()
    this.logo?.destroy()
    this.ui?.destroy()
    this.bottomBar?.destroy()
    this.rightBar?.destroy()
    this.ui = this.logo = this.bottomBar = this.rightBar = this.selection = null
  }

  // The chart's box, inside the bars.
  place(): void {
    const top = this.settings.show ? TOP_BAR_HEIGHT : 0
    const bottom = this.bottom.show ? BOTTOM_BAR_HEIGHT : 0
    const right = this.right.show ? RIGHT_BAR_WIDTH + (this.right.items.includes(this.right.open as never) ? RIGHT_PANEL_WIDTH : 0) : 0
    // The chart draws under the sidebar, which floats over its left edge: the legend, the watermark and the logo start past it.
    const sidebar = this.host.sidebar()?.element
    if (sidebar) [sidebar.style.top, sidebar.style.bottom] = [`${top}px`, `${bottom}px`]
    const { surface, crosshair, frame } = this.host
    // In a workspace the bars are round its grid, not over this chart; its sidebar floats over the charts at its left.
    frame?.room(top, right, bottom, this.sidebarRoom ? TOOLBAR_WIDTH : 0)
    const covered = frame ? frame.covered() : this.sidebarRoom ? TOOLBAR_WIDTH : 0
    const inset = covered ? covered + 4 : 8
    crosshair.inset = inset
    surface.setWatermarkInset(inset)
    surface.setCoveredLeft(inset - 8)
    this.logo?.setLeft(inset + 6)
    this.bottomBar?.place(this.sidebarRoom ? TOOLBAR_WIDTH : 0, right)
    this.rightBar?.place(top)
    const style = this.host.host.style
    const box = (frame ? [0, 0, 0, 0] : [top, right, bottom, 0]).map((px) => `${px}px`)
    if ([style.top, style.right, style.bottom, style.left].join() === box.join()) return
    ;[style.top, style.right, style.bottom, style.left] = box
    this.host.relayout()
  }

  // A bar as its settings say: fetched the first time it shows.
  private bar<T extends BottomBar | RightBar>(name: 'bottomBar' | 'rightBar', settings: BottomBarSettings | RightBarSettings, made: T | null, make: () => Promise<T>): T | null {
    if (!settings.show) {
      made?.destroy()
      this.loads[name] = null
      return null
    }
    made?.update(settings as never, this.host.theme(), this.host.colors())
    this.loads[name] ??= this.fetch(make, name, (bar) => {
      if (name === 'bottomBar') this.bottomBar = bar as BottomBar
      else this.rightBar = bar as RightBar
    }, () => {
      this.loads[name] = null
      if (name === 'bottomBar') this.bottom = { ...this.bottom, show: false }
      else this.right = { ...this.right, show: false }
    })
    return made
  }

  private load(): Promise<boolean> {
    this.loaded ??= this.fetch(() => import('./top-bar-feature'), 'topBar', (feature) => {
      this.ui = new feature.ChromeUi(this)
    }, () => {
      this.loaded = null
      this.settings = { ...this.settings, show: false }
      this.place()
    })
    return this.loaded
  }

  // A chunk; a failure warns, undoes, emits 'error', and the next call tries again.
  private fetch<T>(load: () => Promise<T>, chunk: Chunk, use: (feature: T) => void, undo: () => void): Promise<boolean> {
    const { host } = this
    return host.cleared.then((ok) => ok && load().then((feature) => {
      if (host.disposed()) return false
      use(feature)
      this.sync()
      return true
    }, (error: unknown) => {
      console.warn(`[candl-charts] the ${chunk} chunk failed to load`, error)
      if (host.disposed()) return false
      undo()
      this.place()
      host.events.emit('error', { phase: 'chunk', chunk, error })
      return false
    }))
  }
}
