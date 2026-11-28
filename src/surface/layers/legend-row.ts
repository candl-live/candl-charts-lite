// One indicator's row in the legend, as candl.live draws it: a short dash in the indicator's colour, its name and
// inputs in the muted ink, its values in the bright ink, then its buttons, all on a rounded backing while the pointer
// or the keyboard is on the row. The canvas draws the dash and the text (crosshair-layer.ts), the overlay the buttons
// (api/controls.ts); both place them by these numbers.

/** One indicator's row, as the indicator layer gives it. */
export interface IndicatorLegendRow {
  id: string
  color: string
  label: string
  values: string
  hidden: boolean
  failed?: boolean
  /** Top of its own pane (canvas y) when it draws in one. */
  paneTop?: number
  offscreen?: boolean
  /** Its code can be shown (a script's, or the function a custom indicator was made from). */
  source?: boolean
}

/** Where a row was drawn (canvas px): its middle, where its text ends, and what its buttons need to know. */
export interface LegendRowBox {
  id: string
  y: number
  right: number
  hidden: boolean
  source: boolean
}

/** The row's measures in css px. */
export const ROW = {
  /** The row's height, and the step from one row to the next (1 px apart). */
  height: 22,
  pitch: 23,
  /** Space inside the backing at each end, and between the dash, the name, the values and the buttons. */
  pad: 5,
  gap: 6,
  radius: 4,
  dashWidth: 9,
  dashHeight: 2,
  /** A button, and the space between buttons; on a touch screen larger, further apart and a little further out. */
  button: 20,
  buttonGap: 1,
  touchButton: 28,
  touchGap: 6,
  touchLead: 4,
  /** A hidden indicator's dash, name and values. */
  hiddenAlpha: 0.45,
  /** The backing under the pointer (the chrome's colour), and the one a pane's row always has (the chart's). */
  hoverBacking: 0.85,
  paneBacking: 0.78,
  /** From the price chart's top to its first row's middle; from a pane's top to its row's middle. */
  firstRow: 41,
  paneRow: 17,
} as const

/** The built-in buttons after a row, in candl.live's order. */
export type RowButton = 'visibility' | 'settings' | 'source' | 'remove'
export const ROW_BUTTONS: readonly RowButton[] = ['visibility', 'settings', 'source', 'remove']

/** What a row shows: the dash's colour, the name, the values and their ink, and how strong it is drawn. */
export interface LegendRowView {
  dash: string
  label: string
  values: string
  /** The values are a script's error: in the down colour, not the bright ink. */
  failed: boolean
  /** 1, or less for a hidden indicator (its dash, name and values; not the backing or the buttons). */
  alpha: number
  inPane: boolean
}

/** One row as it is drawn. An indicator with several lines has one dash, in its first line's colour, and its values
 *  side by side in the same ink, a space apart. */
export function legendRowView(row: IndicatorLegendRow, showValues: boolean): LegendRowView {
  return {
    dash: row.color,
    label: row.label,
    // One space between a line's value and the next, as the page writes them (the readings keep two).
    values: showValues ? row.values.replace(/\s{2,}/g, ' ') : '',
    failed: row.failed === true,
    alpha: row.hidden ? ROW.hiddenAlpha : 1,
    inPane: row.paneTop !== undefined,
  }
}

/** The buttons a row gets, in the order given: { } only where there is code to show. */
export function rowButtons<Custom>(buttons: ReadonlyArray<RowButton | Custom>, row: { source: boolean }): Array<RowButton | Custom> {
  return buttons.filter((button) => button !== 'source' || row.source)
}

/** How wide `count` buttons are, with the space before the first: 0 for none. */
export function rowButtonsWidth(count: number, touch: boolean): number {
  if (count === 0) return 0
  return touch
    ? ROW.gap + ROW.touchLead + count * ROW.touchButton + (count - 1) * ROW.touchGap
    : ROW.gap + count * ROW.button + (count - 1) * ROW.buttonGap
}
