import type { ChartWords } from '../../core/locale'
import type { ChartType } from '../styles'

type Words = Readonly<Required<ChartWords>>

/** The chart type menu's groups, in order, each with its types. */
export const CHART_TYPE_GROUPS: ReadonlyArray<{ group: 'chartTypeGroupCandles' | 'chartTypeGroupLines' | 'chartTypeGroupRebinned'; types: readonly ChartType[] }> = [
  { group: 'chartTypeGroupCandles', types: ['candles', 'volcandles', 'hollow', 'heikin', 'bars', 'hlcbars', 'highlow'] },
  { group: 'chartTypeGroupLines', types: ['line', 'linemarkers', 'step', 'area', 'hlcarea', 'baseline', 'columns'] },
  { group: 'chartTypeGroupRebinned', types: ['renko', 'kagi', 'linebreak', 'pnf', 'range'] },
]

/** A chart type's name in the page's language: chartTypeCandles 'Candles', chartTypePnf 'Point & figure'. */
export const chartTypeName = (w: Words, type: ChartType): string =>
  w[`chartType${type[0].toUpperCase()}${type.slice(1)}` as keyof Words] as string

const fill = 'fill="currentColor"'
const tint = 'fill="currentColor" fill-opacity=".2" stroke="none"'

// Thin outlines on the 24px grid: a shape is filled only where that chart fills it (a falling body, an area's tint).
const PATHS: Record<ChartType, string> = {
  candles: `<path d="M7 6V9.5M7 16.5V21"/><path d="M4 9.5H10V16.5H4Z" ${fill}/><path d="M17 3V6.5M17 14.5V18M14 6.5H20V14.5H14Z"/>`,
  volcandles: `<path d="M6 6V9.5M6 16.5V21"/><path d="M4 9.5H8V16.5H4Z" ${fill}/><path d="M16 3V6.5M16 14.5V18M12 6.5H20V14.5H12Z"/>`,
  hollow: '<path d="M7 6.5V10M7 17V21M4 10H10V17H4ZM17 3V5.5M17 13.5V17.5M14 5.5H20V13.5H14Z"/>',
  heikin: '<path d="M5.5 12.5V14.5M3.5 14.5H7.5V20.5H3.5ZM12 7.5V10.5M10 10.5H14V17.5H10ZM18.5 3.5V5.5M16.5 5.5H20.5V14H16.5Z"/>',
  bars: '<path d="M8.5 6V20M4.5 9.5H8.5M8.5 16.5H12.5M15.5 4V18M11.5 14.5H15.5M15.5 7.5H19.5"/>',
  hlcbars: '<path d="M5 10V20M5 17.5H8M11 6V17M11 8.5H14M17 4V15M17 12.5H20"/>',
  highlow: `<path d="M3.5 9H5.5V18H3.5ZM8.5 5H10.5V15H8.5ZM13.5 8H15.5V21H13.5ZM18.5 3H20.5V12H18.5Z" ${fill} stroke="none"/>`,
  line: '<path d="M3.5 19L8.5 11.5L12.5 15.5L17.5 5.5L20.5 9.5"/>',
  linemarkers: '<path d="M5.9 16.5L8.1 13M10.2 12.7L11.3 13.8M13.3 13.4L15.8 8.1M17.6 7.9L18.5 9.1"/><circle cx="5" cy="18" r="1.75"/><circle cx="9" cy="11.5" r="1.75"/><circle cx="12.5" cy="15" r="1.75"/><circle cx="16.5" cy="6.5" r="1.75"/><circle cx="19.5" cy="10.5" r="1.75"/>',
  step: '<path d="M3 19H8.5V12H12.5V16H16.5V5H21"/>',
  area: `<path d="M3 14.6L8.5 8.5L12.5 11.5L17 4L21 6.6V20H3Z" ${tint}/><path d="M3.5 14L8.5 8.5L12.5 11.5L17 4L20.5 7"/>`,
  hlcarea: `<path d="M3.5 10L8.5 5.5L12.5 8.5L17 4.5L20.5 7V16L17 14.5L12.5 19L8.5 17.5L3.5 20Z" ${tint}/><path d="M3.5 10L8.5 5.5L12.5 8.5L17 4.5L20.5 7M3.5 20L8.5 17.5L12.5 19L17 14.5L20.5 16"/>`,
  baseline: `<path d="M10.9 13L12.5 9L15.5 5.5L18 9.5L20.5 6.5V13ZM3.5 13V15L6.5 19L9.5 16.5L10.9 13Z" ${tint}/><path d="M3 13H21" stroke-dasharray="2 2"/><path d="M3.5 15L6.5 19L9.5 16.5L12.5 9L15.5 5.5L18 9.5L20.5 6.5"/>`,
  columns: `<path d="M4 11H7V19H4ZM8.5 5H11.5V19H8.5Z"/><path d="M13 13H16V19H13Z" ${fill}/><path d="M17.5 8H20.5V19H17.5Z"/>`,
  renko: '<path d="M3.5 14.5H8.5V19.5H3.5ZM9.5 9.5H14.5V14.5H9.5ZM15.5 4.5H20.5V9.5H15.5Z"/>',
  kagi: `<path d="M4 20.5V10.5H9V15.5H14.5"/><path d="M13.5 4H15.5V16H13.5Z" ${fill} stroke="none"/><path d="M14.5 4.5H20V12"/>`,
  linebreak: `<path d="M3.5 11.5H8.5V19.5H3.5ZM9.5 4.5H14.5V11.5H9.5Z"/><path d="M15.5 11.5H20.5V17.5H15.5Z" ${fill}/>`,
  pnf: '<path d="M5 3.5L9 7.5M9 3.5L5 7.5M5 10L9 14M9 10L5 14M5 16.5L9 20.5M9 16.5L5 20.5"/><circle cx="17" cy="8.75" r="2"/><circle cx="17" cy="15.25" r="2"/>',
  range: `<path d="M5.5 10.5V12.5M5.5 18.5V20.5M4 12.5H7V18.5H4ZM10 7.5V9.5M10 15.5V17.5M8.5 9.5H11.5V15.5H8.5ZM14.5 3.5V5.5M14.5 11.5V13.5M13 5.5H16V11.5H13ZM19 6.5V8.5M19 14.5V16.5"/><path d="M17.5 8.5H20.5V14.5H17.5Z" ${fill}/>`,
}

/** A chart type's icon, in the bar's line weight. */
export const chartTypeIcon = (type: ChartType): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" aria-hidden="true">${PATHS[type] ?? PATHS.candles}</svg>`
