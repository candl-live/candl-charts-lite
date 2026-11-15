import type { DrawingLineStyle, DrawingPoint } from './common'
import type { DrawingBase } from './drawing-base'

/** What a VWAP averages (the usual Source). */
export type VwapSource = 'hlc3' | 'hl2' | 'ohlc4' | 'hlcc4' | 'open' | 'high' | 'low' | 'close'
export type VwapBandsMode = 'stdev' | 'percentage'

/** One of an Anchored VWAP's three bands; every part absent until set. */
export interface VwapBandSettings {
  /** Drawn (absent: band 1 on, bands 2 and 3 off). */
  on?: boolean
  /** σ (or percent) from the VWAP (absent: the band's number, 1, 2 or 3). */
  multiplier?: number
  /** Its upper and lower lines (absent: on, the line colour at 50%, 1px, solid). */
  upperOn?: boolean
  upperColor?: string
  upperWidth?: number
  upperStyle?: DrawingLineStyle
  upperOpacity?: number
  lowerOn?: boolean
  lowerColor?: string
  lowerWidth?: number
  lowerStyle?: DrawingLineStyle
  lowerOpacity?: number
  /** The fill between them (absent: on, the line colour at 8%). */
  fillOn?: boolean
  fillColor?: string
  fillOpacity?: number
}

/** A VWAP (with σ bands) from the candle nearest `anchor` to the newest one. */
export interface AnchoredVwapDrawing extends DrawingBase {
  kind: 'anchored-vwap'
  anchor: DrawingPoint
  /** Inputs (absent: typical price (H+L+C)/3, standard-deviation bands). */
  source?: VwapSource
  bandsMode?: VwapBandsMode
  /** Bands #1–#3 (absent or short: defaults). */
  bands?: VwapBandSettings[]
  /** The "AVWAP <price>" tag at the newest candle (absent: on). */
  priceLabel?: boolean
}

/** A support/resistance zone around `anchor.price` that counts the times price touched it. */
export interface SmartLevelDrawing extends DrawingBase {
  kind: 'smart-level'
  anchor: DrawingPoint
  /** The zone's whole height as a percentage of its price (0.4: ±0.2%). */
  heightPercent: number
  /** Zone background (absent: on, the line colour, shaded by touches up to 35%). */
  zoneBackground?: boolean
  zoneColor?: string
  /** The shade at FULL_TOUCHES touches; fewer touches shade it less. */
  zoneOpacity?: number
  /** The touch count tag at the left (absent: on). */
  touchLabels?: boolean
  /** The price tag at the right (absent: on). */
  priceLabel?: boolean
}

export type VolumeRowsLayout = 'count' | 'size'
export type VolumeProfileMode = 'up-down' | 'total' | 'delta'

/**
 * A volume-by-price profile of the candles between a and b, over the box's
 * prices (the usual Fixed Range Volume Profile). Every setting is absent
 * until set; absent, it draws as it always did: 24 rows of total volume in
 * the line colour across the whole box, the POC dashed.
 */
export interface VolumeXRayDrawing extends DrawingBase {
  kind: 'volume-xray'
  a: DrawingPoint
  b: DrawingPoint
  // Inputs.
  rowsLayout?: VolumeRowsLayout
  /** Rows when the layout is 'count' (24). */
  rowCount?: number
  /** Each row's price height when the layout is 'size' (the box's 24th). */
  rowSize?: number
  volumeMode?: VolumeProfileMode
  /** The share of volume the value area holds, % (70). */
  valueAreaPercent?: number
  /** The POC, VAH and VAL lines run on to the plot's right edge. */
  extendRight?: boolean
  // Style.
  /** Each row's volume printed at its bar's end. */
  showValues?: boolean
  /** The longest bar's length, % of the box's width (100). */
  profileWidth?: number
  /** Which side the bars grow from ('left'). */
  placement?: 'left' | 'right'
  /** Up and down volume (absent: the line colour and the theme's down, at 35%). */
  upColor?: string
  upOpacity?: number
  downColor?: string
  downOpacity?: number
  /** The value area's rows (absent: as up / down). */
  valueAreaUpColor?: string
  valueAreaUpOpacity?: number
  valueAreaDownColor?: string
  valueAreaDownOpacity?: number
  /** Point of control (absent: on, the line colour, 1px dashed). */
  pocOn?: boolean
  pocColor?: string
  pocWidth?: number
  pocStyle?: DrawingLineStyle
  /** Value area high and low (absent: off, the line colour, 1px dashed). */
  vahOn?: boolean
  vahColor?: string
  vahWidth?: number
  vahStyle?: DrawingLineStyle
  valOn?: boolean
  valColor?: string
  valWidth?: number
  valStyle?: DrawingLineStyle
  /** The box's outline (absent: on, the drawing's own line). */
  boxOn?: boolean
  boxColor?: string
  boxWidth?: number
  boxStyle?: DrawingLineStyle
  boxOpacity?: number
}
