// Chart type icons: thin outlines on the 24px grid, lines on half pixels so they
// stay crisp. A wick stops at its body's outline, and a shape is filled only
// where that chart fills it (a falling body, a reversal brick, an area's tint).
export function chartTypeIcon(name: string): string {
  const paths: Record<string, string> = {
    candles: '<path d="M7 6V9.5M7 16.5V21"/><path d="M4 9.5H10V16.5H4Z" fill="currentColor"/><path d="M17 3V6.5M17 14.5V18M14 6.5H20V14.5H14Z"/>',
    volcandles: '<path d="M6 6V9.5M6 16.5V21"/><path d="M4 9.5H8V16.5H4Z" fill="currentColor"/><path d="M16 3V6.5M16 14.5V18M12 6.5H20V14.5H12Z"/>',
    hollow: '<path d="M7 6.5V10M7 17V21M4 10H10V17H4ZM17 3V5.5M17 13.5V17.5M14 5.5H20V13.5H14Z"/>',
    heikin: '<g transform="translate(0 0.5)"><path d="M5.5 12V14M3.5 14H7.5V20H3.5ZM12 7V10M10 10H14V17H10ZM18.5 3V5M16.5 5H20.5V13.5H16.5Z"/></g>',
    bars: '<g transform="translate(0 1)"><path d="M8.5 5V19M4.5 8.5H8.5M8.5 15.5H12.5M15.5 3V17M11.5 13.5H15.5M15.5 6.5H19.5"/></g>',
    hlcbars: '<g transform="translate(-0.5 1)"><path d="M5.5 9V19M5.5 16.5H8.5M11.5 5V16M11.5 7.5H14.5M17.5 3V14M17.5 11.5H20.5"/></g>',
    highlow: '<g transform="translate(-0.5 0)"><path d="M4 9H6V18H4ZM9 5H11V15H9ZM14 8H16V21H14ZM19 3H21V12H19Z" fill="currentColor" stroke="none"/></g>',
    line: '<g transform="translate(0 1)"><path d="M3.5 18L8.5 10.5L12.5 14.5L17.5 4.5L20.5 8.5" stroke-linejoin="round"/></g>',
    linemarkers: '<g transform="translate(0 1)"><path d="M5.92 15.51L8.08 11.99M10.24 11.74L11.26 12.76M13.25 12.42L15.75 7.08M17.55 6.9L18.45 8.1" stroke-linejoin="round"/><circle cx="5" cy="17" r="1.75"/><circle cx="9" cy="10.5" r="1.75"/><circle cx="12.5" cy="14" r="1.75"/><circle cx="16.5" cy="5.5" r="1.75"/><circle cx="19.5" cy="9.5" r="1.75"/></g>',
    step: '<g transform="translate(0 0.5)"><path d="M3 18.5H8.5V11.5H12.5V15.5H16.5V4.5H21"/></g>',
    area: '<g transform="translate(0 -1)"><path d="M3 15.6L3.5 15L8.5 9.5L12.5 12.5L17 5L20.5 8L21 7.6V21H3Z" fill="currentColor" fill-opacity=".2" stroke="none"/><path d="M3.5 15L8.5 9.5L12.5 12.5L17 5L20.5 8" stroke-linejoin="round"/></g>',
    hlcarea: '<g transform="translate(0 1)"><path d="M3.5 9L8.5 4.5L12.5 7.5L17 3.5L20.5 6V15L17 13.5L12.5 18L8.5 16.5L3.5 19Z" fill="currentColor" fill-opacity=".2" stroke="none"/><path d="M3.5 9L8.5 4.5L12.5 7.5L17 3.5L20.5 6M3.5 19L8.5 16.5L12.5 18L17 13.5L20.5 15" stroke-linejoin="round"/></g>',
    baseline: '<g transform="translate(0 0.5)"><path d="M10.9 12.5L12.5 8.5L15.5 5L18 9L20.5 6V12.5ZM3.5 12.5V14.5L6.5 18.5L9.5 16L10.9 12.5Z" fill="currentColor" fill-opacity=".2" stroke="none"/><path d="M3 12.5H21" stroke-dasharray="2 2"/><path d="M3.5 14.5L6.5 18.5L9.5 16L12.5 8.5L15.5 5L18 9L20.5 6" stroke-linejoin="round"/></g>',
    columns: '<g transform="translate(0.5 -1.5)"><path d="M3.5 12.5H6.5V20.5H3.5ZM8 6.5H11V20.5H8Z"/><path d="M12.5 14.5H15.5V20.5H12.5Z" fill="currentColor"/><path d="M17 9.5H20V20.5H17Z"/></g>',
    renko: '<g transform="translate(0 -1)"><path d="M3.5 15.5H8.5V20.5H3.5ZM9.5 10.5H14.5V15.5H9.5ZM15.5 5.5H20.5V10.5H15.5Z"/></g>',
    kagi: '<g transform="translate(-0.5 0)"><path d="M4.5 20.5V10.5H9.5V15.5H15"/><path d="M14 4H16V16H14Z" fill="currentColor" stroke="none"/><path d="M15 4.5H20.5V12"/></g>',
    linebreak: '<path d="M3.5 11.5H8.5V19.5H3.5ZM9.5 4.5H14.5V11.5H9.5Z"/><path d="M15.5 11.5H20.5V17.5H15.5Z" fill="currentColor"/>',
    pnf: '<g transform="translate(0.5 0)"><path d="M4.5 3.5L8.5 7.5M8.5 3.5L4.5 7.5M4.5 10L8.5 14M8.5 10L4.5 14M4.5 16.5L8.5 20.5M8.5 16.5L4.5 20.5"/><circle cx="16.5" cy="8.75" r="2"/><circle cx="16.5" cy="15.25" r="2"/></g>',
    range: '<g transform="translate(0.5 -0.5)"><path d="M5 11V13M5 19V21M3.5 13H6.5V19H3.5ZM9.5 8V10M9.5 16V18M8 10H11V16H8ZM14 4V6M14 12V14M12.5 6H15.5V12H12.5ZM18.5 7V9M18.5 15V17"/><path d="M17 9H20V15H17Z" fill="currentColor"/></g>',
    footprint: '<g transform="translate(0 -0.5)"><path d="M6.5 4V7.5M6.5 17.5V21M4 7.5H9V17.5H4ZM11 9.5H16M11 12.5H20.5M11 15.5H18"/></g>',
    tpo: '<g transform="translate(0.5 0.5)"><path d="M4 4H7V7H4ZM8 4H11V7H8ZM4 8H7V11H4ZM8 8H11V11H8ZM12 8H15V11H12ZM4 12H7V15H4ZM8 12H11V15H8ZM12 12H15V15H12ZM16 12H19V15H16ZM4 16H7V19H4ZM8 16H11V19H8Z" fill="currentColor" stroke="none"/></g>',
    sessionvol: '<g transform="translate(-0.5 0)"><path d="M4.5 3V21"/><path d="M6 3H12V5H6ZM6 7H17V9H6ZM6 11H21V13H6ZM6 15H16V17H6ZM6 19H11V21H6Z" fill="currentColor" stroke="none"/></g>',
  }
  return `<svg class="chart-type-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true">${paths[name] ?? paths.candles}</svg>`
}
