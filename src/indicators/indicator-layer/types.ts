import type { PriceScale } from '../../chart/scales'
import type { IntervalVisibility } from '../../chart/interval-visibility'
import type { IndicatorAlertCondition } from '../types'

/** A condition a script on the chart raises, as New alert offers it. */
export interface ChartAlertCondition extends IndicatorAlertCondition {
  uid: string
  /** The indicator's name on the chart. */
  indicator: string
  /** What a script alert runs: the script as it is now and the inputs it ran with. */
  script: { name: string; source: string; params: Record<string, number> }
}

export interface IndicatorLayerEntry {
  uid: string
  label: string
  /** Where it draws now (its own placement or where it was moved). */
  placement: 'overlay' | 'pane'
  /** For a pane: above or below the price chart. */
  side: 'above' | 'below'
  movable: boolean
  color: string
  hidden: boolean
  /** Not shown on this interval (its interval visibility). */
  offInterval: boolean
  intervalVisibility: IntervalVisibility
  /** Picked on the chart. */
  selected: boolean
}

export interface IndicatorReadings {
  uid: string
  label: string
  hidden: boolean
  /** Shown in place of values (e.g. "No volume data"). */
  notice?: string
  values: Array<{ name: string; color: string; value: string }>
}

/** An indicator's pane as drawn: canvas rows `top`..`bottom`, and its value
 *  scale (which maps straight to canvas y). `id` is the indicator's uid. */
/** One pane's place and state, for its hover buttons. */
export interface PaneControl {
  uid: string
  label: string
  /** Canvas y of its top, and its height. */
  top: number
  height: number
  canMoveUp: boolean
  canMoveDown: boolean
  collapsed: boolean
  maximized: boolean
}

export interface IndicatorPaneRegion {
  id: string
  top: number
  bottom: number
  scale: PriceScale
}

export interface IndicatorLegendRow {
  id: string
  color: string
  label: string
  values: string
  hidden: boolean
  /** The values are a script's error: the row carries an error mark. */
  failed?: boolean
  /** Top of the indicator's own pane (px from the chart's top) when it draws
   *  in one: its legend row goes there instead of the list over the chart. */
  paneTop?: number
  /** Out of view while another pane fills the chart (double-click). */
  offscreen?: boolean
  /** The script places orders: its row has a Report button. */
  strategy?: boolean
  /** Its code can be shown: a script's, or the function a custom indicator was made from. */
  source?: boolean
}

/** A pane scale stretched about its middle (zoom) and shifted (offset, in its own heights). */
export interface ScaleAdjust {
  zoom: number
  offset: number
}
