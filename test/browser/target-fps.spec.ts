import { expect, test, type Page } from '@playwright/test'
import { drivenFrames, openHarness } from './support'

// Can the chart keep a display of 60, 120, 144 or 240 frames a second fed? The browser here
// doesn't hold its frames to the display's rate, and the chart is changed on every one of them
// (the view slides, the crosshair moves, live updates land), so the frames it paints each second
// are what it can keep up with. Each target asks two things of each scenario: at least that many
// painted frames a second, and 95 in 100 frames doing all their work within one frame of that rate.
//
// Two scenarios have a known limit below 240 (`paintsUpTo`): there the browser's own drawing of
// what the chart asked for (long anti-aliased lines, a thousand drawings) takes longer than the
// chart's work, so above the limit only the chart's work is held to the frame. A machine that
// draws faster may pass them outright; the measured rate is reported either way.

test.use({ launchOptions: { args: ['--disable-frame-rate-limit'] } })

const TARGETS = [60, 120, 144, 240]
const MINUTE = 60_000
const START = Date.UTC(2026, 0, 1)

function drawingsJson(lines: number, notes: number, bars: number, span: number): string {
  const at = (index: number): number => START + (bars - span + (index % span)) * MINUTE
  const base = (id: string) => ({ id, lineColor: '#2962ff', lineOpacity: 1, lineWidth: 1, lineStyle: 'solid', locked: false })
  const out: unknown[] = []
  for (let i = 0; i < lines; i++) {
    const from = (i * 37) % (span - 60)
    out.push({ ...base(`line-${i}`), kind: 'trend-line', name: `Trend Line ${i + 1}`, a: { time: at(from), price: 80 + (i % 40) }, b: { time: at(from + 50), price: 84 + (i % 40) } })
  }
  for (let i = 0; i < notes; i++) {
    out.push({ ...base(`note-${i}`), kind: 'note', name: `Note ${i + 1}`, point: { time: at((i * 53) % span), price: 85 + (i % 30) }, text: `Note ${i + 1}: a level worth watching`, textColor: '#131722', fontSize: 14, bold: false, italic: false, fillColor: '#fff59d', fillOpacity: 1 })
  }
  return JSON.stringify(out)
}

interface Scenario {
  name: string
  /** Bars shown at once. */
  show: number
  pointer: boolean
  /** The highest target whose painted frames a second this scenario is held to; absent: all of them. */
  paintsUpTo?: number
  open(page: Page): Promise<void>
}

const withIndicators = (count: number, names: string[]) => async (page: Page): Promise<void> => {
  await page.evaluate(async ({ count, names }) => {
    const chart = window.makeChart('chart', { count })
    for (const name of names) chart.createIndicator(name)
    await chart.ready()
    await window.settled()
  }, { count, names })
}

const SCENARIOS: Scenario[] = [
  { name: 'a plain chart', show: 160, pointer: false, open: withIndicators(10_000, []) },
  { name: 'three indicators and the crosshair', show: 160, pointer: true, open: withIndicators(10_000, ['VOL', 'MA', 'RSI']) },
  { name: 'the widest view (2,500 bars) of 100,000 loaded, with three indicators', show: 2500, pointer: true, paintsUpTo: 120, open: withIndicators(100_000, ['VOL', 'MA', 'RSI']) },
  {
    name: '1,000 drawings, 100 of them notes, under the pointer',
    show: 600,
    pointer: true,
    paintsUpTo: 144,
    open: async (page) => {
      const taken = await page.evaluate(async (json) => {
        const chart = window.makeChart('chart', { count: 10_000, options: { drawings: {} } })
        await chart.ready()
        await window.settled()
        const count = chart.importDrawings(json)
        await window.drawn()
        return count
      }, drawingsJson(900, 100, 10_000, 800))
      expect(taken).toBe(1000)
    },
  },
]

test.describe('performance: target frame rates', () => {
  for (const target of TARGETS) {
    test.describe(`${target} frames a second`, () => {
      for (const scenario of SCENARIOS) {
        test(scenario.name, async ({ page }) => {
          await openHarness(page)
          await scenario.open(page)
          const result = await drivenFrames(page, 2500, scenario.show, scenario.pointer)
          const said = JSON.stringify(result)
          test.info().annotations.push({ type: 'frames', description: said })
          if (target <= (scenario.paintsUpTo ?? Infinity)) expect(result.fps, said).toBeGreaterThanOrEqual(target)
          else test.info().annotations.push({ type: 'known limit', description: `painted ${result.fps} frames a second; held to ${scenario.paintsUpTo}` })
          expect(result.p95Ms, said).toBeLessThanOrEqual(1000 / target)
        })
      }
    })
  }
})
