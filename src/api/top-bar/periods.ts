import type { ChartWords } from '../../core/locale'
import { isPeriod } from '../period'
import type { TopBarPeriod } from '../top-bar-options'
import type { Period } from '../types'

type Unit = Period['type']
type Words = Readonly<Required<ChartWords>>

const SHORT: Record<Unit, string> = { second: 's', minute: 'm', hour: 'h', day: 'D', week: 'W', month: 'M', year: 'Y' }
/** About how long one of each is, in seconds: enough to put periods in order. */
const SECONDS: Record<Unit, number> = { second: 1, minute: 60, hour: 3600, day: 86400, week: 604800, month: 2629800, year: 31557600 }
/** The menu's sections, in order; a week and a month go with the days. */
export const SECTIONS = ['second', 'minute', 'hour', 'day', 'year'] as const
export type Section = typeof SECTIONS[number]
/** The units the custom row offers. */
export const CUSTOM_UNITS: readonly Unit[] = ['minute', 'hour', 'day', 'week', 'month']
/** The longest span the custom row takes. */
export const CUSTOM_MAX = 999

const cap = (unit: string): string => unit[0].toUpperCase() + unit.slice(1)

/** What the bar's button says: its label, or e.g. '15m', '4h', '1D'. */
export function periodLabel(period: TopBarPeriod): string {
  return period.label ?? `${period.span}${SHORT[period.type]}`
}

/** A unit's word, one or many: periodMinute 'minute', periodMinutes 'minutes'. */
export const unitWord = (w: Words, unit: Unit, many: boolean): string => w[`period${cap(unit)}${many ? 's' : ''}` as keyof Words] as string

/** What the menu says: its label, or e.g. '1 minute', '15 minutes', '1 day'. */
export function periodName(period: TopBarPeriod, w: Words): string {
  return period.label ?? `${period.span} ${unitWord(w, period.type, period.span !== 1)}`
}

export const samePeriod = (a: Period | null, b: Period): boolean => a !== null && a.span === b.span && a.type === b.type

export const sectionOf = (period: Period): Section => (period.type === 'week' || period.type === 'month' ? 'day' : period.type)

const length = (period: Period): number => period.span * SECONDS[period.type]

/** Whether two periods are as long: 60 minutes and 1 hour. */
export const sameLength = (a: Period, b: Period): boolean => length(a) === length(b)

/** The periods by section (seconds, minutes, hours, days, years), shortest first; `at` is where each is in `periods`. Empty sections are left out. */
export function periodSections(periods: readonly TopBarPeriod[]): Array<{ section: Section; entries: Array<{ period: TopBarPeriod; at: number }> }> {
  const entries = periods.map((period, at) => ({ period, at })).sort((a, b) => length(a.period) - length(b.period))
  return SECTIONS.map((section) => ({ section, entries: entries.filter((entry) => sectionOf(entry.period) === section) }))
    .filter((group) => group.entries.length > 0)
}

/** The units the custom row offers: those of CUSTOM_UNITS that `given` (topBar.customPeriodUnits) names, in CUSTOM_UNITS' order; all of them when it names none. */
export function customUnits(given: unknown): readonly Unit[] {
  const units = Array.isArray(given) ? CUSTOM_UNITS.filter((unit) => given.includes(unit)) : []
  return units.length > 0 ? units : CUSTOM_UNITS
}

/** The custom row's period: a whole number from 1 to CUSTOM_MAX of one of its units (`units`, default all), or null. */
export function customPeriod(span: string, unit: string, units: readonly Unit[] = CUSTOM_UNITS): Period | null {
  const text = span.trim()
  if (!/^\d{1,3}$/.test(text) || !units.includes(unit as Unit)) return null
  const period = { span: Number(text), type: unit as Unit }
  return period.span >= 1 && period.span <= CUSTOM_MAX && isPeriod(period) ? period : null
}
