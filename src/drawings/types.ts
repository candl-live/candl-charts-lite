import type { IntervalVisibility } from '../chart/interval-visibility'

export type DrawingTool =
  | 'crosshair'
  | 'arrow'
  | 'trend-line'
  | 'parallel-channel'
  | 'fibonacci-retracement'
  | 'fibonacci-extension'
  | 'fibonacci-time-zones'
  | 'elliott-impulse'
  | 'elliott-corrective'
  | 'elliott-triangle'
  | 'elliott-double-combo'
  | 'elliott-triple-combo'
  | 'long-position'
  | 'short-position'
  | 'vertical-line'
  | 'horizontal-line'
  | 'measure'
  | 'price-range'
  | 'date-range'
  | 'date-price-range'
  | 'sigma-tape'
  | 'anchored-vwap'
  | 'smart-level'
  | 'volume-xray'
  | 'ray'
  | 'extended-line'
  | 'horizontal-ray'
  | 'info-line'
  | 'cross-line'
  | 'trend-angle'
  | 'disjoint-channel'
  | 'flat-channel'
  | 'regression-channel'
  | 'pitchfork'
  | 'schiff-pitchfork'
  | 'modified-schiff-pitchfork'
  | 'inside-pitchfork'
  | 'gann-fan'
  | 'gann-box'
  | 'rectangle'
  | 'rotated-rectangle'
  | 'ellipse'
  | 'circle'
  | 'triangle'
  | 'arc'
  | 'curve'
  | 'polyline'
  | 'arrow-line'
  | 'brush'
  | 'fibonacci-speed-fan'
  | 'fibonacci-channel'
  | 'fibonacci-circle'
  | 'fibonacci-time-extension'
  | 'fibonacci-wedge'
  | 'abcd-pattern'
  | 'xabcd-pattern'
  | 'cypher-pattern'
  | 'head-and-shoulders'
  | 'three-drives'
  | 'triangle-pattern'
  | 'forecast'
  | 'bars-pattern'
  | 'ghost-feed'
  | 'text'
  | 'note'
  | 'callout'
  | 'comment'
  | 'price-label'
  | 'signpost'
  | 'arrow-marker-up'
  | 'arrow-marker-down'
  | 'flag'

export type DrawingKind = Exclude<DrawingTool, 'crosshair' | 'arrow' | 'measure'>
export type DrawingLineStyle = 'solid' | 'dashed' | 'dotted'

export interface DrawingPoint {
  time: number
  price: number
}

interface DrawingBase {
  id: string
  kind: DrawingKind
  /** User-assigned display name (the pencil-edit field in the settings dialog
   *  header). Absent means the tool's default label is shown instead. */
  name?: string
  lineColor: string
  lineOpacity: number
  lineWidth: number
  lineStyle: DrawingLineStyle
  locked: boolean
  /** Hidden from the chart (the Layers panel's eye); it stays listed there. */
  hidden?: boolean
  /** The indicator pane it's drawn on (that indicator's uid); absent: the price chart. */
  pane?: string
  /** Its group in the Layers panel. A group's drawings share a pane and sit
   *  together in the drawing order; the group ends when its last one leaves. */
  group?: DrawingGroupRef
  /** Which chart intervals it shows on (absent: all). */
  intervalVisibility?: IntervalVisibility
  /** The interval `intervalVisibility` is relative to. Elliott waves: the one
   *  they were drawn on, unless the option was chosen later. */
  createdIntervalMs?: number
  /** Per-resolution visibility (the Elliott settings dialog); when present it
   *  takes over from intervalVisibility. */
  resolutionVisibility?: ResolutionVisibility
}

export interface DrawingGroupRef {
  id: string
  name: string
}

export interface TrendLineDrawing extends DrawingBase, DrawingTextFields {
  kind: 'trend-line'
  a: DrawingPoint
  b: DrawingPoint
  extendLeft?: boolean
  extendRight?: boolean
  /** A dot at the line's middle. */
  middlePoint?: boolean
  /** Each end's price in a tag beside it. */
  priceLabels?: boolean
  /** How each end is drawn (absent: plain). */
  leftEnd?: LineEnd
  rightEnd?: LineEnd
  /** What the stats box beside the line reads (absent or empty: no box). */
  stats?: LineStat[]
  /** Where along the line the stats box sits (absent: right). */
  statsPosition?: TextHAlign
  /** Stats show without hovering or selecting the line. */
  alwaysShowStats?: boolean
}

/** How a line's end is drawn. */
export type LineEnd = 'normal' | 'arrow'

/** One reading a line's stats box can show. */
export type LineStat = 'price-range' | 'percent-change' | 'pips' | 'bars' | 'date-range' | 'distance' | 'angle'

export interface ParallelChannelDrawing extends DrawingBase, DrawingTextFields {
  kind: 'parallel-channel'
  a: DrawingPoint
  b: DrawingPoint
  offsetPrice: number
  fillColor: string
  fillOpacity: number
  midline: boolean
  // Settings extras, absent on a new channel.
  /** The middle line's own style (absent: the line's colour and width, dashed). */
  midColor?: string
  midWidth?: number
  midStyle?: DrawingLineStyle
  extendLeft?: boolean
  extendRight?: boolean
  /** Each edge's end prices in tags. */
  priceLabels?: boolean
}

export interface FibonacciRetracementDrawing extends DrawingBase {
  kind: 'fibonacci-retracement'
  a: DrawingPoint
  b: DrawingPoint
  /** 0% sits at the second point (b) and the levels are measured back from
   *  it: the usual retracement reading, on every new drawing. Absent on ones
   *  drawn before, which keep 0% at a. */
  zeroAtEnd?: boolean
  /** Per-level styling. Missing on legacy persisted drawings and normalized on use. */
  levels?: FibonacciLevel[]
  /** Legacy single-colour fields retained for persisted drawing compatibility. */
  fillColor: string
  fillOpacity: number
  multicolor?: boolean
  /** Fill bands off. Absent means on, so persisted drawings keep their fills. */
  fillsHidden?: boolean
  /** Level lines (and their labels) off; fills keep painting. */
  linesHidden?: boolean
  extendLeft?: boolean
  extendRight?: boolean
}

