/**
 * The chart's time zone: every time on a chart is read on one clock,
 * UTC by default, the market's own exchange, this computer's, or a city's.
 *
 * A clock turns a UTC time into its wall time: `time + offsetMs(time)`, read
 * back with the Date's getUTC*() fields. Daily and longer bars keep the day
 * they open on whatever the zone, as a market's sessions do.
 */

export const UTC_ZONE = 'Etc/UTC'
/** The market's own exchange, whichever chart it is. */
export const EXCHANGE_ZONE = 'exchange'
/** This computer's clock (an extra city). */
export const LOCAL_ZONE = 'local'
export const DEFAULT_TIME_ZONE = UTC_ZONE

const MINUTE_MS = 60_000

/** The cities, in their list order (sorted by offset when shown). */
export const CITY_ZONES: ReadonlyArray<readonly [zone: string, city: string]> = [
  ['Pacific/Honolulu', 'Honolulu'],
  ['America/Anchorage', 'Anchorage'],
  ['America/Juneau', 'Juneau'],
  ['America/Los_Angeles', 'Los Angeles'],
  ['America/Phoenix', 'Phoenix'],
  ['America/Vancouver', 'Vancouver'],
  ['America/Denver', 'Denver'],
  ['America/Mexico_City', 'Mexico City'],
  ['America/El_Salvador', 'San Salvador'],
  ['America/Bogota', 'Bogota'],
  ['America/Chicago', 'Chicago'],
  ['America/Lima', 'Lima'],
  ['America/Caracas', 'Caracas'],
  ['America/New_York', 'New York'],
  ['America/Toronto', 'Toronto'],
  ['America/Argentina/Buenos_Aires', 'Buenos Aires'],
  ['America/Halifax', 'Halifax'],
  ['America/Santiago', 'Santiago'],
  ['America/Sao_Paulo', 'Sao Paulo'],
  ['Atlantic/Azores', 'Azores'],
  ['Atlantic/Reykjavik', 'Reykjavik'],
  ['Africa/Casablanca', 'Casablanca'],
  ['Europe/Dublin', 'Dublin'],
  ['Africa/Lagos', 'Lagos'],
  ['Europe/Lisbon', 'Lisbon'],
  ['Europe/London', 'London'],
  ['Africa/Tunis', 'Tunis'],
  ['Europe/Amsterdam', 'Amsterdam'],
  ['Europe/Belgrade', 'Belgrade'],
  ['Europe/Berlin', 'Berlin'],
  ['Europe/Bratislava', 'Bratislava'],
  ['Europe/Brussels', 'Brussels'],
  ['Europe/Budapest', 'Budapest'],
  ['Europe/Copenhagen', 'Copenhagen'],
  ['Africa/Johannesburg', 'Johannesburg'],
  ['Europe/Ljubljana', 'Ljubljana'],
  ['Europe/Luxembourg', 'Luxembourg'],
  ['Europe/Madrid', 'Madrid'],
  ['Europe/Malta', 'Malta'],
  ['Europe/Oslo', 'Oslo'],
  ['Europe/Paris', 'Paris'],
  ['Europe/Prague', 'Prague'],
  ['Europe/Rome', 'Rome'],
  ['Europe/Stockholm', 'Stockholm'],
  ['Europe/Vienna', 'Vienna'],
  ['Europe/Warsaw', 'Warsaw'],
  ['Europe/Zagreb', 'Zagreb'],
  ['Europe/Zurich', 'Zurich'],
  ['Europe/Athens', 'Athens'],
  ['Asia/Bahrain', 'Bahrain'],
  ['Europe/Bucharest', 'Bucharest'],
  ['Africa/Cairo', 'Cairo'],
  ['Europe/Helsinki', 'Helsinki'],
  ['Europe/Istanbul', 'Istanbul'],
  ['Asia/Jerusalem', 'Jerusalem'],
  ['Asia/Kuwait', 'Kuwait'],
  ['Europe/Moscow', 'Moscow'],
  ['Africa/Nairobi', 'Nairobi'],
  ['Asia/Nicosia', 'Nicosia'],
  ['Asia/Qatar', 'Qatar'],
  ['Europe/Riga', 'Riga'],
  ['Asia/Riyadh', 'Riyadh'],
  ['Europe/Sofia', 'Sofia'],
  ['Europe/Tallinn', 'Tallinn'],
  ['Europe/Vilnius', 'Vilnius'],
  ['Asia/Tehran', 'Tehran'],
  ['Asia/Dubai', 'Dubai'],
  ['Asia/Muscat', 'Muscat'],
  ['Asia/Kabul', 'Kabul'],
  ['Asia/Ashgabat', 'Ashgabat'],
  ['Asia/Almaty', 'Astana'],
  ['Asia/Karachi', 'Karachi'],
  ['Asia/Colombo', 'Colombo'],
  ['Asia/Kolkata', 'Kolkata'],
  ['Asia/Kathmandu', 'Kathmandu'],
  ['Asia/Dhaka', 'Dhaka'],
  ['Asia/Yangon', 'Yangon'],
  ['Asia/Bangkok', 'Bangkok'],
  ['Asia/Ho_Chi_Minh', 'Ho Chi Minh'],
  ['Asia/Jakarta', 'Jakarta'],
  ['Asia/Chongqing', 'Chongqing'],
  ['Asia/Hong_Kong', 'Hong Kong'],
  ['Asia/Kuala_Lumpur', 'Kuala Lumpur'],
  ['Asia/Manila', 'Manila'],
  ['Australia/Perth', 'Perth'],
  ['Asia/Shanghai', 'Shanghai'],
  ['Asia/Singapore', 'Singapore'],
  ['Asia/Taipei', 'Taipei'],
  ['Asia/Seoul', 'Seoul'],
  ['Asia/Tokyo', 'Tokyo'],
  ['Australia/Brisbane', 'Brisbane'],
  ['Australia/Adelaide', 'Adelaide'],
  ['Australia/Sydney', 'Sydney'],
  ['Pacific/Norfolk', 'Norfolk Island'],
  ['Pacific/Auckland', 'New Zealand'],
  ['Pacific/Fakaofo', 'Tokelau'],
  ['Pacific/Chatham', 'Chatham Islands'],
]

