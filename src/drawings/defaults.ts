/** Shared defaults for every present and future drawing tool. */
export const DEFAULT_DRAWING_STYLE = Object.freeze({
  lineColor: 'hsl(220 95% 52%)',
  lineOpacity: 1,
  lineWidth: 1,
  lineStyle: 'solid' as const,
  locked: false,
})

/** Shared fill defaults for drawings that enclose an area. */
export const DEFAULT_DRAWING_FILL = Object.freeze({
  fillColor: 'hsl(275 90% 52%)',
  fillOpacity: 0.12,
})