export interface FibonacciExtensionDrawing extends DrawingBase {
  kind: 'fibonacci-extension'
  /** Start and end of the measured move. */
  a: DrawingPoint
  b: DrawingPoint
  /** End of the retracement and origin of the projected levels. */
  c: DrawingPoint
  levels?: FibonacciLevel[]
  /** Legacy-compatible shared fill fields; per-level colours are stored in levels. */
  fillColor: string
  fillOpacity: number
  multicolor?: boolean
  /** Fill bands off. Absent means on, so persisted drawings keep their fills. */
  fillsHidden?: boolean
  /** Level lines (and their labels) off; fills keep painting. */
  linesHidden?: boolean
  extendLeft?: boolean
  extendRight?: boolean
}

export type FibonacciDrawing = FibonacciRetracementDrawing | FibonacciExtensionDrawing

/**
 * The 15 Elliott wave degrees (R.N. Elliott's standard scale, largest to
 * smallest), each with its own numbering alphabet + label decoration. Three
 * repeating "families" of 3 (circled / parenthesized / plain) share the same
 * numeral alphabet — e.g. Supermillennium/Primary/Micro all render impulse
 * points as circled 1-5 — so degree groups are visually distinguished mainly
 * by which family a chart is using at a given zoom, same as the usual layout
 * table (Prechter & Frost, "Elliott Wave Principle").
 */
export type WaveDegree =
  | 'supermillennium' | 'millennium' | 'submillennium'
  | 'grand-supercycle' | 'supercycle' | 'cycle'
  | 'primary' | 'intermediate' | 'minor'
  | 'minute' | 'minuette' | 'subminuette'
  | 'micro' | 'submicro' | 'miniscule'

/** Impulse numerals 1-5 / I-V / i-v; corrective letters follow: arabic -> A-C, either roman style -> a-c. */
export type WaveNumeralStyle = 'arabic' | 'roman-upper' | 'roman-lower'
/** How a label is decorated: a filled badge, "(x)", or bare "x". */
export type WaveBadgeStyle = 'circled' | 'parenthesized' | 'plain'

export interface WaveDegreeDef {
  id: WaveDegree
  name: string
  numeralStyle: WaveNumeralStyle
  badgeStyle: WaveBadgeStyle
  /** Label font size in px. Steps down by 2px with each numeral-alphabet
   * family (see class doc above) so a smaller/finer degree renders a
   * smaller label, matching the default 'minor' degree to the historical
   * fixed 14px size (bumped +2px from the original 12px across every
   * degree on 2026-09-08 for readability). */
  fontSizePx: number
}

/** Largest to smallest, exactly matching the standard reference table. */
export const WAVE_DEGREES: readonly WaveDegreeDef[] = [
  { id: 'supermillennium', name: 'Supermillennium', numeralStyle: 'arabic', badgeStyle: 'circled', fontSizePx: 18 },
  { id: 'millennium', name: 'Millennium', numeralStyle: 'arabic', badgeStyle: 'parenthesized', fontSizePx: 18 },
  { id: 'submillennium', name: 'Submillennium', numeralStyle: 'arabic', badgeStyle: 'plain', fontSizePx: 18 },
  { id: 'grand-supercycle', name: 'Grand Supercycle', numeralStyle: 'roman-upper', badgeStyle: 'circled', fontSizePx: 16 },
  { id: 'supercycle', name: 'Supercycle', numeralStyle: 'roman-upper', badgeStyle: 'parenthesized', fontSizePx: 16 },
  { id: 'cycle', name: 'Cycle', numeralStyle: 'roman-upper', badgeStyle: 'plain', fontSizePx: 16 },
  { id: 'primary', name: 'Primary', numeralStyle: 'arabic', badgeStyle: 'circled', fontSizePx: 14 },
  { id: 'intermediate', name: 'Intermediate', numeralStyle: 'arabic', badgeStyle: 'parenthesized', fontSizePx: 14 },
  { id: 'minor', name: 'Minor', numeralStyle: 'arabic', badgeStyle: 'plain', fontSizePx: 14 },
  { id: 'minute', name: 'Minute', numeralStyle: 'roman-lower', badgeStyle: 'circled', fontSizePx: 12 },
  { id: 'minuette', name: 'Minuette', numeralStyle: 'roman-lower', badgeStyle: 'parenthesized', fontSizePx: 12 },
  { id: 'subminuette', name: 'Subminuette', numeralStyle: 'roman-lower', badgeStyle: 'plain', fontSizePx: 12 },
  { id: 'micro', name: 'Micro', numeralStyle: 'arabic', badgeStyle: 'circled', fontSizePx: 10 },
  { id: 'submicro', name: 'Submicro', numeralStyle: 'arabic', badgeStyle: 'parenthesized', fontSizePx: 10 },
  { id: 'miniscule', name: 'Miniscule', numeralStyle: 'arabic', badgeStyle: 'plain', fontSizePx: 10 },
]

export const WAVE_DEGREE_BY_ID: Record<WaveDegree, WaveDegreeDef> = Object.fromEntries(
  WAVE_DEGREES.map((degree) => [degree.id, degree]),
) as Record<WaveDegree, WaveDegreeDef>

/** Which chart intervals a drawing stays visible on (see chart/interval-visibility). */
export { INTERVAL_VISIBILITY_LABELS, type IntervalVisibility } from '../chart/interval-visibility'

export {
  RESOLUTION_BAND_BOUNDS, RESOLUTION_BAND_LABELS, classifyIntervalMs, defaultResolutionVisibility, isResolutionVisibility, isResolutionVisible,
  type ResolutionBand, type ResolutionVisibility, type ResolutionVisibilityRange,
} from '../chart/resolution-visibility'
import type { ResolutionVisibility } from '../chart/resolution-visibility'

interface ElliottWaveBase extends DrawingBase {
  /** Grows by one on each click until it reaches the tool's required count
   *  (see ELLIOTT_POINT_COUNT), then the drawing commits. points[0] is the
   *  wave origin (labelled "0", shown only on hover); points[1..] carry the
   *  degree's impulse numerals or corrective letters. */
  points: DrawingPoint[]
  degree: WaveDegree
  intervalVisibility: IntervalVisibility
  /** The chart interval (ms) this wave was drawn on — the reference point intervalVisibility compares the current chart interval against. */
  createdIntervalMs: number
  /** Per-resolution-band visibility, set once the settings dialog's
   *  Visibility tab is touched. Takes over from intervalVisibility when
   *  present; absent means intervalVisibility still governs (see isVisibleNow). */
  resolutionVisibility?: ResolutionVisibility
  /** Connecting line off; wave-point labels keep painting. Absent means on,
   *  so persisted drawings keep their line. */
  linesHidden?: boolean
}

