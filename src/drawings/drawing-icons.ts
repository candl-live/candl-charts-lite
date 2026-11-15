import { DRAWING_TOOLS } from './tools'
import { MEASURE_ICON } from './tools/measure'

/**
 * Each drawing tool's icon body comes from its own module.
 *
 * The icons are one family (12 Nov 2026), drawn on the 24 grid to these rules, so that they look alike
 * by eye and not only by their numbers. A new tool's icon keeps them:
 * - A level or upright line sits on a half pixel (x.5): one sharp pixel row at 1px, on any screen.
 * - A point the tool places on the chart is one ring, `<circle r="2"/>`, the handle the chart itself
 *   draws. Lines stop at its edge, so the ring is open inside.
 * - A line through two points rises at 45°, from the ring at (5.5, 18.5) to the one at (18.5, 5.5).
 * - Three inks: full strength for what the tool draws; `<g opacity="0.6">` for what it is built on (a
 *   base, a projection, levels behind), dashed where the chart dashes it; `fill-opacity="0.14"` for
 *   the area the tool shades on the chart.
 * - The drawing lies inside 3–21 and is 14–17.5 at its widest (e2e/sidebar-icons.spec.ts): boxes at
 *   the small end, circles and single lines at the large end, because a box reads bigger.
 * - Families share a trait: lines carry rings, patterns shade their triangles, Elliott waves have a
 *   dot on every pivot, pitchforks are level forks.
 */
const TOOL_ICONS: Record<string, string> = {
  ...Object.fromEntries(Object.values(DRAWING_TOOLS).map((tool) => [tool.kind, tool.icon])),
  measure: MEASURE_ICON,
}

