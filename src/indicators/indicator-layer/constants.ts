export const PREVIEW_UID = '__custom-preview__'
/** How far past the last candle a forward-shifted plot can reach (validate.ts caps offsets at this). */
export const MAX_FORWARD_BARS = 500

export const RECOMPUTE_THROTTLE_MS = 1_000
/** How near (px) a press must land to a plot to pick its indicator. */
export const PLOT_HIT_RADIUS = 6
export const TOUCH_PLOT_HIT_RADIUS = 14
/** With no panes yet, the price chart's bottom strip is where a drag makes one. */
export const NEW_PANE_STRIP = 48
/** Dragging a plot between the price chart and the panes. Held back for now
 *  (the Layers panel's "Move to" does the job); true brings it back. */
export const DRAG_TO_MOVE = false
