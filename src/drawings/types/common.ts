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

export interface DrawingGroupRef {
  id: string
  name: string
}

/** How a line's end is drawn. */
export type LineEnd = 'normal' | 'arrow'

/** One reading a line's stats box can show. */
export type LineStat = 'price-range' | 'percent-change' | 'pips' | 'bars' | 'date-range' | 'distance' | 'angle'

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
