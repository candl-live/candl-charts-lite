import { words, type ChartWords } from '../../core/locale'

/** The top bar's and the indicator menu's words in English: setLocale replaces any of them. */
export const ENGLISH = {
  topBar: 'Chart tools',
  periods: 'Bar length',
  indicators: 'Indicators',
  darkTheme: 'Dark theme',
  screenshot: 'Save a picture',
  searchIndicators: 'Search indicators',
  favorites: 'Favorites',
  onTheChart: 'On the chart',
  noIndicatorsFound: 'No indicator matches',
  noIndicatorsOnChart: 'No indicators yet',
  editInputs: 'Edit inputs',
  closeMenu: 'Close',
} satisfies Partial<ChartWords>

/** Every word the chart writes, the top bar's and the menu's with their English where none was set. */
export const uiWords = (): Readonly<Required<ChartWords>> => ({ ...ENGLISH, ...words() } as Required<ChartWords>)
