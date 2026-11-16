import type { IndicatorOutput, Series } from '../types'

/** A series as a plain array with null for each bar without a value, whichever way it marks them: what tests compare. */
export function boxed(series: Series): (number | null)[] {
  return Array.from(series, (value) => (value !== null && Number.isFinite(value) ? value : null))
}

export type BoxedOutput = Omit<IndicatorOutput, 'values' | 'fillTo'> & { values: (number | null)[]; fillTo?: (number | null)[] }

/** Outputs with their series as plain arrays (see boxed). */
export function boxedOutputs(outputs: readonly IndicatorOutput[]): BoxedOutput[] {
  return outputs.map(({ values, fillTo, ...rest }) => ({ ...rest, values: boxed(values), ...(fillTo ? { fillTo: boxed(fillTo) } : {}) }))
}
