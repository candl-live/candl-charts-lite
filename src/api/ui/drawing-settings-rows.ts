// The drawing settings window's tabs as markup: each of a tool's rows (line, fill, text, a list…),
// the Coordinates tab's points and the Visibility tab's intervals, candl.live's.
import { classifyIntervalMs, type ResolutionBand, type ResolutionVisibility } from '../../chart/resolution-visibility'
import type { ZoneClock } from '../../chart/timezones'
import type { DrawingKit } from '../drawing-kit'
import { escapeHtml } from '../html'
import { icon } from './icons'
import { ENGLISH } from './words-drawings'

type Kit = DrawingKit
export type ValueRow = import('../../drawings/tools/settings-kit').ValueRow<import('../../drawings/types').Drawing>
type Words = typeof ENGLISH
type Option = { value: string | number; label: string }

const fill = (text: string, values: Record<string, string | number>): string => text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole))

function attrs(row: ValueRow, part: string): string {
  return `data-row="${escapeHtml(row.id)}" data-part="${escapeHtml(part)}"`
}

function swatch(row: ValueRow, part: string, color: string, label: string): string {
  return `<button type="button" class="candl-dset-swatch" ${attrs(row, part)} data-color style="--pill:${escapeHtml(color)}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}"></button>`
}

function select(row: ValueRow, part: string, options: readonly Option[], value: string | number, label: string): string {
  return `<label class="candl-dset-select"><select ${attrs(row, part)} aria-label="${escapeHtml(label)}">${options.map((option) => (
    `<option value="${escapeHtml(String(option.value))}"${option.value === value ? ' selected' : ''}>${escapeHtml(option.label)}</option>`
  )).join('')}</select>${icon('chevron-down')}</label>`
}

function checkbox(row: ValueRow, part: string, checked: boolean, label: string): string {
  return `<label class="candl-check"><input type="checkbox" ${attrs(row, part)}${checked ? ' checked' : ''} aria-label="${escapeHtml(label)}"><span>${escapeHtml(label)}</span></label>`
}

/** The kit's choices in the page's words, where they are the generic ones (style, ends, alignment). */
function named(options: readonly Option[], w: Words): Option[] {
  const words: Record<string, string> = {
    solid: w.floatSolid, dashed: w.floatDashed, dotted: w.floatDotted, normal: w.settingsDrawingPlain, arrow: w.settingsDrawingArrow,
    top: w.settingsDrawingTop, middle: w.settingsDrawingMiddle, bottom: w.settingsDrawingBottom, left: w.settingsDrawingLeft, center: w.settingsDrawingCenter, right: w.settingsDrawingRight,
  }
  return options.map((option) => ({ value: option.value, label: words[String(option.value)] ?? option.label }))
}