export interface ElliottImpulseDrawing extends ElliottWaveBase {
  kind: 'elliott-impulse'
}

export interface ElliottCorrectiveDrawing extends ElliottWaveBase {
  kind: 'elliott-corrective'
}

/** 5-point corrective structure (contracting/expanding/running triangle), A-B-C-D-E. */
export interface ElliottTriangleDrawing extends ElliottWaveBase {
  kind: 'elliott-triangle'
}

/** Two corrective legs joined by one X wave: W-X-Y. */
export interface ElliottDoubleComboDrawing extends ElliottWaveBase {
  kind: 'elliott-double-combo'
}

/** Three corrective legs joined by two X waves: W-X-Y-X-Z (the connector
 *  label "X" is conventionally reused for both joins, per Elliott notation). */
export interface ElliottTripleComboDrawing extends ElliottWaveBase {
  kind: 'elliott-triple-combo'
}

export type ElliottWaveDrawing =
  | ElliottImpulseDrawing
  | ElliottCorrectiveDrawing
  | ElliottTriangleDrawing
  | ElliottDoubleComboDrawing
  | ElliottTripleComboDrawing

/** Origin point + this many labelled points (impulse: 1-2-3-4-5, corrective:
 *  A-B-C, triangle: A-B-C-D-E, double combo: W-X-Y, triple combo: W-X-Y-X-Z). */
export const ELLIOTT_POINT_COUNT: Record<ElliottWaveDrawing['kind'], number> = {
  'elliott-impulse': 6,
  'elliott-corrective': 4,
  'elliott-triangle': 6,
  'elliott-double-combo': 4,
  'elliott-triple-combo': 6,
}

const ARABIC_IMPULSE = ['1', '2', '3', '4', '5']
const ROMAN_UPPER_IMPULSE = ['I', 'II', 'III', 'IV', 'V']
const ROMAN_LOWER_IMPULSE = ['i', 'ii', 'iii', 'iv', 'v']
const UPPER_CORRECTIVE = ['A', 'B', 'C']
const LOWER_CORRECTIVE = ['a', 'b', 'c']
const UPPER_TRIANGLE = ['A', 'B', 'C', 'D', 'E']
const LOWER_TRIANGLE = ['a', 'b', 'c', 'd', 'e']
const UPPER_DOUBLE_COMBO = ['W', 'X', 'Y']
const LOWER_DOUBLE_COMBO = ['w', 'x', 'y']
const UPPER_TRIPLE_COMBO = ['W', 'X', 'Y', 'X', 'Z']
const LOWER_TRIPLE_COMBO = ['w', 'x', 'y', 'x', 'z']

/** The label set for points[1..], per the wave's kind + degree numeral style.
 *  Every non-impulse kind is letter-based (like the usual layout table's "3's
 *  against the trend" column) — arabic-family degrees uppercase, either
 *  roman family lowercase — just extended/renamed per pattern. */
export function waveLabelsFor(kind: ElliottWaveDrawing['kind'], numeralStyle: WaveNumeralStyle): readonly string[] {
  const upper = numeralStyle === 'arabic'
  if (kind === 'elliott-impulse') {
    return upper ? ARABIC_IMPULSE : numeralStyle === 'roman-upper' ? ROMAN_UPPER_IMPULSE : ROMAN_LOWER_IMPULSE
  }
  if (kind === 'elliott-triangle') return upper ? UPPER_TRIANGLE : LOWER_TRIANGLE
  if (kind === 'elliott-double-combo') return upper ? UPPER_DOUBLE_COMBO : LOWER_DOUBLE_COMBO
  if (kind === 'elliott-triple-combo') return upper ? UPPER_TRIPLE_COMBO : LOWER_TRIPLE_COMBO
  return upper ? UPPER_CORRECTIVE : LOWER_CORRECTIVE
}

export interface FibonacciLevel {
  id: string
  /** Percentage value, e.g. 23.6 means 23.6%. */
  value: number
  /** Shared by this level line and the fill leading to the next level. */
  color: string
  fillOpacity: number
  visible: boolean
}

export interface FibonacciTimeZonesDrawing extends DrawingBase {
  kind: 'fibonacci-time-zones'
  /** Origin of the sequence and end of the base (1×) interval. */
  a: DrawingPoint
  b: DrawingPoint
  /** Per-zone styling; `value` is the bar multiple, not a percentage. */
  levels?: FibonacciLevel[]
  /** Optional: drawings persisted before zones gained fills have neither. */
  fillColor?: string
  fillOpacity?: number
  multicolor?: boolean
  /** Fill bands off. Absent means on, so persisted drawings keep their fills. */
  fillsHidden?: boolean
  /** Level lines (and their labels) off; fills keep painting. */
  linesHidden?: boolean
}

export interface PositionDrawing extends DrawingBase {
  kind: 'long-position' | 'short-position'
  /** Ends of the entry line — same price, different times (the box width). */
  a: DrawingPoint
  b: DrawingPoint
  /** Take-profit price (above entry for long, below for short). */
  target: number
  /** Stop-loss price (opposite side of entry). */
  stop: number
  // The settings dialog's (the usual Long/Short Position); each absent
  // until set, reading as the default noted.
  /** Account size, money (10,000). */
  accountSize?: number
  /** Units per lot: the quantity is counted in lots (1). */
  lotSize?: number
  /** Risked per trade, in `riskMode` units (1, i.e. 1%). */
  risk?: number
  /** Whether `risk` is a percentage of the account or money ('percent'). */
  riskMode?: PositionRiskMode
  /** Decimals the quantity prints with (absent: 3 significant, whole from 100). */
  qtyPrecision?: number
  /** Target and stop line / text colours (absent: the theme's up and down). */
  targetColor?: string
  stopColor?: string
  /** Their zones' fills (absent: the line colours) and opacity at rest (0.13). */
  targetFillColor?: string
  targetFillOpacity?: number
  stopFillColor?: string
  stopFillOpacity?: number
  /** Shorter stats chips. */
  compactStats?: boolean
  /** Stats chips shown when not selected too. */
  alwaysShowStats?: boolean
  /** Entry, target and stop prices in tags at the box's left edge. */
  priceLabels?: boolean
}

