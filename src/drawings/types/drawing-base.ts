import type { IntervalVisibility } from '../../chart/interval-visibility'
import type { ResolutionVisibility } from '../../chart/resolution-visibility'
import type { DrawingGroupRef, DrawingKind, DrawingLineStyle } from './common'

export interface DrawingBase {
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
