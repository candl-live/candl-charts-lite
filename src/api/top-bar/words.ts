import { UI_PREFIXES, words, type ChartWords } from '../../core/locale'
import { ENGLISH as KEY_WORDS } from '../ui/words-provider'

/** The top bar's and the menus' words in English: setLocale replaces any of them. */
export const ENGLISH = {
  topBar: 'Chart tools',
  periods: 'Time frame',
  indicators: 'Indicators',
  darkTheme: 'Dark theme',
  screenshot: 'Chart snapshot',
  symbolSearch: 'Search markets',
  searchIndicators: 'Search indicators',
  favorites: 'Favorites',
  onTheChart: 'On the chart',
  noIndicatorsFound: 'No indicator matches',
  noIndicatorsOnChart: 'No indicators yet',
  editInputs: 'Edit inputs',
  closeMenu: 'Close',
  periodSecond: 'second',
  periodSeconds: 'seconds',
  periodMinute: 'minute',
  periodMinutes: 'minutes',
  periodHour: 'hour',
  periodHours: 'hours',
  periodDay: 'day',
  periodDays: 'days',
  periodWeek: 'week',
  periodWeeks: 'weeks',
  periodMonth: 'month',
  periodMonths: 'months',
  periodYear: 'year',
  periodYears: 'years',
  periodMin: 'min',
  periodCustom: 'A time frame of your own',
  periodCount: 'How many',
  periodUnit: 'Unit',
  periodAdd: 'Add',
  chartTypeMenu: 'Chart type',
  chartTypeGroupCandles: 'Bars & candles',
  chartTypeGroupLines: 'Lines & areas',
  chartTypeGroupRebinned: 'Re-binned',
  chartTypeCandles: 'Candles',
  chartTypeHollow: 'Hollow Candles',
  chartTypeVolcandles: 'Volume Candles',
  chartTypeHeikin: 'Heikin Ashi',
  chartTypeBars: 'Bars',
  chartTypeHlcbars: 'HLC Bars',
  chartTypeHighlow: 'High-Low',
  chartTypeLine: 'Line',
  chartTypeLinemarkers: 'Line + Markers',
  chartTypeStep: 'Step Line',
  chartTypeArea: 'Area',
  chartTypeHlcarea: 'HLC Area',
  chartTypeBaseline: 'Baseline',
  chartTypeColumns: 'Columns',
  chartTypeRenko: 'Renko',
  chartTypeKagi: 'Kagi',
  chartTypeLinebreak: 'Line Break',
  chartTypePnf: 'Point & Figure',
  chartTypeRange: 'Range',
  fullscreen: 'Full screen',
  exitFullscreen: 'Exit full screen',
  screenshotDownload: 'Download image',
  screenshotCopy: 'Copy image',
  screenshotOpen: 'Open in new tab',
  bottomBar: 'Ranges and time',
  rangeDay: 'D',
  rangeMonth: 'M',
  rangeYear: 'Y',
  rangeYtd: 'YTD',
  rangeYtdName: 'Year to date',
  rangeAll: 'All',
  rangeAllName: 'All the bars loaded',
  rangeTitle: '{range} in {period} bars',
  goTo: 'Go to',
  goToDate: 'Date',
  goToTime: 'Time',
  goToGo: 'Go to',
  goToClock: 'Time now, UTC',
  rightBar: 'Panels',
  layers: 'Object tree',
  layersDrawings: 'Drawings',
  layersIndicators: 'Indicators',
  layersEmpty: 'Nothing on the chart yet',
  layersShow: 'Show',
  layersHide: 'Hide',
  layersLock: 'Lock',
  layersUnlock: 'Unlock',
  layersRemove: 'Remove',
  // A chart of its own's layout and desktops buttons (a workspace's own words are the same).
  layoutMenu: 'Chart layout',
  layoutName1: 'Single chart',
  desktopButton: 'Workspace',
  desktopDefault: 'Default',
} satisfies Partial<ChartWords>

/** Every word the chart writes, the top bar's and the menus' with their English where none was set. */
export const uiWords = (): Readonly<Required<ChartWords>> => ({ ...ENGLISH, ...words() } as Required<ChartWords>)

const warned = new Set<string>()

/** setLocale takes any word whose name starts as the bars' do (their names live here, not in every page's download): warn once about one no bar has a use for. */
export function checkWords(): void {
  for (const key of Object.keys(words())) {
    if (UI_PREFIXES.test(key) && !/^(menu|settings|float|popup|inputs|layout|desktop|adapter|providerSearch)[A-Z]/.test(key) && !(key in ENGLISH) && !(key in KEY_WORDS) && !warned.has(key)) {
      warned.add(key)
      console.warn(`[candl-charts] setLocale: no word is called "${key}"`)
    }
  }
}