/** One of a tool's rows, with its value now. `precision`: how a price is written. */
export function rowMarkup(kit: Kit, row: ValueRow, value: unknown, precision: number, w: Words): string {
  const label = escapeHtml(row.label)
  const line = (cells: string, extra = ''): string => `<div class="candl-dset-row${extra}" data-settings-row="${escapeHtml(row.id)}">${cells}</div>`
  const labelCell = (on: boolean | undefined): string => (on === undefined ? `<span class="candl-dset-label">${label}</span>` : checkbox(row, 'on', on, row.label))
  const widths = kit.LINE_WIDTHS.map((width) => ({ value: width, label: `${width}px` }))
  switch (row.type) {
    case 'line': {
      const v = value as { on?: boolean; color: string; width: number; style: string; left?: string; right?: string }
      const main = line(`${labelCell(v.on)}<div class="candl-dset-controls">${swatch(row, 'color', v.color, fill(w.settingsDrawingColour, { row: row.label }))}${select(row, 'width', widths, v.width, fill(w.settingsDrawingWidth, { row: row.label }))}${select(row, 'style', named(kit.LINE_STYLE_OPTIONS, w), v.style, fill(w.settingsDrawingLineStyle, { row: row.label }))}</div>`)
      if (!row.ends) return main
      const ends = named(kit.LINE_END_OPTIONS, w)
      return `${main}<div class="candl-dset-row" data-settings-row="${escapeHtml(row.id)}-ends"><span class="candl-dset-label">${escapeHtml(w.settingsDrawingLineEnds)}</span><div class="candl-dset-controls">${select(row, 'left', ends, v.left ?? 'normal', fill(w.settingsDrawingLeftEnd, { row: row.label }))}${select(row, 'right', ends, v.right ?? 'normal', fill(w.settingsDrawingRightEnd, { row: row.label }))}</div></div>`
    }
    case 'fill':
    case 'color': {
      const v = value as { on?: boolean; color: string }
      return line(`${labelCell(v.on)}<div class="candl-dset-controls">${swatch(row, 'color', v.color, fill(w.settingsDrawingColour, { row: row.label }))}</div>`)
    }
    case 'checkbox':
      return line(checkbox(row, 'value', value === true, row.label), ' is-wide')
    case 'select':
      return line(`<span class="candl-dset-label">${label}</span>${select(row, 'value', row.options as readonly Option[], value as string | number, row.label)}`)
    case 'number': {
      const step = row.price ? 1 / 10 ** precision : row.step
      const shown = row.price && typeof value === 'number' && Number.isFinite(value) ? value.toFixed(precision) : String(value)
      const bounds = `${row.min !== undefined ? ` min="${row.min}"` : ''}${row.max !== undefined ? ` max="${row.max}"` : ''}${step !== undefined ? ` step="${row.price ? step.toFixed(precision) : step}"` : ''}`
      return line(`<span class="candl-dset-label">${label}</span><div class="candl-dset-controls"><input type="number" class="candl-dset-number${row.price ? ' is-price' : ''}" ${attrs(row, 'value')}${bounds} value="${escapeHtml(shown)}" aria-label="${label}">${row.unit ? `<span class="candl-dset-unit">${escapeHtml(row.unit)}</span>` : ''}</div>`)
    }
    case 'text':
      return line(`<textarea ${attrs(row, 'value')} rows="3" maxlength="2000" aria-label="${label}" placeholder="${escapeHtml(row.placeholder ?? '')}">${escapeHtml(String(value))}</textarea>`, ' is-wide')
    case 'textStyle': {
      const v = value as { color: string; size: number; bold: boolean; italic: boolean; wrap?: boolean; wrapWidth?: number; vertical?: string; horizontal?: string }
      const toggle = (part: 'bold' | 'italic', content: string, name: string): string =>
        `<button type="button" class="candl-dset-toggle" ${attrs(row, part)} aria-pressed="${v[part] === true}" aria-label="${escapeHtml(name)}" title="${escapeHtml(name)}">${content}</button>`
      const sizes = kit.FONT_SIZE_OPTIONS.map((size) => ({ value: size, label: String(size) }))
      if (!sizes.some((option) => option.value === v.size)) sizes.push({ value: v.size, label: String(v.size) })
      const main = line(`<span class="candl-dset-label">${label}</span><div class="candl-dset-controls">${swatch(row, 'color', v.color, fill(w.settingsDrawingColour, { row: row.label }))}${select(row, 'size', sizes, v.size, w.settingsDrawingFontSize)}${toggle('bold', '<strong>B</strong>', w.settingsDrawingBold)}${toggle('italic', '<em>I</em>', w.settingsDrawingItalic)}</div>`)
      const wrap = v.wrap === undefined ? '' : `<div class="candl-dset-row" data-settings-row="${escapeHtml(row.id)}-wrap">${checkbox(row, 'wrap', v.wrap, w.settingsDrawingWrap)}<div class="candl-dset-controls">${v.wrapWidth === undefined ? '' : `<input type="number" class="candl-dset-number" min="40" max="2000" step="10" ${attrs(row, 'wrapWidth')} value="${v.wrapWidth}" aria-label="${escapeHtml(w.settingsDrawingWrapWidth)}"><span class="candl-dset-unit">px</span>`}</div></div>`
      if (!v.vertical && !v.horizontal) return main + wrap
      const align = `<div class="candl-dset-row" data-settings-row="${escapeHtml(row.id)}-align"><span class="candl-dset-label">${escapeHtml(w.settingsDrawingAlign)}</span><div class="candl-dset-controls">${v.vertical ? select(row, 'vertical', named(kit.TEXT_V_OPTIONS, w), v.vertical, w.settingsDrawingVertical) : ''}${v.horizontal ? select(row, 'horizontal', named(kit.TEXT_H_OPTIONS, w), v.horizontal, w.settingsDrawingHorizontal) : ''}</div></div>`
      return main + align + wrap
    }
    case 'levels': {
      const levels = value as Array<{ on: boolean; value: number; color: string; width?: number; style?: string; label?: string }>
      const rows = levels.map((level, index) => {
        const name = level.label ?? String(level.value)
        const levelName = fill(w.settingsDrawingLevel, { level: name })
        const coefficient = row.editableValues === false || level.label !== undefined
          ? `<span>${escapeHtml(name)}</span>`
          : `<input type="number" class="candl-dset-number" step="any" ${attrs(row, `level-${index}-value`)} value="${level.value}" aria-label="${escapeHtml(levelName)}">`
        return `<div class="candl-dset-level"><label class="candl-check"><input type="checkbox" ${attrs(row, `level-${index}-on`)}${level.on ? ' checked' : ''} aria-label="${escapeHtml(levelName)}"></label>${coefficient}`
          + `${swatch(row, `level-${index}-color`, level.color, fill(w.settingsDrawingColour, { row: levelName }))}`
          + `${row.width ? select(row, `level-${index}-width`, widths, level.width ?? 1, fill(w.settingsDrawingWidth, { row: levelName })) : ''}`
          + `${row.style ? select(row, `level-${index}-style`, named(kit.LINE_STYLE_OPTIONS, w), level.style ?? 'solid', fill(w.settingsDrawingLineStyle, { row: levelName })) : ''}</div>`
      }).join('')
      return `<div class="candl-dset-group">${label}</div><div class="candl-dset-levels" data-settings-row="${escapeHtml(row.id)}">${rows}</div>`
    }
    case 'checklist': {
      const chosen = new Set(value as string[])
      return line(`<span class="candl-dset-label">${label}</span><div class="candl-dset-checklist">${row.options.map((option) => checkbox(row, `option-${option.value}`, chosen.has(String(option.value)), option.label)).join('')}</div>`)
    }
  }
  return ''
}

