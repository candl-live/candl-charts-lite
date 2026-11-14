/**
 * The Built-ins list order: the indicators traders use most come first.
 *
 * Ranked from trader surveys and the "most used indicators" lists of charting
 * platforms and brokers (checked 2026-10-02): moving averages, RSI, MACD,
 * volume and Bollinger Bands lead every list; VWAP, the stochastics,
 * SuperTrend, Ichimoku, ATR, Parabolic SAR, ADX and OBV follow, with VWAP and
 * cumulative volume delta weighted up for crypto. Past this list nobody
 * agrees on an order, so the rest follow alphabetically.
 */
export const MOST_USED: readonly string[] = [
  'sma', 'ema', 'rsi', 'macd', 'volume', 'bollinger', 'vwap', 'stochrsi', 'stochastic', 'supertrend',
  'ichimoku', 'atr', 'psar', 'adx', 'obv', 'autofib', 'cci', 'williamsr', 'mfi', 'cvd',
  'dmi', 'aroon', 'keltner', 'donchian', 'ppo', 'adl', 'wma', 'hma', 'vwma', 'maribbon',
]

/** `definitions` most used first, then the rest by name. */
export function byPopularity<T extends { id: string; label: string }>(definitions: readonly T[]): T[] {
  const rank = (id: string): number => {
    const index = MOST_USED.indexOf(id)
    return index < 0 ? MOST_USED.length : index
  }
  return [...definitions].sort((a, b) => rank(a.id) - rank(b.id) || a.label.localeCompare(b.label))
}
