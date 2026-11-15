import type { DrawingTool } from './types'

/**
 * The drawing toolbar's groups, top to bottom, as is usual: it lays its left
 * toolbar out. Each group is one sidebar button showing its last-used tool,
 * with a flyout of the rest; a group with no tools isn't shown. A new tool
 * only needs adding to its group here.
 *
 * The bar sets them out in blocks with a thin line between (TOOLBAR_BLOCKS):
 * the pointer; what reads the chart (lines, Fibonacci, patterns); what plans a
 * trade or measures (positions, and the Measure button after them); what marks
 * the chart up (shapes, text); and this library's own tools.
 */
export interface ToolbarGroup {
  id: string
  /** Completes "open … tools" in the button's accessible name. */
  noun: string
  tools: readonly DrawingTool[]
  /** The group's menu under headings, as the usual: every tool of the group in exactly one section. */
  sections: readonly ToolbarSection[]
}

export interface ToolbarSection {
  /** Its heading in capitals ("LINES"). */
  title: string
  tools: readonly DrawingTool[]
}

export const TOOLBAR_GROUPS: readonly ToolbarGroup[] = [
  { id: 'pointer', noun: 'pointer', tools: ['crosshair', 'arrow'],
    sections: [{ title: 'CURSORS', tools: ['crosshair', 'arrow'] }] },
  // Trend line tools: lines, channels, pitchforks.
  { id: 'lines', noun: 'line', tools: ['trend-line', 'parallel-channel', 'vertical-line', 'horizontal-line',
    'ray', 'extended-line', 'horizontal-ray', 'info-line', 'cross-line', 'trend-angle',
    'disjoint-channel', 'flat-channel', 'regression-channel',
    'pitchfork', 'schiff-pitchfork', 'modified-schiff-pitchfork', 'inside-pitchfork',
  ],
  // The usual three headings, in its order of tools.
  sections: [
    { title: 'LINES', tools: ['trend-line', 'ray', 'info-line', 'extended-line', 'trend-angle', 'horizontal-line', 'horizontal-ray', 'vertical-line', 'cross-line'] },
    { title: 'CHANNELS', tools: ['parallel-channel', 'regression-channel', 'flat-channel', 'disjoint-channel'] },
    { title: 'PITCHFORKS', tools: ['pitchfork', 'schiff-pitchfork', 'modified-schiff-pitchfork', 'inside-pitchfork'] },
  ] },
  // Gann and Fibonacci tools.
  { id: 'fibonacci', noun: 'Fibonacci', tools: ['fibonacci-retracement', 'fibonacci-extension', 'fibonacci-time-zones',
    'fibonacci-speed-fan', 'fibonacci-channel', 'fibonacci-circle', 'fibonacci-time-extension', 'fibonacci-wedge',
    'gann-fan', 'gann-box',
  ],
  sections: [
    { title: 'FIBONACCI', tools: ['fibonacci-retracement', 'fibonacci-extension', 'fibonacci-channel', 'fibonacci-time-zones', 'fibonacci-speed-fan', 'fibonacci-time-extension', 'fibonacci-circle', 'fibonacci-wedge'] },
    { title: 'GANN', tools: ['gann-box', 'gann-fan'] },
  ] },
  // Chart, harmonic and wave patterns.
  { id: 'patterns', noun: 'pattern', tools: [
    'elliott-impulse', 'elliott-corrective', 'elliott-triangle', 'elliott-double-combo', 'elliott-triple-combo',
    'abcd-pattern', 'xabcd-pattern', 'cypher-pattern', 'head-and-shoulders', 'three-drives', 'triangle-pattern',
  ],
  sections: [
    { title: 'CHART PATTERNS', tools: ['xabcd-pattern', 'cypher-pattern', 'head-and-shoulders', 'abcd-pattern', 'triangle-pattern', 'three-drives'] },
    { title: 'ELLIOTT WAVES', tools: ['elliott-impulse', 'elliott-corrective', 'elliott-triangle', 'elliott-double-combo', 'elliott-triple-combo'] },
  ] },
  // Prediction and measurement: positions, ranges, forecasts.
  { id: 'positions', noun: 'position', tools: ['long-position', 'short-position',
    'forecast', 'bars-pattern', 'ghost-feed',
    'price-range', 'date-range', 'date-price-range', 'sigma-tape'],
  sections: [
    { title: 'FORECASTING', tools: ['long-position', 'short-position', 'forecast', 'bars-pattern', 'ghost-feed'] },
    { title: 'MEASURERS', tools: ['price-range', 'date-range', 'date-price-range', 'sigma-tape'] },
  ] },
  // Geometric shapes and the brush.
  { id: 'shapes', noun: 'shape', tools: ['brush', 'rectangle', 'rotated-rectangle', 'ellipse', 'circle', 'triangle', 'arc', 'curve', 'polyline', 'arrow-line'],
    sections: [
      { title: 'BRUSHES', tools: ['brush'] },
      { title: 'ARROWS', tools: ['arrow-line'] },
      { title: 'SHAPES', tools: ['rectangle', 'rotated-rectangle', 'circle', 'ellipse', 'polyline', 'triangle', 'arc', 'curve'] },
    ] },
  // Text, notes, labels and markers.
  { id: 'annotations', noun: 'annotation', tools: ['text', 'note', 'callout', 'comment', 'price-label', 'signpost', 'arrow-marker-up', 'arrow-marker-down', 'flag'],
    sections: [
      { title: 'TEXT AND NOTES', tools: ['text', 'note', 'callout', 'comment', 'price-label', 'signpost', 'flag'] },
      { title: 'ARROWS', tools: ['arrow-marker-up', 'arrow-marker-down'] },
    ] },
  // this library's own tools that read the chart's data.
  { id: 'smart', noun: 'smart', tools: [
    'anchored-vwap', 'smart-level', 'volume-xray'],
  sections: [{ title: 'SMART TOOLS', tools: ['anchored-vwap', 'smart-level', 'volume-xray'] }] },
]

/** The groups that open a block of the bar: a thin line is drawn above each (the pointer opens the first, with none). */
export const TOOLBAR_BLOCKS: ReadonlySet<string> = new Set(['lines', 'positions', 'shapes', 'smart'])

/** The group the Measure button follows: measuring belongs with the measurers. */
export const MEASURE_AFTER = 'positions'

/** The toolbar groups that have tools. */
export function visibleToolbarGroups(): ToolbarGroup[] {
  return TOOLBAR_GROUPS.filter((group) => group.tools.length > 0)
}

/** The group a tool sits in, if any. */
export function toolbarGroupOf(tool: DrawingTool): ToolbarGroup | null {
  return TOOLBAR_GROUPS.find((group) => group.tools.includes(tool)) ?? null
}
