// The drawing types, split by drawing family. This file only re-exports;
// drawing-base holds the shared base interface and stays internal.

export * from './common'
export * from './lines'
export * from './fibonacci'
export * from './elliott'
export * from './position-measure'
export * from './volume'
export * from './patterns'
export * from './annotations'
export * from './shapes'
export * from './drawing'

/** Which chart intervals a drawing stays visible on (see chart/interval-visibility). */
export { INTERVAL_VISIBILITY_LABELS, type IntervalVisibility } from '../../chart/interval-visibility'

export {
  RESOLUTION_BAND_BOUNDS, RESOLUTION_BAND_LABELS, classifyIntervalMs, defaultResolutionVisibility, isResolutionVisibility, isResolutionVisible,
  type ResolutionBand, type ResolutionVisibility, type ResolutionVisibilityRange,
} from '../../chart/resolution-visibility'
