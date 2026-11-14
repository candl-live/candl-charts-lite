export const CHART_TYPE_GROUPS = [
  {
    label: 'Bars & candles',
    options: [
      ['candles', 'Candles'],
      ['volcandles', 'Volume Candles'],
      ['hollow', 'Hollow Candles'],
      ['heikin', 'Heikin Ashi'],
      ['bars', 'Bars'],
      ['hlcbars', 'HLC Bars'],
      ['highlow', 'High-Low'],
    ],
  },
  {
    label: 'Lines & areas',
    options: [
      ['line', 'Line'],
      ['linemarkers', 'Line + Markers'],
      ['step', 'Step Line'],
      ['area', 'Area'],
      ['hlcarea', 'HLC Area'],
      ['baseline', 'Baseline'],
      ['columns', 'Columns'],
    ],
  },
  {
    label: 'Re-binned',
    options: [
      ['renko', 'Renko'],
      ['kagi', 'Kagi'],
      ['linebreak', 'Line Break'],
      ['pnf', 'Point & Figure'],
      ['range', 'Range'],
    ],
  },
  {
    label: 'Volume & profile',
    options: [
      ['footprint', 'Volume Footprint'],
      ['tpo', 'Time Price Opportunity'],
      ['sessionvol', 'Session Volume Profile'],
    ],
  },
] as const

export type ChartType = typeof CHART_TYPE_GROUPS[number]['options'][number][0]

const CHART_TYPES = new Set<string>(
  CHART_TYPE_GROUPS.flatMap((group) => group.options.map(([id]) => id)),
)

export function isChartType(value: string | undefined): value is ChartType {
  return value !== undefined && CHART_TYPES.has(value)
}