/** A drawing tool's icon, or another of the drawing chrome's, as SVG markup. */
export function icon(name: string): string {
  const common = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"'
  const paths: Record<string, string> = {
    // The left sidebar's icons (the drawing tools, magnet, lock, eye, bin, star and theme) follow the
    // rules above, and no path sets its own stroke width; the sidebar CSS sets their size and stroke.
    crosshair: '<path d="M12.5 4.5V9.5M12.5 15.5V20.5M4.5 12.5H9.5M15.5 12.5H20.5"/><circle cx="12.5" cy="12.5" r="2"/>',
    arrow: '<path d="M5 5L19.5 10.6 13 13 10.6 19.5Z"/>',
    ...TOOL_ICONS,
    magnet: '<path d="M4.5 8.5H9M15 8.5H19.5"/><path d="M4.5 4.5V12a7.5 7.5 0 0 0 15 0V4.5H15V12a3 3 0 0 1-6 0V4.5Z"/>',
    settings: '<circle cx="12" cy="12" r="3.1"/><path d="M19.2 12a7.2 7.2 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7.4 7.4 0 0 0-2.1-1.2L14.3 3h-4l-.4 2.7a7.4 7.4 0 0 0-2.1 1.2l-2.3-1-2 3.4 2 1.5a7.2 7.2 0 0 0 0 2.4l-2 1.5 2 3.4 2.3-1a7.4 7.4 0 0 0 2.1 1.2l.4 2.7h4l.4-2.7a7.4 7.4 0 0 0 2.1-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2Z"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>',
    // The theme toggle shows the mode it's in: a sun, a crescent moon, and
    // the moon with a star for Midnight.
    'theme-light': '<path d="M12.5 4.5V6.5M12.5 18.5V20.5M4.5 12.5H6.5M18.5 12.5H20.5M6.8 6.8L8.2 8.2M16.8 16.8L18.2 18.2M6.8 18.2L8.2 16.8M16.8 8.2L18.2 6.8"/><circle cx="12.5" cy="12.5" r="3.5"/>',
    'theme-dark': '<path d="M12 4a6 6 0 0 0 8 8 8 8 0 1 1-8-8Z"/>',
    'theme-midnight': '<path d="M12 4a6 6 0 0 0 8 8 8 8 0 1 1-8-8Z"/><path d="M17 5c.15 1.2.8 1.85 2 2-1.2.15-1.85.8-2 2-.15-1.2-.8-1.85-2-2 1.2-.15 1.85-.8 2-2Z" fill="currentColor"/>',
    chevron: '<path d="M9 6l6 6-6 6"/>',
    grip: '<circle cx="9" cy="5" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="19" r="1"/>',
    // The alarm clock alerts use everywhere: the right bar's own (rightrail/right-rail.ts ICONS.alarm).
    alert: '<path d="M4.5 7.5L7.5 4.5M20.5 7.5L17.5 4.5"/><circle cx="12.5" cy="13.5" r="7"/><path d="M12.5 9.5V13.5L15 15.5"/>',
    'line-width': '<path d="M3 8h18M3 13h18M3 18h18" stroke-width="1"/>',
    // Banded fill: the stack of shaded zones a Fibonacci drawing paints.
    fill: '<path d="M4 5h16M4 19h16" stroke-width="1.2"/><rect x="4" y="7.4" width="16" height="3.4" fill="currentColor" stroke="none" opacity="0.85"/><rect x="4" y="12.6" width="16" height="3.4" fill="currentColor" stroke="none" opacity="0.4"/>',
    midline: '<path d="M3 12h18" stroke-dasharray="4 3"/>',
    lock: '<circle cx="12" cy="16" r="1"/><rect x="3" y="10" width="18" height="12" rx="2"/><path d="M7 10V7a5 5 0 0 1 10 0v3"/>',
    unlock: '<circle cx="12" cy="16" r="1"/><rect x="3" y="10" width="18" height="12" rx="2"/><path d="M7 10V7a5 5 0 0 1 9.33-2.5"/>',
    trash: '<g transform="translate(12 12) scale(0.9) translate(-12 -12)"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6"/></g>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    bookmark: '<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1Z"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    pencil: '<path d="m15 5 4 4L8 20H4v-4L15 5Z"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
    clipboard: '<rect x="5.25" y="5.75" width="13.5" height="15.5" rx="2"/><path d="M8.75 5.75v-1a2 2 0 0 1 2-2h2.5a2 2 0 0 1 2 2v1"/>',
    'bring-front': '<path d="M12 19V7M7 12l5-5 5 5"/><path d="M5 21h14"/>',
    'send-back': '<path d="M12 5v12m5-5-5 5-5-5"/><path d="M5 3h14"/>',
    'extend-left': '<path d="M4 5v14"/><path d="M20 12H8m0 0 4-4m-4 4 4 4"/>',
    'extend-right': '<path d="M20 5v14"/><path d="M4 12h12m0 0-4-4m4 4-4 4"/>',
    'swap-vertical': '<path d="M8 4v13m0 0-3-3m3 3 3-3"/><path d="M16 20V7m0 0-3 3m3-3 3 3"/>',
    flask: '<path d="M9 3h6M10 3v5.2L5.2 17a3 3 0 0 0 2.7 4.3h8.2a3 3 0 0 0 2.7-4.3L14 8.2V3"/>',
    more: '<circle cx="12" cy="5" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="1.6" fill="currentColor" stroke="none"/>',
    'chevron-left': '<path d="m15 6-6 6 6 6"/>',
    download: '<path d="M12 4v11m0 0-4-4m4 4 4-4"/><path d="M5 19h14"/>',
    upload: '<path d="M12 16V5m0 0-4 4m4-4 4 4"/><path d="M5 19h14"/>',
    reset: '<path d="M4 12a8 8 0 1 0 2.3-5.7"/><path d="M4 4v5h5"/>',
    // The same eye and folder as the Layers panel's, so Hide and grouping read alike.
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.8"/>',
    // The toolbar foot's Hide all and Remove all, drawn on the sidebar's grid (3.5–20.5) as the magnet is; the larger eye and bin above are for menus.
    'bar-eye': '<path d="M3.5 12S6.6 6.5 12 6.5 20.5 12 20.5 12 17.4 17.5 12 17.5 3.5 12 3.5 12Z"/><circle cx="12" cy="12" r="2.5"/>',
    'bar-eye-off': '<path d="M5.5 5.5L18.5 18.5"/><path d="M9.3 7A7.7 7.7 0 0 1 12 6.5C17.4 6.5 20.5 12 20.5 12S19.5 13.8 17.8 15.3"/><path d="M14.5 17.1A7.6 7.6 0 0 1 12 17.5C6.6 17.5 3.5 12 3.5 12S4.5 10.3 6.2 8.8"/><path d="M10.2 10.2a2.5 2.5 0 0 0 3.6 3.6"/>',
    'bar-trash': '<path d="M4.5 6.5H19.5M10.5 10.5V16.5M13.5 10.5V16.5"/><path d="M9.5 6.5V5A1.5 1.5 0 0 1 11 3.5h2A1.5 1.5 0 0 1 14.5 5v1.5"/><path d="M6.5 6.5V18.5a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2V6.5"/>',
    // The toolbar's Lock all: a padlock on the sidebar's grid, shut or open.
    padlock: '<rect x="5.5" y="10.5" width="13" height="10" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/><circle cx="12" cy="15.5" r="1.2" fill="currentColor" stroke="none"/>',
    'padlock-open': '<rect x="5.5" y="10.5" width="13" height="10" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 6.7-1.4"/><circle cx="12" cy="15.5" r="1.2" fill="currentColor" stroke="none"/>',
    // The favourites: a star (outline in a menu row until starred, then solid).
    star: '<path d="M12 3.6L14.29 9.44L20.56 9.82L15.71 13.81L17.29 19.88L12 16.5L6.71 19.88L8.29 13.81L3.44 9.82L9.71 9.44Z"/>',
    'folder-plus': '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z"/><path d="M12 11v5M9.5 13.5h5"/>',
    // Clone: a copy that's placed (two squares, a plus), unlike Copy's two squares.
    clone: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a1 1 0 0 1 1-1h9"/><path d="M14.5 12v5M12 14.5h5"/>',
    // Intervals: a clock face.
    interval: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  }
  return `<svg ${common}>${paths[name] ?? ''}</svg>`
}
