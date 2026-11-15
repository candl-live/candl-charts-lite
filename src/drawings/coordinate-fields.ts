// The Coordinates tab's fields, for the drawing settings dialog and the
// Elliott wave dialog: each point's price, and its time as a date and time in
// the chart's own clock (its time zone on intraday charts, the bar's own UTC
// day from daily bars up, as the time axis shows them). A value that can't be used is named in a
// line under the fields and isn't applied; leaving the field puts the point's
// value back in it.

import { UTC_CLOCK, fromWallTime, type ZoneClock } from '../chart/timezones'
import { escapeHtml } from './tools/ui-shared'

const DAY_MS = 86_400_000
const FIRST_YEAR = 1970
const LAST_YEAR = 2100

const pad = (value: number): string => String(value).padStart(2, '0')

/** Daily bars and up are dated in UTC, as on the time axis. */
export const coordinatesInUtc = (intervalMs: number): boolean => intervalMs >= DAY_MS

/** A time as its field shows it: a date from daily bars up, else a date and
 *  time to the minute (the point keeps its exact time unless it's edited). */
export function timeFieldValue(time: number, utc: boolean, clock: ZoneClock = UTC_CLOCK): string {
  if (utc) {
    const date = new Date(time)
    return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
  }
  const wall = new Date(time + clock.offsetMs(time))
  return `${wall.getUTCFullYear()}-${pad(wall.getUTCMonth() + 1)}-${pad(wall.getUTCDate())}T${pad(wall.getUTCHours())}:${pad(wall.getUTCMinutes())}`
}

/** A field's value as a time, or null when it isn't a date (and time) between 1970 and 2100. */
export function parseTimeField(value: string, utc: boolean, clock: ZoneClock = UTC_CLOCK): number | null {
  const match = /^(\d{4,6})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(value.trim())
  if (!match) return null
  const [year, month, day, hours, minutes, seconds] = match.slice(1).map((part) => Number(part ?? 0))
  if (year < FIRST_YEAR || year > LAST_YEAR) return null
  const wall = Date.UTC(year, month - 1, day, hours, minutes, seconds)
  const time = utc ? wall : fromWallTime(clock, wall)
  return Number.isFinite(time) ? time : null
}

export function priceFieldMarkup(index: number, price: number, precision: number, name = 'price'): string {
  const step = (1 / 10 ** precision).toFixed(precision)
  return `<input type="number" step="${step}" value="${price.toFixed(precision)}" data-coord-price="${index}" aria-label="Point ${index + 1} ${escapeHtml(name)}" />`
}

export function timeFieldMarkup(index: number, time: number, utc: boolean, name = utc ? 'date' : 'time', clock: ZoneClock = UTC_CLOCK): string {
  const type = utc ? 'date' : 'datetime-local'
  return `<input type="${type}"${utc ? '' : ' step="60"'} min="${FIRST_YEAR}-01-01${utc ? '' : 'T00:00'}" max="${LAST_YEAR}-12-31${utc ? '' : 'T23:59'}" value="${timeFieldValue(time, utc, clock)}" data-coord-time="${index}" aria-label="Point ${index + 1} ${escapeHtml(name)}${utc ? ' (UTC)' : ''}" />`
}

/** The line under the fields that says why a value wasn't used. */
export const COORDINATE_ERROR_MARKUP = '<p class="drawing-coord-error" data-coord-error role="alert" hidden></p>'

/** A Coordinates tab's rows: each point's price and time fields (either can be
 *  absent: a horizontal line has no time), under "#1 (price, time)". */
export function pointsCoordinatesMarkup(
  points: ReadonlyArray<{ price?: number; time?: number }>,
  options: { precision: number; utc: boolean; clock?: ZoneClock; labels?: { price?: string; time?: string } },
): string {
  const priceName = options.labels?.price ?? 'price'
  const timeName = options.labels?.time ?? (options.utc ? 'date' : 'time')
  const rows = points.map((point, index) => {
    const parts = escapeHtml([point.price !== undefined ? priceName : '', point.time !== undefined ? timeName : ''].filter(Boolean).join(', '))
    const price = point.price !== undefined ? priceFieldMarkup(index, point.price, options.precision, priceName) : ''
    const time = point.time !== undefined ? timeFieldMarkup(index, point.time, options.utc, timeName, options.clock) : ''
    return `<div class="elliott-coord-row drawing-settings-coord${price && time ? '' : ' is-single'}"><span class="elliott-coord-label">#${index + 1} (${parts})</span>${price}${time}</div>`
  }).join('')
  return `<div class="elliott-coord-list">${rows}${COORDINATE_ERROR_MARKUP}</div>`
}

export interface CoordinateFields {
  signal: AbortSignal
  utc: boolean
  /** The chart's clock, which intraday times are written and typed on. */
  clock?: ZoneClock
  precision: number
  /** A point on the price chart: its price has to be above 0. */
  positivePrice: boolean
  /** The point as it is now, to put back in a field left empty or refused. */
  point(index: number): { time?: number; price?: number } | undefined
  setPrice(index: number, price: number): void
  setTime(index: number, time: number): void
}

export function bindCoordinateFields(root: HTMLElement, fields: CoordinateFields): void {
  const { signal } = fields
  const error = root.querySelector<HTMLElement>('[data-coord-error]')
  const say = (input: HTMLInputElement, message: string | null): void => {
    if (message) input.setAttribute('aria-invalid', 'true')
    else input.removeAttribute('aria-invalid')
    if (!error) return
    if (message) {
      error.textContent = message
      error.hidden = false
    } else if (!root.querySelector('[data-coord-price][aria-invalid], [data-coord-time][aria-invalid]')) {
      error.textContent = ''
      error.hidden = true
    }
  }
  // Leaving a field that's empty or was refused: it shows the point's value again.
  const putBack = (input: HTMLInputElement, value: () => string | undefined): void => {
    input.addEventListener('change', () => {
      if (input.value.trim() !== '' && input.getAttribute('aria-invalid') !== 'true') return
      const shown = value()
      if (shown !== undefined) input.value = shown
      say(input, null)
    }, { signal })
  }

  root.querySelectorAll<HTMLInputElement>('[data-coord-price]').forEach((input) => {
    const index = Number(input.dataset.coordPrice)
    input.addEventListener('input', () => {
      if (input.validity.badInput) return say(input, 'Enter a price as a number.')
      // Emptied while typing: nothing to apply yet.
      if (input.value.trim() === '') return say(input, null)
      const price = Number(input.value)
      if (!Number.isFinite(price)) return say(input, 'Enter a price as a number.')
      if (fields.positivePrice && price <= 0) return say(input, 'A price on the chart has to be above 0.')
      say(input, null)
      fields.setPrice(index, price)
    }, { signal })
    putBack(input, () => fields.point(index)?.price?.toFixed(fields.precision))
  })

  root.querySelectorAll<HTMLInputElement>('[data-coord-time]').forEach((input) => {
    const index = Number(input.dataset.coordTime)
    input.addEventListener('input', () => {
      // A date field reads empty until every part is filled in.
      if (input.value.trim() === '') return say(input, null)
      const time = parseTimeField(input.value, fields.utc, fields.clock)
      if (time === null) return say(input, `Pick a date between ${FIRST_YEAR} and ${LAST_YEAR}.`)
      say(input, null)
      fields.setTime(index, time)
    }, { signal })
    putBack(input, () => {
      const time = fields.point(index)?.time
      return time === undefined ? undefined : timeFieldValue(time, fields.utc, fields.clock)
    })
  })
}