export type PositionRiskMode = 'percent' | 'money'

export interface VerticalLineDrawing extends DrawingBase, DrawingTextFields {
  kind: 'vertical-line'
  time: number
  /** Its time in a tag at the plot's bottom edge (settings dialog; absent: off). */
  timeLabel?: boolean
}

export interface HorizontalLineDrawing extends DrawingBase, DrawingTextFields {
  kind: 'horizontal-line'
  price: number
  /** Its price in a tag at the plot's right edge. */
  priceLabel?: boolean
}

/** What a measuring tape's label can read (its Stats checklist). */
export type RangeStat =
  | 'price-range'
  | 'percent-change'
  | 'pips'
  | 'bars'
  | 'date-range'
  | 'volume'
  // Sigma Tape's own.
  | 'sigma'
  | 'atr'
  | 'percentile'

/**
 * The persisted measuring tapes: a box from a to b that reads what's between.
 * The settings dialog's fields (the usual Price / Date / Date and price
 * range) are absent until set; absent, a part takes the tape's colour (by
 * direction for the price tapes, else the line colour) and the look it always had.
 */
export interface MeasureRangeDrawing extends DrawingBase {
  kind: 'price-range' | 'date-range' | 'date-price-range' | 'sigma-tape'
  a: DrawingPoint
  b: DrawingPoint
  /** The Line colour was picked: the tape stops colouring itself by direction. */
  customColor?: boolean
  /** What the label reads (absent: the tool's defaults; empty: no label). */
  stats?: RangeStat[]
  /** Background (absent: on, the tape's colour at 16%). */
  fillBackground?: boolean
  fillColor?: string
  fillOpacity?: number
  /** Border, Date and price range and Sigma Tape (absent: on, dashed, 1px, 72%). */
  drawBorder?: boolean
  borderColor?: string
  borderWidth?: number
  borderStyle?: DrawingLineStyle
  borderOpacity?: number
  /** Price Range: the box runs on to the plot's left / right edge. */
  extendLeft?: boolean
  extendRight?: boolean
  /** Date Range: the box runs on to the plot's top / bottom edge. */
  extendTop?: boolean
  extendBottom?: boolean
  /** The label's text (absent: white, 12px, regular). */
  textColor?: string
  fontSize?: number
  bold?: boolean
  italic?: boolean
  /** The label's chip (absent: on, the tape's colour darkened for white text, opaque). */
  fillLabelBackground?: boolean
  labelBackgroundColor?: string
  labelBackgroundOpacity?: number
  /** Custom text, on the label above the stats. */
  text?: string
}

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
//
// Every field below the points is a setting from the tool's settings dialog
// (the usual, see). They're optional
// and absent on a new drawing, which then renders exactly as before the
// dialogs existed; an absent field reads as the default its tool declares.

/** A line tool's Style-tab extras (the trend line's set). */
export interface LineToolExtras {
  /** A dot at the line's middle. */
  middlePoint?: boolean
  /** Each end's price in a tag beside it. */
  priceLabels?: boolean
  /** How each end is drawn (absent: plain). */
  leftEnd?: LineEnd
  rightEnd?: LineEnd
  /** What the stats box beside the line reads. */
  stats?: LineStat[]
  /** Where along the line the stats box sits. */
  statsPosition?: TextHAlign
  /** Stats show without hovering or selecting the line. */
  alwaysShowStats?: boolean
}

/** One row of a pitchfork's or Gann tool's level table (the settings kit's
 *  LevelSetting): on/off, its coefficient, colour, and optionally width,
 *  style and a read-only name. */
export interface DrawingLevel {
  on: boolean
  value: number
  color: string
  width?: number
  style?: DrawingLineStyle
  label?: string
}

/** A fill's own colour and opacity, and whether it's drawn. */
export interface LineToolFill {
  /** Absent: on. */
  background?: boolean
  /** Absent: the line colour. */
  fillColor?: string
  /** Absent: the tool's legacy faint fill. */
  fillOpacity?: number
}

/** A trend line that runs on past b to the plot's edge. */
export interface RayDrawing extends DrawingBase, LineToolExtras, DrawingTextFields {
  kind: 'ray'
  a: DrawingPoint
  b: DrawingPoint
  /** Preset at creation (right on); the trend-line extend semantics. */
  extendLeft?: boolean
  extendRight?: boolean
}

/** A trend line that runs on to both edges of the plot. */
export interface ExtendedLineDrawing extends DrawingBase, LineToolExtras, DrawingTextFields {
  kind: 'extended-line'
  a: DrawingPoint
  b: DrawingPoint
  /** Preset at creation (both on). */
  extendLeft?: boolean
  extendRight?: boolean
}

/** A horizontal line from `a` to the plot's right edge. */
export interface HorizontalRayDrawing extends DrawingBase, DrawingTextFields {
  kind: 'horizontal-ray'
  a: DrawingPoint
  /** Its price in a tag at the plot's right edge. */
  priceLabel?: boolean
}

/** A trend line labelled with its price change, %, bars and angle. Once any
 *  of its stats fields is set, the stats box replaces the legacy chip. */
export interface InfoLineDrawing extends DrawingBase, LineToolExtras, DrawingTextFields {
  kind: 'info-line'
  a: DrawingPoint
  b: DrawingPoint
  extendLeft?: boolean
  extendRight?: boolean
}

/** A horizontal and a vertical line through one point. */
export interface CrossLineDrawing extends DrawingBase {
  kind: 'cross-line'
  a: DrawingPoint
  /** Its price in a tag at the plot's right edge. */
  priceLabel?: boolean
  /** Its time in a tag at the plot's bottom edge. */
  timeLabel?: boolean
}

/** A trend line labelled with its angle from the horizontal. */
export interface TrendAngleDrawing extends DrawingBase, LineToolExtras {
  kind: 'trend-angle'
  a: DrawingPoint
  b: DrawingPoint
  extendLeft?: boolean
  extendRight?: boolean
}

