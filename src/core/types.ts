/** Core types shared by every part of the engine. */
/** Light; dark (neutral greys); midnight (the original deep-purple chrome). */
export type Theme = 'light' | 'dark' | 'midnight'

export const THEME_OPTIONS: readonly Theme[] = ['light', 'dark', 'midnight']

export const THEME_LABELS: Record<Theme, string> = {
  light: 'Light',
  dark: 'Dark',
  midnight: 'Midnight',
}

export function isTheme(value: unknown): value is Theme {
  return value === 'light' || value === 'dark' || value === 'midnight'
}

/** Dark and midnight are both dark: light text, dark color scheme. */
export function isDarkTheme(theme: Theme): boolean {
  return theme !== 'light'
}

export interface Candle {
  time: number // candle open time, epoch ms
  open: number
  high: number
  low: number
  close: number
  volume: number
  /** Taker-buy base volume, when the data source provides it. */
  buyVolume?: number
}
