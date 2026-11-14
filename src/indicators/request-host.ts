// The host a script's request() reads other markets and time frames through.
// The engine fetches nothing itself: a host may pass one in (setRequestHost).
import type { ScriptRequest } from './scripting/engine'

/** What the layer needs of a host. */
export interface ScriptRequestHost {
  /** The chart's own market and time frame: what a request leaves out. */
  chart(): { symbol: string; interval: string }
  /** The series asked for, lined up with the chart's bars (NaN = no value), and what couldn't be had. Never rejects. */
  resolve(requests: readonly ScriptRequest[], barTimes: ArrayLike<number>): Promise<{ series: Record<string, Float64Array>; problems: Record<string, string> }>
}