/** A channel's extras: its edges' ends, extend, price labels, stats and a label. */
export interface ChannelExtras extends LineToolFill, DrawingTextFields {
  leftEnd?: LineEnd
  rightEnd?: LineEnd
  extendLeft?: boolean
  extendRight?: boolean
  /** Each edge's end prices in tags. */
  priceLabels?: boolean
  /** The stats box under the first edge (price range, date range, bars). */
  stats?: LineStat[]
}

/** Two independent edges, a→b and c→d, filled between. */
export interface DisjointChannelDrawing extends DrawingBase, ChannelExtras {
  kind: 'disjoint-channel'
  a: DrawingPoint
  b: DrawingPoint
  c: DrawingPoint
  d: DrawingPoint
}

/** A sloped baseline a→b and a flat edge at `flatPrice`, filled between. */
export interface FlatChannelDrawing extends DrawingBase, ChannelExtras {
  kind: 'flat-channel'
  a: DrawingPoint
  b: DrawingPoint
  flatPrice: number
}

/** The price a regression fits (the usual Source input). */
export type RegressionSource = 'close' | 'open' | 'high' | 'low' | 'hl2' | 'hlc3' | 'ohlc4'

/** A least-squares fit of the closes between a's and b's times, with ±2σ bands. */
export interface RegressionChannelDrawing extends DrawingBase, LineToolFill {
  kind: 'regression-channel'
  /** Only their times count: they bound the bars fitted. */
  a: DrawingPoint
  b: DrawingPoint
  /** Inputs: the bands' distance in standard deviations (absent: 2 each). */
  upperDeviation?: number
  lowerDeviation?: number
  /** Inputs: each band on (absent: on). */
  useUpperDeviation?: boolean
  useLowerDeviation?: boolean
  /** Inputs: the price fitted (absent: close). */
  source?: RegressionSource
  /** The band lines' own style (absent: the line colour, 1px solid, 60%). */
  upColor?: string
  upWidth?: number
  upStyle?: DrawingLineStyle
  upOpacity?: number
  downColor?: string
  downWidth?: number
  downStyle?: DrawingLineStyle
  downOpacity?: number
  /** All three lines run on to the plot's right edge. */
  extendLines?: boolean
  /** Pearson's R printed under the channel. */
  pearsonR?: boolean
}

/** Andrews' pitchfork and its variants: a is the handle, b and c the tines'
 *  anchors; each variant moves the median's origin or the tines. */
export interface PitchforkDrawing extends DrawingBase {
  kind: 'pitchfork' | 'schiff-pitchfork' | 'modified-schiff-pitchfork' | 'inside-pitchfork'
  a: DrawingPoint
  b: DrawingPoint
  c: DrawingPoint
  /** The level table (absent: only the tines, level 1, as always drawn). */
  pitchforkLevels?: DrawingLevel[]
  /** Fill between the levels (absent: on). */
  background?: boolean
  /** The fill's transparency, 0–100 (absent: 94, the legacy faint fill). */
  transparency?: number
  /** The tines and levels also run back past the base, to the plot's edge. */
  extendLines?: boolean
}

/** Gann angles from a, scaled so the 1×1 runs through b. */
export interface GannFanDrawing extends DrawingBase {
  kind: 'gann-fan'
  a: DrawingPoint
  b: DrawingPoint
  /** The nine angles (absent: the seven always drawn, 1×3 and 3×1 off). */
  gannLevels?: DrawingLevel[]
  /** Fill between neighbouring angles (absent: off). */
  background?: boolean
  /** The fill's transparency, 0–100 (absent: 80). */
  transparency?: number
  /** Each angle's name along it (absent: on). */
  labels?: boolean
}

/** The box a–b divided at the Gann ratios, with both diagonals. */
export interface GannBoxDrawing extends DrawingBase {
  kind: 'gann-box'
  a: DrawingPoint
  b: DrawingPoint
  /** Price levels, fractions of the height from a's price (absent: 0, 0.25,
   *  0.382, 0.5, 0.618, 0.75, 1, all on). */
  priceLevels?: DrawingLevel[]
  /** Time levels, fractions of the width from a's time (same default). */
  timeLevels?: DrawingLevel[]
  leftLabels?: boolean
  rightLabels?: boolean
  topLabels?: boolean
  bottomLabels?: boolean
  /** Bands between the price levels (absent: on) and the time levels (absent: off). */
  priceBackground?: boolean
  timeBackground?: boolean
  /** Their transparency, 0–100 (absent: 95). */
  priceTransparency?: number
  timeTransparency?: number
  /** Every level in `oneColorValue` (absent: the line colour). */
  oneColor?: boolean
  oneColorValue?: string
  /** The two diagonals (absent: on). */
  angles?: boolean
  /** Levels counted from b instead of a. */
  reverse?: boolean
}

/** The level-table fields every Fibonacci tool past the first three shares. */
interface FibonacciLevelsBase extends DrawingBase {
  /** Per-level styling; `value` is a percentage (time extension: a time ratio). */
  levels?: FibonacciLevel[]
  fillColor: string
  fillOpacity: number
  multicolor?: boolean
  /** Fill bands off. Absent means on. */
  fillsHidden?: boolean
  /** Level lines (and their labels) off; fills keep painting. */
  linesHidden?: boolean
}

/** A Fibonacci tool's trend line through its points (the usual "Trend
 *  line" row). Absent: the faint construction line it always had. */
interface FibonacciTrendLineFields {
  trendLine?: boolean
  trendLineColor?: string
  trendLineWidth?: number
  trendLineStyle?: DrawingLineStyle
}

/** Rays from a through each level's point on the vertical at b. */
export interface FibonacciSpeedFanDrawing extends FibonacciLevelsBase {
  kind: 'fibonacci-speed-fan'
  a: DrawingPoint
  b: DrawingPoint
  /** The usual time levels: rays through points on the horizontal at b. Absent: the usual values, all off. */
  timeLevels?: FibonacciLevel[]
  /** Price-level labels on each side of the box (absent: on b's side only). */
  showLeftLabels?: boolean
  showRightLabels?: boolean
  /** Time-level labels above and below the box (absent: on). */
  showTopLabels?: boolean
  showBottomLabels?: boolean
  /** Grid lines across the a–b box at every level. */
  grid?: boolean
  gridColor?: string
  gridWidth?: number
  gridStyle?: DrawingLineStyle
  /** The fan flipped to fan out from a's time at b's price. */
  reverse?: boolean
}