const DAY_MS = 86_400_000
const pad = (value: number): string => String(value).padStart(2, '0')

/** Daily bars and up are dated in UTC (a date field), as on the time axis; shorter ones by date and time on the chart's clock. */
export function timeValue(time: number, utc: boolean, clock: ZoneClock): string {
  if (!utc) return new Date(time + clock.offsetMs(time)).toISOString().slice(0, 16)
  const date = new Date(time)
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

/** A time field's value as a time, or null outside 1970 to 2100. */
export function parseTime(value: string, utc: boolean, clock: ZoneClock): number | null {
  const wall = Date.parse(utc ? `${value}T00:00:00Z` : `${value}Z`)
  // A wall time on the chart's clock: the instant that shows it (the later one where a clock change repeats it).
  const near = wall - clock.offsetMs(wall)
  const time = utc ? wall : [near, wall - clock.offsetMs(near)].sort((a, b) => a - b).find((at) => at + clock.offsetMs(at) === wall) ?? wall - clock.offsetMs(near)
  if (!Number.isFinite(time)) return null
  const year = new Date(time).getUTCFullYear()
  return year >= 1970 && year <= 2100 ? time : null
}

export const coordinatesInUtc = (intervalMs: number): boolean => intervalMs >= DAY_MS

/** The Coordinates tab: each point's price and time, under "#1". */
export function coordinatesMarkup(points: ReadonlyArray<{ time?: number; price?: number }>, precision: number, utc: boolean, clock: ZoneClock, w: Words): string {
  const rows = points.map((point, index) => {
    const n = index + 1
    const price = point.price === undefined ? '' : `<input type="number" step="${(1 / 10 ** precision).toFixed(precision)}" value="${point.price.toFixed(precision)}" data-coord-price="${index}" aria-label="${escapeHtml(fill(w.settingsDrawingPointPrice, { point: n }))}">`
    const time = point.time === undefined ? '' : `<input type="${utc ? 'date' : 'datetime-local'}" min="1970-01-01${utc ? '' : 'T00:00'}" max="2100-12-31${utc ? '' : 'T23:59'}" value="${timeValue(point.time, utc, clock)}" data-coord-time="${index}" aria-label="${escapeHtml(fill(w.settingsDrawingPointTime, { point: n }))}">`
    const parts = [price ? w.settingsDrawingPrice : '', time ? (utc ? w.settingsDrawingDate : w.settingsDrawingTime) : ''].filter(Boolean).join(', ')
    return `<div class="candl-dset-coord${price && time ? '' : ' is-single'}"><span>#${n} (${escapeHtml(parts)})</span>${price}${time}</div>`
  }).join('')
  return `<div class="candl-dset-coords">${rows}<p class="candl-dset-error" data-coord-error role="alert" hidden></p></div>`
}

const BANDS: readonly ResolutionBand[] = ['seconds', 'minutes', 'hours', 'days', 'weeks', 'months']
export const BAND_BOUNDS: Record<ResolutionBand, { min: number; max: number }> = {
  seconds: { min: 1, max: 59 }, minutes: { min: 1, max: 59 }, hours: { min: 1, max: 24 }, days: { min: 1, max: 366 }, weeks: { min: 1, max: 52 }, months: { min: 1, max: 12 },
}

export function bandName(band: ResolutionBand, w: Words): string {
  return { seconds: w.settingsDrawingSeconds, minutes: w.settingsDrawingMinutes, hours: w.settingsDrawingHours, days: w.settingsDrawingDays, weeks: w.settingsDrawingWeeks, months: w.settingsDrawingMonths }[band]
}

/** The Visibility tab: Ticks, each kind of interval with its range (the chart's own kind marked), Ranges. */
export function visibilityMarkup(visibility: ResolutionVisibility, intervalMs: number, w: Words): string {
  const current = classifyIntervalMs(intervalMs).band
  const band = (kind: ResolutionBand): string => {
    const range = visibility[kind]
    const bounds = BAND_BOUNDS[kind]
    const span = bounds.max - bounds.min
    const minPct = ((range.min - bounds.min) / span) * 100
    const maxPct = ((range.max - bounds.min) / span) * 100
    const off = range.on ? '' : ' disabled'
    const name = bandName(kind, w)
    const min = escapeHtml(fill(w.settingsDrawingMinimum, { band: name }))
    const max = escapeHtml(fill(w.settingsDrawingMaximum, { band: name }))
    return `<div class="candl-dset-vis candl-dset-band${kind === current ? ' is-current' : ''}" data-band-row="${kind}">`
      + `<label class="candl-check"><input type="checkbox" data-band-on="${kind}"${range.on ? ' checked' : ''}><span>${escapeHtml(name)}</span></label>`
      + `<input type="number" min="${bounds.min}" max="${bounds.max}" value="${range.min}" data-band-min="${kind}" aria-label="${min}"${off}>`
      + `<div class="candl-dset-slider" data-band-slider="${kind}"><i></i><b style="left:${minPct}%;right:${100 - maxPct}%"></b>`
      + `<button type="button" role="slider" style="left:${minPct}%" data-band-handle="min" aria-orientation="horizontal" aria-valuemin="${bounds.min}" aria-valuemax="${bounds.max}" aria-valuenow="${range.min}" aria-label="${min}"${off}></button>`
      + `<button type="button" role="slider" style="left:${maxPct}%" data-band-handle="max" aria-orientation="horizontal" aria-valuemin="${bounds.min}" aria-valuemax="${bounds.max}" aria-valuenow="${range.max}" aria-label="${max}"${off}></button></div>`
      + `<input type="number" min="${bounds.min}" max="${bounds.max}" value="${range.max}" data-band-max="${kind}" aria-label="${max}"${off}></div>`
  }
  return `<div class="candl-dset-vis"><label class="candl-check"><input type="checkbox" data-toggle-ticks${visibility.ticks ? ' checked' : ''}><span>${escapeHtml(w.settingsDrawingTicks)}</span></label></div>`
    + BANDS.map(band).join('')
    + `<div class="candl-dset-vis"><label class="candl-check"><input type="checkbox" data-toggle-ranges${visibility.ranges ? ' checked' : ''}><span>${escapeHtml(w.settingsDrawingRanges)}</span></label></div>`
}

export { BANDS }