const CITY_ZONE_IDS = new Set(CITY_ZONES.map(([zone]) => zone))

/** A setting the chart knows: UTC, Exchange, This computer or one of the cities. */
export function isTimeZoneSetting(value: unknown): value is string {
  return typeof value === 'string' && (value === UTC_ZONE || value === EXCHANGE_ZONE || value === LOCAL_ZONE || CITY_ZONE_IDS.has(value))
}

/** A clock: what to add to a UTC time to read its wall time with getUTC*(). */
export interface ZoneClock {
  /** The IANA zone it reads ('Etc/UTC', 'Asia/Kolkata'), or 'local'. */
  readonly zone: string
  offsetMs(time: number): number
}

export const UTC_CLOCK: ZoneClock = { zone: UTC_ZONE, offsetMs: () => 0 }

export const LOCAL_CLOCK: ZoneClock = {
  zone: LOCAL_ZONE,
  offsetMs: (time) => -new Date(time).getTimezoneOffset() * MINUTE_MS,
}

const clocks = new Map<string, ZoneClock>()
/** Offsets change on a quarter hour at most (Adelaide's at :30 UTC, Chatham's at :45). */
const BUCKET_MS = 15 * MINUTE_MS
const CACHE_LIMIT = 50_000

function cityClock(zone: string): ZoneClock {
  let parts: Intl.DateTimeFormat
  try {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone: zone, hourCycle: 'h23',
      year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    })
  } catch {
    // A zone this browser doesn't know reads as UTC.
    return { zone, offsetMs: () => 0 }
  }
  const cache = new Map<number, number>()
  const measure = (time: number): number => {
    const read: Record<string, number> = {}
    for (const part of parts.formatToParts(time)) if (part.type !== 'literal') read[part.type] = Number(part.value)
    const wall = Date.UTC(read.year, read.month - 1, read.day, read.hour % 24, read.minute, read.second)
    return wall - Math.floor(time / 1000) * 1000
  }
  return {
    zone,
    offsetMs(time) {
      const bucket = Math.floor(time / BUCKET_MS)
      let offset = cache.get(bucket)
      if (offset === undefined) {
        // Read at the bucket's start: every time in it has the same offset.
        offset = measure(bucket * BUCKET_MS)
        if (cache.size >= CACHE_LIMIT) cache.clear()
        cache.set(bucket, offset)
      }
      return offset
    },
  }
}

