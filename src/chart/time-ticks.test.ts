import { describe, expect, it } from 'vitest'
import { computeTimeTicks, formatFullTime, formatTimeTickLabel, TimeScale } from './scales'

const HOUR = 3_600_000
const DAY = 24 * HOUR

function scale(times: number[], visibleBars: number, plotWidth = 1000): TimeScale {
  const ts = new TimeScale()
  ts.setTimes(times)
  ts.plotWidth = plotWidth
  ts.view = { start: times.length - visibleBars, end: times.length }
  return ts
}

describe('time axis ticks', () => {
  it('fall on whole hours counted from midnight on an hourly chart', () => {
    // 1H bars from 3 Oct 05:00 UTC for a week; the test runs in UTC (TZ unset).
    const start = Date.UTC(2026, 9, 3, 5)
    const times = Array.from({ length: 24 * 7 }, (_, i) => start + i * HOUR)
    const ts = scale(times, 24 * 4)
    const ticks = computeTimeTicks(ts)
    expect(ticks.length).toBeGreaterThan(3)
    // Evenly spaced on the clock: the same whole number of hours apart.
    const gaps = new Set(ticks.slice(1).map((tick, i) => tick.time - ticks[i].time))
    expect(gaps.size).toBe(1)
    expect([...gaps][0] % HOUR).toBe(0)
    // A day's first tick is its first bar (hour 0 on the chart's clock, UTC
    // by default), not hours into the day.
    const dayTicks = ticks.filter((tick, i) => i > 0 && new Date(tick.time).getUTCDate() !== new Date(ticks[i - 1].time).getUTCDate())
    expect(dayTicks.length).toBeGreaterThan(0)
    for (const tick of dayTicks) expect(new Date(tick.time).getUTCHours()).toBe(0)
  })

  it('put month names on the first bar of the month on a daily chart', () => {
    const start = Date.UTC(2026, 0, 1)
    const times = Array.from({ length: 300 }, (_, i) => start + i * DAY)
    const ts = scale(times, 300)
    const ticks = computeTimeTicks(ts)
    let prev: number | null = null
    for (const tick of ticks) {
      const label = formatTimeTickLabel(tick.time, prev, DAY)
      if (/^[A-Z][a-z]{2}$/.test(label)) expect(new Date(tick.time).getUTCDate()).toBe(1)
      prev = tick.time
    }
  })
})

describe('daily dates', () => {
  it('read the UTC day a daily bar opens on', () => {
    // 8 Oct 00:00 UTC is 7 Oct in New York: the bar is still 8 Oct.
    const time = Date.UTC(2026, 9, 8)
    expect(formatFullTime(time, DAY)).toBe("Thu 08 Oct '26")
  })
})

describe('the scale’s bar length', () => {
  it('isn’t shortened by the shorter last bar of a length that restarts at midnight', () => {
    const H = 3_600_000
    const times: number[] = []
    for (let day = 0; day < 3; day += 1) for (const hour of [0, 5, 10, 15, 20]) times.push(Date.UTC(2026, 9, 6 + day, hour))
    const ts = new TimeScale()
    ts.setTimes(times)
    expect(ts.intervalMs).toBe(5 * H)
  })

  it('still reads daily and weekly bars, which all start at midnight', () => {
    const DAY = 86_400_000
    const daily = new TimeScale()
    daily.setTimes([0, 1, 2, 5, 6].map((day) => Date.UTC(2026, 9, 5) + day * DAY))
    expect(daily.intervalMs).toBe(DAY)
    const weekly = new TimeScale()
    weekly.setTimes([0, 1, 2].map((week) => Date.UTC(2026, 9, 5) + week * 7 * DAY))
    expect(weekly.intervalMs).toBe(7 * DAY)
  })
})
