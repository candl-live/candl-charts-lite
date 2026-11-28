import { words } from '../../core/locale'

// The indicator popup's words (popup…), the indicator settings dialog's (inputs…) and its code's (source…), in English:
// setLocale replaces any of them. Indicator names and their inputs' names stay as they are.
export const ENGLISH = {
  popupTitle: 'Indicators',
  popupClose: 'Close indicators',
  popupBuiltins: 'Built-ins',
  popupCustom: 'Custom',
  popupSource: 'Indicator source',
  popupSearch: 'Search indicators',
  popupActive: '{count} active',
  popupClearAll: 'Clear all',
  popupClearConfirm: 'Remove all?',
  popupFavourites: 'Favourites',
  popupAll: 'All indicators',
  popupResults: '{count} results',
  popupResult: '1 result',
  popupNoMatch: 'No indicators match “{query}”',
  popupNoCustom: 'No indicators of your own on this page yet.',
  popupAdd: 'Add {name}',
  popupStar: 'Add to favourites',
  popupUnstar: 'Remove from favourites',
  popupStarName: 'Add {name} to favourites',
  popupUnstarName: 'Remove {name} from favourites',
  popupNoInputs: 'No inputs',
  inputsTabInputs: 'Inputs',
  inputsTabStyle: 'Style',
  inputsTabVisibility: 'Visibility',
  inputsNone: 'This indicator has no editable calculation inputs.',
  inputsWait: 'Its lines show here once it has run.',
  inputsNothing: 'This indicator draws nothing to style.',
  inputsColour: '{name} colour',
  inputsShown: 'Show on the chart',
  inputsOn: 'On',
  inputsOff: 'Off',
  inputsDefaults: 'Defaults',
  inputsReset: 'Reset settings',
  inputsCancel: 'Cancel',
  inputsOk: 'Ok',
  inputsOpen: 'Settings',
  inputsClose: 'Close settings',
  sourceHeading: 'Source code',
  sourceCopy: 'Copy',
  sourceCopied: 'Copied',
  sourceClose: 'Close source code',
  sourceNone: 'This indicator has no code to show.',
}

export type Words = { [K in keyof typeof ENGLISH]?: string }

/** The words, the page's where it set them. */
export const indicatorWords = (): Readonly<typeof ENGLISH> => ({ ...ENGLISH, ...(words() as Partial<typeof ENGLISH>) })

/** A word with its {placeholders} filled in. */
export const filled = (text: string, values: Record<string, string | number>): string =>
  text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole))