/** The clock for an IANA zone, 'local' or UTC. */
export function clockFor(zone: string): ZoneClock {
  if (zone === UTC_ZONE || zone === 'UTC') return UTC_CLOCK
  if (zone === LOCAL_ZONE) return LOCAL_CLOCK
  let clock = clocks.get(zone)
  if (!clock) {
    clock = cityClock(zone)
    clocks.set(zone, clock)
  }
  return clock
}

/** The clock a setting reads on a chart of a market on `exchangeZone`. */
export function settingClock(setting: string, exchangeZone: string): ZoneClock {
  if (setting === EXCHANGE_ZONE) return clockFor(exchangeZone)
  return clockFor(isTimeZoneSetting(setting) ? setting : DEFAULT_TIME_ZONE)
}

/** The UTC time of a wall time on `clock`: the first, when autumn has it
 *  twice; a time the clock skips as spring comes reads as the hour after. */
export function fromWallTime(clock: ZoneClock, wall: number): number {
  const near = wall - clock.offsetMs(wall)
  const candidates = [near, wall - clock.offsetMs(near)].sort((a, b) => a - b)
  return candidates.find((time) => time + clock.offsetMs(time) === wall) ?? candidates[1]
}

/** A time as a date-and-time field's value on `clock`, to the minute: "2026-11-21T10:08". */
export function wallInputValue(time: number, clock: ZoneClock): string {
  return new Date(time + clock.offsetMs(time)).toISOString().slice(0, 16)
}

/** The time a date-and-time field's value means on `clock` (NaN for a value that isn't one). */
export function timeOfWallInput(value: string, clock: ZoneClock): number {
  const wall = Date.parse(`${value}Z`)
  return Number.isFinite(wall) ? fromWallTime(clock, wall) : Number.NaN
}

/** "UTC+5:30", "UTC-7", "UTC" for an offset in milliseconds. */
export function offsetText(offsetMs: number): string {
  const minutes = Math.round(offsetMs / MINUTE_MS)
  if (minutes === 0) return 'UTC'
  const sign = minutes > 0 ? '+' : '-'
  const hours = Math.floor(Math.abs(minutes) / 60)
  const rest = Math.abs(minutes) % 60
  return `UTC${sign}${hours}${rest ? `:${String(rest).padStart(2, '0')}` : ''}`
}

export interface ZoneChoice {
  value: string
  label: string
}

/** The time zone list: UTC, Exchange and This computer, then the cities by
 *  today's offset, labelled "(UTC+5:30) Kolkata". */
export function timeZoneChoices(now = Date.now()): ZoneChoice[] {
  const cities = CITY_ZONES.map(([zone, city], order) => ({ zone, city, order, offset: clockFor(zone).offsetMs(now) }))
    .sort((a, b) => a.offset - b.offset || a.order - b.order)
  return [
    { value: UTC_ZONE, label: 'UTC' },
    { value: EXCHANGE_ZONE, label: 'Exchange' },
    { value: LOCAL_ZONE, label: 'This computer' },
    ...cities.map(({ zone, city, offset }) => ({ value: zone, label: `(${offsetText(offset)}) ${city}` })),
  ]
}

/** How a setting reads in the list. */
export function timeZoneLabel(setting: string, now = Date.now()): string {
  return timeZoneChoices(now).find((choice) => choice.value === setting)?.label ?? 'UTC'
}

// ----- the exchange's zone ------------------------------------------------------------

