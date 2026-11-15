import { createRangeTool } from './range-shared'

/** The price change from a to b, and its percentage (the usual Price range). */
export const priceRangeTool = createRangeTool(
  'price-range',
  'Price Range',
  '<path d="M5.5 4.5H19.5M5.5 19.5H19.5M12.5 7.5V16.5M12.5 7.3L14.43 9.6M12.5 7.3L10.57 9.6M12.5 16.7L10.57 14.4M12.5 16.7L14.43 14.4"/>',
  {
    arrows: 'vertical',
    directional: true,
    stats: ['price-range', 'percent-change', 'pips'],
    defaultStats: ['price-range', 'percent-change'],
    extend: 'horizontal',
  },
)
