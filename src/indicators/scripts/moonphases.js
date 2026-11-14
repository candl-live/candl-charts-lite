//@version   4
//@name      Moon Phases
//@short     Moon
//@placement overlay
//@category  Other

// The standard "Moon phases", line for line.
// For each bar's close time (UTC) it estimates the lunation number
// k = (day of year / 364.25 + year − 1900) · 12.3685; a fractional part below
// 0.5 means the last phase was a new moon (waxing), otherwise a full moon
// (waning). It then computes that phase's time with a short series of
// corrections (Meeus-style, a few minutes' accuracy), and marks the bar where
// the time of the last phase changes: a new moon above the bar, a full moon
// below it. The background isn't tinted by the phase: an indicator here
// can't do that per bar.
const showNew = input.bool('showNew', 'New Moon', true, { legend: false })
const showFull = input.bool('showFull', 'Full Moon', true, { legend: false })

const RAD = Math.PI / 180
const DAY = 86400000

// Bar length: the smallest positive step; a bar closes that long after it opens.
let step = Infinity
for (let i = 1; i < Math.min(bar_count, 200); i++) {
  const d = time[i] - time[i - 1]
  if (d > 0 && d < step) step = d
}

function dayOfYear(t) {
  const d = new Date(t)
  return Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 1)) / DAY) + 1
}

// A Julian day to a UTC timestamp, whole seconds.
function fromJulianDay(jd) {
  const z = Math.floor(jd + 0.5)
  const f = (jd + 0.5) % 1
  const alpha = Math.floor((z - 1867216.25) / 36524.25)
  const a = z < 2299161 ? z : z + 1 + alpha - Math.floor(alpha / 4)
  const b = a + 1524
  const c = Math.floor((b - 122.1) / 365.25)
  const d = Math.floor(365.25 * c)
  const e = Math.floor((b - d) / 30.6001)
  const dayFloat = b - d - Math.floor(30.6001 * e) + f
  const day = Math.trunc(dayFloat)
  const month = e < 13.5 ? Math.trunc(e - 1) : Math.trunc(e - 13)
  const year = month > 2.5 ? Math.trunc(c - 4716) : Math.trunc(c - 4715)
  const seconds = Math.trunc((dayFloat % 1) * 86400)
  return Date.UTC(year, month - 1, day) + seconds * 1000
}

// The last phase before t: [phase (+1 new, −1 full), time of that phase].
function lastPhase(t) {
  const year = new Date(t).getUTCFullYear()
  let k = (dayOfYear(t) / 364.25 + year - 1900) * 12.3685
  let phase
  if (k % 1 < 0.5) {
    k = Math.floor(k)
    phase = 1
  } else {
    k = Math.floor(k) + 0.5
    phase = -1
  }
  const T = k / 1236.85
  const anomalySun = (359.2242 + 29.10535608 * k - 0.0000333 * T ** 2 - 0.00000347 * T ** 3) * RAD
  const anomalyMoon = (306.0253 + 385.81691806 * k + 0.0107306 * T ** 2 + 0.00001236 * T ** 3) * RAD
  const f = (21.2964 + (390.67050646 * k - 0.0016528 * T ** 2 - 0.00000239 * T ** 3)) * RAD
  const dev = (0.1734 - 0.000393 * T) * Math.sin(anomalySun) +
    0.0021 * Math.sin(2 * anomalySun) -
    0.4068 * Math.sin(anomalyMoon) +
    0.0161 * Math.sin(2 * anomalyMoon) -
    0.0004 * Math.sin(3 * anomalyMoon) +
    0.0104 * Math.sin(2 * f) -
    0.0051 * Math.sin(anomalySun + anomalyMoon) -
    0.0074 * Math.sin(anomalySun - anomalyMoon) +
    0.0004 * Math.sin(2 * f + anomalySun) -
    0.0004 * Math.sin(2 * f - anomalySun) -
    0.0006 * Math.sin(2 * f + anomalyMoon) +
    0.001 * Math.sin(2 * f - anomalyMoon) +
    0.0005 * Math.sin(anomalySun + 2 * anomalyMoon)
  const julianDate = 2415020.75933 + 29.53058868 * k + 0.0001178 * T ** 2 - 0.000000155 * T ** 3 +
    0.00033 * Math.sin(166.56 * RAD + 132.87 * RAD * T - 0.009173 * RAD * T ** 2) + dev
  return [phase, fromJulianDay(julianDate)]
}

if (Number.isFinite(step)) {
  let prevTime = NaN // timeLastMoonPhase[1]
  let adjusted = null // moonPhaseAdjusted
  for (let i = 0; i < bar_count; i++) {
    const closeTime = time[i] + step
    const [phase, at] = lastPhase(closeTime)
    // A phase time not yet passed falls back to the previous bar's.
    const timeLast = at >= closeTime ? prevTime : at
    const changed = i > 0 && Number.isFinite(timeLast) && Number.isFinite(prevTime) && timeLast !== prevTime
    const before = adjusted
    if (i === 0 || changed) adjusted = phase
    // moonType: the adjusted phase changed on this bar.
    if (i > 0 && adjusted !== before) {
      if (phase === 1 && showNew) marker(i, { position: 'above', shape: 'circle', color: 'rgba(33,150,243,0.5)' })
      if (phase === -1 && showFull) marker(i, { position: 'below', shape: 'circle', color: 'rgba(255,255,255,0.5)' })
    }
    prevTime = timeLast
  }
}