/** Exchanges by the code a listing's symbol carries ('VOD:LSE'). */
const EXCHANGE_ZONES: Readonly<Record<string, string>> = {
  NASDAQ: 'America/New_York', NYSE: 'America/New_York', AMEX: 'America/New_York', ARCA: 'America/New_York',
  'NYSE ARCA': 'America/New_York', 'NYSE AMERICAN': 'America/New_York', BATS: 'America/New_York', CBOE: 'America/New_York',
  IEX: 'America/New_York', OTC: 'America/New_York',
  TSX: 'America/Toronto', TSXV: 'America/Toronto', CSE: 'America/Toronto', NEO: 'America/Toronto',
  BMV: 'America/Mexico_City', BVMF: 'America/Sao_Paulo', B3: 'America/Sao_Paulo', BCBA: 'America/Argentina/Buenos_Aires',
  BCS: 'America/Santiago', BVL: 'America/Lima', BVC: 'America/Bogota',
  LSE: 'Europe/London', AQUIS: 'Europe/London', ISE: 'Europe/Dublin', EURONEXT: 'Europe/Paris', EPA: 'Europe/Paris',
  AMS: 'Europe/Amsterdam', EBR: 'Europe/Brussels', ELI: 'Europe/Lisbon', XETR: 'Europe/Berlin', XETRA: 'Europe/Berlin',
  FSX: 'Europe/Berlin', FWB: 'Europe/Berlin', XFRA: 'Europe/Berlin', MUN: 'Europe/Berlin', STU: 'Europe/Berlin',
  SIX: 'Europe/Zurich', BME: 'Europe/Madrid', MTA: 'Europe/Rome', MIL: 'Europe/Rome', VSE: 'Europe/Vienna',
  WSE: 'Europe/Warsaw', GPW: 'Europe/Warsaw', PSE: 'Europe/Prague', BET: 'Europe/Budapest', OMX: 'Europe/Stockholm',
  OMXSTO: 'Europe/Stockholm', STO: 'Europe/Stockholm', CPH: 'Europe/Copenhagen', OMXCOP: 'Europe/Copenhagen',
  HEL: 'Europe/Helsinki', OMXHEX: 'Europe/Helsinki', OSL: 'Europe/Oslo', OSE: 'Europe/Oslo', ICEX: 'Atlantic/Reykjavik',
  ATHEX: 'Europe/Athens', BIST: 'Europe/Istanbul', MOEX: 'Europe/Moscow', TASE: 'Asia/Jerusalem', JSE: 'Africa/Johannesburg',
  EGX: 'Africa/Cairo', NSE: 'Asia/Kolkata', BSE: 'Asia/Kolkata', TADAWUL: 'Asia/Riyadh', DFM: 'Asia/Dubai', ADX: 'Asia/Dubai',
  QE: 'Asia/Qatar', KSE: 'Asia/Karachi', PSX: 'Asia/Karachi', DSE: 'Asia/Dhaka', CSE_LK: 'Asia/Colombo',
  HKEX: 'Asia/Hong_Kong', HKSE: 'Asia/Hong_Kong', SSE: 'Asia/Shanghai', SZSE: 'Asia/Shanghai', TSE: 'Asia/Tokyo',
  JPX: 'Asia/Tokyo', KRX: 'Asia/Seoul', KOSDAQ: 'Asia/Seoul', TWSE: 'Asia/Taipei', TPEX: 'Asia/Taipei', SGX: 'Asia/Singapore',
  SET: 'Asia/Bangkok', IDX: 'Asia/Jakarta', MYX: 'Asia/Kuala_Lumpur', BURSA: 'Asia/Kuala_Lumpur', PHS: 'Asia/Manila',
  HOSE: 'Asia/Ho_Chi_Minh', HNX: 'Asia/Ho_Chi_Minh', ASX: 'Australia/Sydney', NZX: 'Pacific/Auckland',
}

/** The zone of the exchange a market trades on: a 'TICKER:VENUE' symbol takes
 *  its venue's zone ('VOD:LSE' is London's), or UTC for a venue not listed.
 *  A symbol without a venue takes `plainZone` (UTC unless the data source
 *  says otherwise, e.g. New York for US tickers, currencies and commodities). */
export function exchangeTimeZone(symbol: string, plainZone: string = UTC_ZONE): string {
  const [, venue] = symbol.toUpperCase().split(':')
  if (venue !== undefined) return EXCHANGE_ZONES[venue.trim()] ?? UTC_ZONE
  return plainZone
}
