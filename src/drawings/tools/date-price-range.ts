import { createRangeTool } from './range-shared'

/** Price Range and Date Range in one box: what Measure reads, kept on the
 *  chart (the usual Date and price range). */
export const datePriceRangeTool = createRangeTool(
  'date-price-range',
  'Date & Price Range',
  '<g opacity="0.6"><rect x="4.5" y="4.5" width="16" height="16"/></g><path d="M12.5 8V17M8 12.5H17M12.5 7.8L14.17 9.79M12.5 7.8L10.83 9.79M12.5 17.2L10.83 15.21M12.5 17.2L14.17 15.21M7.8 12.5L9.79 10.83M7.8 12.5L9.79 14.17M17.2 12.5L15.21 14.17M17.2 12.5L15.21 10.83"/>',
  {
    arrows: 'both',
    directional: true,
    stats: ['price-range', 'percent-change', 'pips', 'bars', 'date-range', 'volume'],
    defaultStats: ['price-range', 'percent-change', 'bars', 'date-range', 'volume'],
    border: true,
  },
)
