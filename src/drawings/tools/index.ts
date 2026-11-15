import type { Drawing, DrawingKind } from '../types'
import { elliottCorrectiveTool } from './elliott-corrective'
import { elliottDoubleComboTool } from './elliott-double-combo'
import { elliottImpulseTool } from './elliott-impulse'
import { elliottTriangleTool } from './elliott-triangle'
import { elliottTripleComboTool } from './elliott-triple-combo'
import { fibonacciExtensionTool } from './fibonacci-extension'
import { fibonacciRetracementTool } from './fibonacci-retracement'
import { fibonacciTimeZonesTool } from './fibonacci-time-zones'
import { horizontalLineTool } from './horizontal-line'
import { longPositionTool } from './long-position'
import { parallelChannelTool } from './parallel-channel'
import { shortPositionTool } from './short-position'
import { trendLineTool } from './trend-line'
import type { DrawingOf, DrawingToolModule } from './types'
import { verticalLineTool } from './vertical-line'
import { anchoredVwapTool } from './anchored-vwap'
import { datePriceRangeTool } from './date-price-range'
import { dateRangeTool } from './date-range'
import { priceRangeTool } from './price-range'
import { sigmaTapeTool } from './sigma-tape'
import { smartLevelTool } from './smart-level'
import { volumeXRayTool } from './volume-xray'
import { crossLineTool } from './cross-line'
import { disjointChannelTool } from './disjoint-channel'
import { extendedLineTool } from './extended-line'
import { flatChannelTool } from './flat-channel'
import { gannBoxTool } from './gann-box'
import { gannFanTool } from './gann-fan'
import { horizontalRayTool } from './horizontal-ray'
import { infoLineTool } from './info-line'
import { insidePitchforkTool } from './inside-pitchfork'
import { modifiedSchiffPitchforkTool } from './modified-schiff-pitchfork'
import { andrewsPitchforkTool } from './pitchfork'
import { rayTool } from './ray'
import { regressionChannelTool } from './regression-channel'
import { schiffPitchforkTool } from './schiff-pitchfork'
import { trendAngleTool } from './trend-angle'
import { arcTool } from './arc'
import { arrowLineTool } from './arrow-line'
import { brushTool } from './brush'
import { circleTool } from './circle'
import { curveTool } from './curve'
import { ellipseTool } from './ellipse'
import { polylineTool } from './polyline'
import { rectangleTool } from './rectangle'
import { rotatedRectangleTool } from './rotated-rectangle'
import { triangleTool } from './triangle'
import { abcdPatternTool } from './abcd-pattern'
import { barsPatternTool } from './bars-pattern'
import { cypherPatternTool } from './cypher-pattern'
import { fibonacciChannelTool } from './fibonacci-channel'
import { fibonacciCircleTool } from './fibonacci-circle'
import { fibonacciSpeedFanTool } from './fibonacci-speed-fan'
import { fibonacciTimeExtensionTool } from './fibonacci-time-extension'
import { fibonacciWedgeTool } from './fibonacci-wedge'
import { forecastTool } from './forecast'
import { ghostFeedTool } from './ghost-feed'
import { headAndShouldersTool } from './head-and-shoulders'
import { threeDrivesTool } from './three-drives'
import { trianglePatternTool } from './triangle-pattern'
import { xabcdPatternTool } from './xabcd-pattern'
import { arrowMarkerDownTool, arrowMarkerUpTool } from './arrow-marker'
import { calloutTool } from './callout'
import { commentTool } from './comment'
import { flagTool } from './flag'
import { noteTool } from './note'
import { priceLabelTool } from './price-label'
import { signpostTool } from './signpost'
import { textTool } from './text'