/** Lines parallel to the a→b baseline, at level fractions of the channel width. */
export interface FibonacciChannelDrawing extends FibonacciLevelsBase {
  kind: 'fibonacci-channel'
  a: DrawingPoint
  b: DrawingPoint
  /** The 100% line's price offset from the baseline. */
  offsetPrice: number
  extendLeft?: boolean
  extendRight?: boolean
  /** Labels: the level's price (absent: on), its coefficient (absent: on), as a percent. */
  showPrices?: boolean
  showCoeffs?: boolean
  coeffsAsPercents?: boolean
  /** Where labels sit on their line (absent: right, top — beyond b, above the line). */
  horzLabelsAlign?: TextHAlign
  vertLabelsAlign?: TextVAlign
  /** Label font size, px (absent: 11). */
  labelFontSize?: number
}

/** Circles round a, the 100% one through b (measured on screen, so it stays round). */
export interface FibonacciCircleDrawing extends FibonacciLevelsBase, FibonacciTrendLineFields {
  kind: 'fibonacci-circle'
  a: DrawingPoint
  b: DrawingPoint
  /** Ring labels (absent: on), as percents. */
  showCoeffs?: boolean
  coeffsAsPercents?: boolean
}

/** Verticals projected from c at ratios of the a→b time span. */
export interface FibonacciTimeExtensionDrawing extends FibonacciLevelsBase, FibonacciTrendLineFields {
  kind: 'fibonacci-time-extension'
  a: DrawingPoint
  b: DrawingPoint
  c: DrawingPoint
  /** Level labels (absent: on), and where they sit (absent: right of the line, at the bottom). */
  showCoeffs?: boolean
  horzLabelsAlign?: TextHAlign
  vertLabelsAlign?: TextVAlign
}

/** Half-circle arcs round a, opening toward b, the 100% one through b. */
export interface FibonacciWedgeDrawing extends FibonacciLevelsBase, FibonacciTrendLineFields {
  kind: 'fibonacci-wedge'
  a: DrawingPoint
  b: DrawingPoint
  /** Arc labels (absent: on). */
  showCoeffs?: boolean
}

/** A chart or harmonic pattern: a fixed number of points (PATTERN_POINT_COUNT),
 *  placed one press at a time like the Elliott waves. */
export interface ChartPatternDrawing extends DrawingBase {
  kind: 'abcd-pattern' | 'xabcd-pattern' | 'cypher-pattern' | 'head-and-shoulders' | 'three-drives' | 'triangle-pattern'
  points: DrawingPoint[]
  /** The labels' text (absent: whichever of light/dark reads on the line colour), size and weight. */
  textColor?: string
  fontSize?: number
  bold?: boolean
  italic?: boolean
  /** The shaded areas (absent: on where the pattern has them, off for head and shoulders). */
  fillBackground?: boolean
  fillColor?: string
  fillOpacity?: number
}

/** A label box's colours (Position forecast's source, target and outcome). */
export interface ForecastLabelColors {
  text?: string
  background?: string
  border?: string
}

/** A projected move from a to b with its outcome cone. */
export interface ForecastDrawing extends DrawingBase {
  kind: 'forecast'
  a: DrawingPoint
  b: DrawingPoint
  /** The usual label colours; absent parts follow the line colour. */
  source?: ForecastLabelColors
  target?: ForecastLabelColors
  success?: ForecastLabelColors
  failure?: ForecastLabelColors
}

/** The candles between a and b, copied after the last candle as ghosts. */
export interface BarsPatternDrawing extends DrawingBase {
  kind: 'bars-pattern'
  a: DrawingPoint
  b: DrawingPoint
  /** How the copy draws (absent: candles). */
  mode?: BarsPatternMode
  /** The copy reflected upside down. */
  mirrored?: boolean
  /** The copy reversed in time. */
  flipped?: boolean
}

export type BarsPatternMode = 'candles' | 'hl-bars' | 'oc-bars' | 'line-close' | 'line-open' | 'line-high' | 'line-low' | 'line-hl2'

/** Synthetic ghost candles walking from a to b. */
export interface GhostFeedDrawing extends DrawingBase {
  kind: 'ghost-feed'
  a: DrawingPoint
  b: DrawingPoint
  /** Inputs: each candle's average high–low in minimum ticks, and how much it varies (%). Absent: wicks sized from the move. */
  averageHL?: number
  variance?: number
  /** Candle colours by direction (absent: the line colour). */
  upColor?: string
  downColor?: string
  /** Borders and wicks: on/off (absent: on) and colours by direction (absent: the body's). */
  drawBorder?: boolean
  borderUpColor?: string
  borderDownColor?: string
  drawWick?: boolean
  wickUpColor?: string
  wickDownColor?: string
  /** Transparency, % (absent: 50). */
  transparency?: number
}

export type Drawing =
  | TrendLineDrawing
  | ParallelChannelDrawing
  | FibonacciRetracementDrawing
  | FibonacciExtensionDrawing
  | FibonacciTimeZonesDrawing
  | ElliottImpulseDrawing
  | ElliottCorrectiveDrawing
  | ElliottTriangleDrawing
  | ElliottDoubleComboDrawing
  | ElliottTripleComboDrawing
  | PositionDrawing
  | VerticalLineDrawing
  | HorizontalLineDrawing
  | MeasureRangeDrawing
  | AnchoredVwapDrawing
  | SmartLevelDrawing
  | VolumeXRayDrawing
  | RayDrawing
  | ExtendedLineDrawing
  | HorizontalRayDrawing
  | InfoLineDrawing
  | CrossLineDrawing
  | TrendAngleDrawing
  | DisjointChannelDrawing
  | FlatChannelDrawing
  | RegressionChannelDrawing
  | PitchforkDrawing
  | GannFanDrawing
  | GannBoxDrawing
  | ShapeDrawing
  | FibonacciSpeedFanDrawing
  | FibonacciChannelDrawing
  | FibonacciCircleDrawing
  | FibonacciTimeExtensionDrawing
  | FibonacciWedgeDrawing
  | ChartPatternDrawing
  | ForecastDrawing
  | BarsPatternDrawing
  | GhostFeedDrawing
  | AnnotationDrawing

