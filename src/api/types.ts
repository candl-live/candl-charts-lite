/** One bar, as a data loader hands it to the chart. Times are epoch milliseconds. */
export interface BarData {
  timestamp: number
  open: number
  high: number
  low: number
  close: number
  volume?: number
}

export type PeriodType = 'second' | 'minute' | 'hour' | 'day' | 'week' | 'month' | 'year'

/** A bar's length: `{ span: 15, type: 'minute' }` is a 15-minute bar. */
export interface Period {
  span: number
  type: PeriodType
}

/** The market the chart shows. Only `ticker` is required; anything else is kept and handed back to the loader. */
export interface SymbolInfo {
  ticker: string
  /** The market's name, e.g. 'Bitcoin / TetherUS': the legend and the watermark show it in place of the ticker. */
  name?: string
  /** Where it trades, shown after the name in the legend. */
  exchange?: string
  /** An image URL for the market's logo, shown before the ticker in the top bar. */
  logo?: string
  /** Decimals on the price axis and the last-price tag (default 2). */
  pricePrecision?: number
  /** The exchange's IANA time zone, e.g. 'Asia/Kolkata': session breaks fall on its days (else on the chart's). */
  timezone?: string
  /** The regular session in `timezone`, 'HHMM-HHMM' (e.g. '0915-1530'): a session break falls where it opens. */
  session?: string
  [key: string]: unknown
}

/** Why the chart is asking for bars: the first load, older bars (scrolling left) or newer bars. */
export type DataLoadType = 'init' | 'forward' | 'backward'

/** Whether there is more to load: `true`/`false` for older bars, or each direction on its own. */
export type DataLoadMore = boolean | { backward?: boolean; forward?: boolean }

export interface DataLoaderGetBarsParams {
  type: DataLoadType
  /** For 'backward', the oldest bar's timestamp (load bars before it); for 'forward', the newest's; null for 'init'. */
  timestamp: number | null
  symbol: SymbolInfo
  period: Period
  callback: (data: BarData[], more?: DataLoadMore) => void
}

export interface DataLoaderSubscribeBarParams {
  symbol: SymbolInfo
  period: Period
  /** A bar that is new, or the current bar changed. */
  callback: (data: BarData) => void
}

export type DataLoaderUnsubscribeBarParams = Omit<DataLoaderSubscribeBarParams, 'callback'>

/** Where the chart gets its bars. Only getBars is required; subscribeBar and unsubscribeBar add live updates. */
export interface DataLoader {
  getBars: (params: DataLoaderGetBarsParams) => void | Promise<void>
  subscribeBar?: (params: DataLoaderSubscribeBarParams) => void
  unsubscribeBar?: (params: DataLoaderUnsubscribeBarParams) => void
}

export type ChartTheme = 'light' | 'dark'

export interface ChartOptions {
  /** 'light' (default) or 'dark'. */
  theme?: ChartTheme
  /** The legend at the top left: true/false, or { symbol, period, exchange, open, high, low, close, change, volume } each true/false. */
  legend?: import('./options').LegendOptions
  /** The crosshair: true/false, or { horizontalLine, verticalLine, priceLabel, timeLabel } each true/false. */
  crosshair?: import('./options').CrosshairOptions
  /** Drawing tools: which may be used, the magnet, the keyboard, and callbacks (see setDrawingTool). */
  drawings?: import('./drawings').DrawingOptions
  /** Holding the mouse on a bar shows its open, high, low, close, change and volume in a card. Default true. */
  barDetails?: boolean
  /** How the chart looks (see setStyles). */
  styles?: import('./styles').ChartStylesInput
  /** The hover buttons over the chart and its indicator panes (see setControls). */
  controls?: import('./controls').ControlsOptions
  /** How long the data loader has to answer, whether a failed load is tried again, and the spinner while the first bars load. */
  loading?: import('./loading').LoadingOptions
  /** The bar along the top: the market, periods, chart type, the indicator menu, a picture of the chart, full screen, your own buttons. Default off (see setTopBar). */
  topBar?: boolean | import('./top-bar-options').TopBarOptions
  /** Which indicators the indicator menu lists (see openIndicatorMenu and setIndicatorMenu). */
  indicatorMenu?: import('./top-bar-options').IndicatorMenuOptions
  /** The CandL logo at the chart's bottom left, a link to candl.live: true (default), false, or { show, link }. The licence asks that it stays shown and linked. */
  logo?: import('./logo').LogoOptions
  /** The bar under the chart: range buttons (1D to All), Go to and a UTC clock. Default off (see setBottomBar). */
  bottomBar?: boolean | import('./top-bar-options').BottomBarOptions
  /** The bar down the right edge, with Layers: what is on the chart. Default off (see setRightBar). */
  rightBar?: boolean | import('./top-bar-options').RightBarOptions
  /** The right-click menus on the chart, its price axis, drawings and indicators: true (default), false, or which and what to leave out. */
  contextMenu?: boolean | import('./ui-options').ContextMenuOptions
  /** The bar over a selected drawing or indicator (colour, width, style, settings, lock, delete…). Default true. */
  selectionBar?: boolean
  /**
   * Where the markets and bars come from: installed adapter packages' exports, e.g.
   * `[cryptoMarkets()]` (see docs/adapters.md). Without them the chart has no providers and no data.
   */
  adapters?: readonly import('./adapters/types').ChartAdapter[]
  /** The API_PROVIDER_KEY picker in the top bar: the adapters' providers and their keys, saved in this browser only. On when a provider has fields or a login. */
  apiProviderKey?: boolean | import('./ui-options').ApiProviderKeyOptions
  /** The symbol search, opened by the top bar's market: the adapters' providers' markets. On with adapters; false for none. topBar.onSymbolClick wins over it. */
  symbolSearch?: boolean | import('./adapters/types').SymbolSearchOptions
  /**
   * Anonymous usage counts, sent to CandL (see NOTICE and the README's "Usage counts"): that a page used the package,
   * and which drawing tools, built-in indicators and markets were used. Always on (the licence asks for it): this
   * only says where they are sent, which CandL's own tests use.
   */
  telemetry?: { endpoint?: string }
  /**
   * Layouts and desktops on a chart of its own: with `topBar`, the layout button and the desktops menu, whose use
   * turns this chart into a workspace of several charts (this chart as chart 1; see toWorkspace), and the workspace
   * this container kept opens again next time. Off by default. Read at init.
   */
  layouts?: boolean | LayoutsOptions
}

export interface LayoutsOptions {
  /** Told the workspace once the chart has turned into it (the chart is disposed by then). */
  onWorkspace?: (workspace: import('../workspace/workspace').Workspace) => void
  /** Where the workspace keeps its desktops. Default: localStorage under `candl-charts.layouts.v1.<the container's id>`. */
  desktops?: import('../workspace/workspace').WorkspaceDesktopsOptions
  /** What its charts share at first. Default: nothing. */
  sync?: Partial<import('../workspace/sync').LayoutSync>
}
