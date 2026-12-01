import { words } from '../../../core/locale'

/** The symbol search's words in English (setLocale replaces any of them; their names start with providerSearch…). */
export const ENGLISH = {
  providerSearchTitle: 'Symbol search',
  providerSearchLabel: 'Search the markets of {provider}',
  providerSearchPlaceholder: 'Search symbol or name on {provider}',
  providerSearchProviders: 'Data providers',
  providerSearchMarkets: 'Markets',
  providerSearchKinds: 'Kinds of market',
  providerSearchAll: 'All',
  providerSearchLoading: 'Searching {provider}…',
  providerSearchNoMatch: 'No markets match “{query}”',
  providerSearchEmpty: 'Type a symbol or a name to search {provider}.',
  providerSearchNone: 'No data providers: add an adapter package (the adapters option) to search its markets.',
  providerSearchLogin: '{provider} needs a login before it can be searched.',
  providerSearchConnect: 'Log in',
  providerSearchFailed: '{provider} couldn’t be searched. Check the connection and try again.',
  providerSearchRetry: 'Try again',
  providerSearchSwitch: 'Switch to {period}',
}

/** The words, the page's over English. */
export const said = (): typeof ENGLISH => ({ ...ENGLISH, ...(words() as Partial<typeof ENGLISH>) })
export const fill = (text: string, values: Record<string, string>): string => text.replace(/\{(\w+)\}/g, (whole, key: string) => values[key] ?? whole)