/** Every drawing tool's module, by its kind. */
export const DRAWING_TOOLS: { readonly [K in DrawingKind]: DrawingToolModule<DrawingOf<K>> } = {
  'trend-line': trendLineTool,
  'parallel-channel': parallelChannelTool,
  'fibonacci-retracement': fibonacciRetracementTool,
  'fibonacci-extension': fibonacciExtensionTool,
  'fibonacci-time-zones': fibonacciTimeZonesTool,
  'elliott-impulse': elliottImpulseTool,
  'elliott-corrective': elliottCorrectiveTool,
  'elliott-triangle': elliottTriangleTool,
  'elliott-double-combo': elliottDoubleComboTool,
  'elliott-triple-combo': elliottTripleComboTool,
  'long-position': longPositionTool,
  'short-position': shortPositionTool,
  'vertical-line': verticalLineTool,
  'horizontal-line': horizontalLineTool,
  'price-range': priceRangeTool,
  'date-range': dateRangeTool,
  'date-price-range': datePriceRangeTool,
  'sigma-tape': sigmaTapeTool,
  'anchored-vwap': anchoredVwapTool,
  'smart-level': smartLevelTool,
  'volume-xray': volumeXRayTool,
  'ray': rayTool,
  'extended-line': extendedLineTool,
  'horizontal-ray': horizontalRayTool,
  'info-line': infoLineTool,
  'cross-line': crossLineTool,
  'trend-angle': trendAngleTool,
  'disjoint-channel': disjointChannelTool,
  'flat-channel': flatChannelTool,
  'regression-channel': regressionChannelTool,
  'pitchfork': andrewsPitchforkTool,
  'schiff-pitchfork': schiffPitchforkTool,
  'modified-schiff-pitchfork': modifiedSchiffPitchforkTool,
  'inside-pitchfork': insidePitchforkTool,
  'gann-fan': gannFanTool,
  'gann-box': gannBoxTool,
  'rectangle': rectangleTool,
  'rotated-rectangle': rotatedRectangleTool,
  'ellipse': ellipseTool,
  'circle': circleTool,
  'triangle': triangleTool,
  'arc': arcTool,
  'curve': curveTool,
  'polyline': polylineTool,
  'arrow-line': arrowLineTool,
  'brush': brushTool,
  'fibonacci-speed-fan': fibonacciSpeedFanTool,
  'fibonacci-channel': fibonacciChannelTool,
  'fibonacci-circle': fibonacciCircleTool,
  'fibonacci-time-extension': fibonacciTimeExtensionTool,
  'fibonacci-wedge': fibonacciWedgeTool,
  'abcd-pattern': abcdPatternTool,
  'xabcd-pattern': xabcdPatternTool,
  'cypher-pattern': cypherPatternTool,
  'head-and-shoulders': headAndShouldersTool,
  'three-drives': threeDrivesTool,
  'triangle-pattern': trianglePatternTool,
  'forecast': forecastTool,
  'bars-pattern': barsPatternTool,
  'ghost-feed': ghostFeedTool,
  text: textTool,
  note: noteTool,
  callout: calloutTool,
  comment: commentTool,
  'price-label': priceLabelTool,
  signpost: signpostTool,
  'arrow-marker-up': arrowMarkerUpTool,
  'arrow-marker-down': arrowMarkerDownTool,
  flag: flagTool,
}

/** The module for `kind`, typed for the drawings it handles. */
export function toolFor<K extends DrawingKind>(kind: K): DrawingToolModule<DrawingOf<K>> {
  return DRAWING_TOOLS[kind]
}

/** The module for a drawing of any kind. */
export function toolForDrawing(drawing: Drawing): DrawingToolModule<Drawing> {
  return DRAWING_TOOLS[drawing.kind] as unknown as DrawingToolModule<Drawing>
}

/** The module for a stored kind, if it's one we draw. */
export function toolForStoredKind(kind: unknown): DrawingToolModule<Drawing> | null {
  if (typeof kind !== 'string' || !Object.prototype.hasOwnProperty.call(DRAWING_TOOLS, kind)) return null
  return DRAWING_TOOLS[kind as DrawingKind] as unknown as DrawingToolModule<Drawing>
}

export type { DrawingToolModule, HandleRole, ToolHandle } from './types'
