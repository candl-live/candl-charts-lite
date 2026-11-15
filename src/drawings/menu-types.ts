/**
 * The shape of a right-click menu's entries. Tools describe their menu items
 * with these; drawing them on screen is the host's job.
 */

export type MenuEntry = MenuItem | { separator: true }

/** One colour dot of a swatch row. */
export interface MenuSwatch {
  /** Its name, read by screen readers and shown as its tooltip. */
  label: string
  color: string
  /** The one in use: it carries a ring. */
  checked?: boolean
  run: () => void
}

export interface MenuItem {
  /** What the item says (for a swatch row, the row's name to screen readers). */
  label: string
  /** SVG markup shown before the label. */
  icon?: string
  /** Muted text after the label (a shortcut, or a submenu's current value). */
  hint?: string
  /** A tick before the label; `radio` reads it as one choice among several. */
  checked?: boolean
  radio?: boolean
  disabled?: boolean
  danger?: boolean
  run?: () => void
  /** Opens beside the item. A function is read when the submenu opens. */
  submenu?: MenuEntry[] | (() => MenuEntry[])
  /** Shows a row of colour dots where the button would be: each dot is one choice among several. */
  swatches?: MenuSwatch[]
  /** A small heading over the items that follow, not an item: just its label. */
  heading?: boolean
}