export interface DrawingStylePatch {
  name?: string
  lineColor?: string
  lineOpacity?: number
  lineWidth?: number
  lineStyle?: DrawingLineStyle
  locked?: boolean
  fillColor?: string
  fillOpacity?: number
  midline?: boolean
  /** Fibonacci fill bands off — per-level opacities are preserved either way. */
  fillsHidden?: boolean
  /** Fibonacci level lines off. */
  linesHidden?: boolean
  extendLeft?: boolean
  extendRight?: boolean
  degree?: WaveDegree
  intervalVisibility?: IntervalVisibility
  resolutionVisibility?: ResolutionVisibility
  /** earlier port: shapes — a shape's fill on or off (ShapeFill.background). */
  background?: boolean
  textColor?: string
  fontSize?: number
  bold?: boolean
  italic?: boolean
  /** Text tool: its box's background and border on or off. */
  boxed?: boolean
}

export function isDrawingKind(tool: DrawingTool): tool is DrawingKind {
  return tool !== 'crosshair' && tool !== 'arrow' && tool !== 'measure'
}

export function isFilledDrawing(
  drawing: Drawing,
): drawing is ParallelChannelDrawing | FibonacciDrawing | FilledShapeDrawing {
  return drawing.kind === 'parallel-channel'
    || drawing.kind === 'fibonacci-retracement'
    || drawing.kind === 'fibonacci-extension'
    || isFilledShapeDrawing(drawing)
}

export function isFibonacciDrawing(drawing: Drawing): drawing is FibonacciDrawing {
  return drawing.kind === 'fibonacci-retracement' || drawing.kind === 'fibonacci-extension'
}

export function isPositionDrawing(drawing: Drawing): drawing is PositionDrawing {
  return drawing.kind === 'long-position' || drawing.kind === 'short-position'
}

export function isElliottWaveDrawing(drawing: Drawing): drawing is ElliottWaveDrawing {
  return drawing.kind === 'elliott-impulse'
    || drawing.kind === 'elliott-corrective'
    || drawing.kind === 'elliott-triangle'
    || drawing.kind === 'elliott-double-combo'
    || drawing.kind === 'elliott-triple-combo'
}

/** Where text sits across a line or box (above / on / below it). */
export type TextVAlign = 'top' | 'middle' | 'bottom'
/** Where text sits along a line or box. */
export type TextHAlign = 'left' | 'center' | 'right'

/**
 * Text a line or shape can carry, typed in its settings dialog's Text tab.
 * Every field is optional and absent on a new drawing: no text is drawn
 * until some is typed, and the style falls back to the line's colour, 14px,
 * regular weight (see tools/drawing-text).
 */
export interface DrawingTextFields {
  text?: string
  textColor?: string
  /** Font size in px. */
  fontSize?: number
  bold?: boolean
  italic?: boolean
  textAlignV?: TextVAlign
  textAlignH?: TextHAlign
}
/** The text an annotation carries and how it's typed. */
export interface AnnotationTextStyle {
  /** What the user typed: newlines are kept, length is capped (MAX_ANNOTATION_TEXT). */
  text: string
  textColor: string
  /** Font size in px. */
  fontSize: number
  bold: boolean
  italic: boolean
}

/** Longest text an annotation keeps. */
export const MAX_ANNOTATION_TEXT = 2000

// The settings dialogs' extras (see the annotation tools' `settings`): all
// optional and absent on a new drawing, so older saves render as before.

/** Text wrapped to a set width (Text, Callout). */
export interface AnnotationWrapSettings {
  /** Wrap at `wrapWidth`; absent or false: the tool's own maximum width. */
  wrap?: boolean
  /** px; absent: DEFAULT_WRAP_WIDTH. */
  wrapWidth?: number
}

/** Where a drawing pinned to the screen sits: fractions (0–1) of its pane's
 *  plot width and height. Absent: it's anchored to its price and time. */
export interface ScreenPin {
  x: number
  y: number
}

/** Plain text at a point: its top-left. Background and border optional. */
export interface TextDrawing extends DrawingBase, AnnotationTextStyle, AnnotationWrapSettings {
  kind: 'text'
  point: DrawingPoint
  /** Background (fill) and border (line colour) on. */
  boxed: boolean
  fillColor: string
  fillOpacity: number
  /** Background on; absent: `boxed`. */
  background?: boolean
  /** Border (in the line colour) on; absent: `boxed`. */
  border?: boolean
  /** Pinned to the screen (the usual toggle-anchor). */
  pinned?: ScreenPin
}

/** A pin at a point; its text shows as a card on hover or selection. */
export interface NoteDrawing extends DrawingBase, AnnotationTextStyle {
  kind: 'note'
  point: DrawingPoint
  fillColor: string
  fillOpacity: number
  /** The card's background tint on; absent: on. */
  background?: boolean
  /** The card's border on; absent: on. */
  border?: boolean
  /** The card's border colour; absent: the marker's (line) colour. */
  borderColor?: string
  /** Pinned to the screen (the usual toggle-anchor). */
  pinned?: ScreenPin
}

/** A text bubble at b with a leader arrow pointing at a. */
export interface CalloutDrawing extends DrawingBase, AnnotationTextStyle, AnnotationWrapSettings {
  kind: 'callout'
  a: DrawingPoint
  b: DrawingPoint
  fillColor: string
  fillOpacity: number
}

/** A speech bubble whose tail points at a point; collapsed to one line until hovered or selected. */
export interface CommentDrawing extends DrawingBase, AnnotationTextStyle {
  kind: 'comment'
  point: DrawingPoint
  fillColor: string
  fillOpacity: number
}

/** A tag printing the price at its point; its background is the line colour. */
export interface PriceLabelDrawing extends DrawingBase {
  kind: 'price-label'
  point: DrawingPoint
  /** Absent: readable on the background. */
  textColor?: string
  /** px; absent: 12. */
  fontSize?: number
  bold?: boolean
  italic?: boolean
  /** The background's opacity; absent: 1. */
  fillOpacity?: number
  /** Absent: no border. */
  borderColor?: string
}

