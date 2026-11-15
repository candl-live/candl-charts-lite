import { createRangeTool } from './range-shared'

/** The bars and time from a to b, and the volume traded over them (the usual Date range). */
export const dateRangeTool = createRangeTool(
  'date-range',
  'Date Range',
  '<path d="M4.5 5.5V19.5M20.5 5.5V19.5M7.5 12.5H17.5M7.3 12.5L9.6 10.57M7.3 12.5L9.6 14.43M17.7 12.5L15.4 14.43M17.7 12.5L15.4 10.57"/>',
  {
    arrows: 'horizontal',
    directional: false,
    stats: ['bars', 'date-range', 'volume'],
    defaultStats: ['bars', 'date-range', 'volume'],
    extend: 'vertical',
  },
)