/** A pole up to a point topped by a sign: its optional text and the point's date. */
export interface SignpostDrawing extends DrawingBase, AnnotationTextStyle {
  kind: 'signpost'
  point: DrawingPoint
  fillColor: string
  fillOpacity: number
  /** Its height as a % of its pane (0 the bottom, 100 the top), as
   *  the usual layout places signposts; absent: at its point's price. */
  position?: number
  /** Shown on the sign before its text; absent or '': none. */
  emoji?: string
}

/** A bullish or bearish arrow marker with its tip at a point. */
export interface ArrowMarkerDrawing extends DrawingBase {
  kind: 'arrow-marker-up' | 'arrow-marker-down'
  point: DrawingPoint
  /** Its label, past the arrow's tail while showLabel. */
  text?: string
  showLabel?: boolean
  /** Absent: the arrow's colour. */
  textColor?: string
  /** px; absent: 14. */
  fontSize?: number
  bold?: boolean
  italic?: boolean
}

/** A flag on a pole standing on a point, with optional text beside it. */
export interface FlagDrawing extends DrawingBase, AnnotationTextStyle {
  kind: 'flag'
  point: DrawingPoint
}

export type AnnotationDrawing =
  | TextDrawing
  | NoteDrawing
  | CalloutDrawing
  | CommentDrawing
  | PriceLabelDrawing
  | SignpostDrawing
  | ArrowMarkerDrawing
  | FlagDrawing

/**
 * The fill of a shape that encloses an area. The fill colour and opacity are
 * the same fields parallel channels and Fibonacci drawings use (the editor's
 * Fill control); `background` is the shape's own on/off toggle, so turning
 * the fill off keeps the colour for when it comes back on.
 */
export interface ShapeFill {
  fillColor: string
  fillOpacity: number
  background: boolean
}

/** A box between two opposite corners. */
export interface RectangleDrawing extends DrawingBase, ShapeFill, DrawingTextFields {
  kind: 'rectangle'
  a: DrawingPoint
  b: DrawingPoint
  /** A line across the box at its middle price, in its own style. */
  midline?: boolean
  midlineColor?: string
  midlineWidth?: number
  midlineStyle?: DrawingLineStyle
  /** The box runs on to the plot's left / right edge. */
  extendLeft?: boolean
  extendRight?: boolean
}

/** A rectangle at any angle: a→b is one side, c lies on the opposite side
 *  (its distance from a→b, measured on screen, is the width). */
export interface RotatedRectangleDrawing extends DrawingBase, ShapeFill {
  kind: 'rotated-rectangle'
  a: DrawingPoint
  b: DrawingPoint
  c: DrawingPoint
}

/** The ellipse inscribed in the box between two opposite corners. */
export interface EllipseDrawing extends DrawingBase, ShapeFill, DrawingTextFields {
  kind: 'ellipse'
  a: DrawingPoint
  b: DrawingPoint
}

/** A circle about `a` through `b` (round on screen at any zoom). */
export interface CircleDrawing extends DrawingBase, ShapeFill, DrawingTextFields {
  kind: 'circle'
  a: DrawingPoint
  b: DrawingPoint
}

export interface TriangleDrawing extends DrawingBase, ShapeFill {
  kind: 'triangle'
  a: DrawingPoint
  b: DrawingPoint
  c: DrawingPoint
}

/** The circular arc from `a` to `b` through `c`; the fill is the segment
 *  between the arc and its chord. */
export interface ArcDrawing extends DrawingBase, ShapeFill {
  kind: 'arc'
  a: DrawingPoint
  b: DrawingPoint
  c: DrawingPoint
}

/** A quadratic curve from `a` to `b` whose midpoint is `c` (the control
 *  point is 2c − (a + b)/2, so the handle sits on the curve). */
export interface CurveDrawing extends DrawingBase, ShapeFill {
  kind: 'curve'
  a: DrawingPoint
  b: DrawingPoint
  c: DrawingPoint
  /** The curve runs on past a (left) / b (right) along its tangent there,
   *  to the plot's edge. */
  extendLeft?: boolean
  extendRight?: boolean
  /** How the a (left) and b (right) ends are drawn (absent: plain). */
  leftEnd?: LineEnd
  rightEnd?: LineEnd
}

/** Any number of vertices; `closed` joins the last back to the first. */
export interface PolylineDrawing extends DrawingBase, ShapeFill {
  kind: 'polyline'
  points: DrawingPoint[]
  closed: boolean
}

/** A freehand stroke, captured while the pointer was held. */
export interface BrushDrawing extends DrawingBase, ShapeFill {
  kind: 'brush'
  points: DrawingPoint[]
  /** How the first (left) and last (right) ends are drawn (absent: plain). */
  leftEnd?: LineEnd
  rightEnd?: LineEnd
  /** Smoothing, 0 (absent: the stroke as captured) to BRUSH_MAX_SMOOTH. */
  smooth?: number
}

/** A line from `a` with an arrowhead at `b`: the usual Arrow, a trend
 *  line whose right end is an arrow, so it takes the trend line's settings. */
export interface ArrowLineDrawing extends DrawingBase, DrawingTextFields {
  kind: 'arrow-line'
  a: DrawingPoint
  b: DrawingPoint
  extendLeft?: boolean
  extendRight?: boolean
  middlePoint?: boolean
  priceLabels?: boolean
  /** How each end is drawn (absent: plain at a, an arrow at b). */
  leftEnd?: LineEnd
  rightEnd?: LineEnd
  stats?: LineStat[]
  statsPosition?: TextHAlign
  alwaysShowStats?: boolean
}

export type FilledShapeDrawing =
  | RectangleDrawing
  | RotatedRectangleDrawing
  | EllipseDrawing
  | CircleDrawing
  | TriangleDrawing
  | ArcDrawing
  | CurveDrawing
  | PolylineDrawing
  | BrushDrawing

export type ShapeDrawing = FilledShapeDrawing | ArrowLineDrawing

const FILLED_SHAPE_KINDS: ReadonlySet<string> = new Set<FilledShapeDrawing['kind']>([
  'rectangle', 'rotated-rectangle', 'ellipse', 'circle', 'triangle', 'arc', 'curve', 'polyline', 'brush',
])

/** A shape with a fill and a Background toggle (every shape but the arrow). */
export function isFilledShapeDrawing(drawing: Drawing): drawing is FilledShapeDrawing {
  return FILLED_SHAPE_KINDS.has(drawing.kind)
}
