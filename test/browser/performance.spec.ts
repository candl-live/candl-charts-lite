import { expect, test } from '@playwright/test'
import { frameRate, liveFeed, openHarness } from './support'

// 10,000 bars and 20 live updates a second while the chart is panned and zoomed:
// it should keep 55 frames a second or more (the frame rate counts painting and
// compositing; the average frame time would be capped by the display).

test.describe('performance', () => {
  test('on a desktop screen, panning and zooming', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(async () => {
      const chart = window.makeChart('chart', { count: 10_000 })
      for (const name of ['VOL', 'MA', 'RSI']) chart.createIndicator(name)
      await chart.ready()
    })
    await page.waitForTimeout(500)
    const stop = await liveFeed(page, 20)
    const result = await frameRate(page, 6000, async () => {
      const start = Date.now()
      let direction = 1
      await page.mouse.move(600, 300)
      await page.mouse.down()
      while (Date.now() - start < 5800) {
        for (let i = 0; i < 10; i++) await page.mouse.move(600 + direction * i * 25, 300)
        direction = -direction
        await page.mouse.wheel(0, direction * 120)
      }
      await page.mouse.up()
    })
    await stop()
    expect(result.fps, JSON.stringify(result)).toBeGreaterThanOrEqual(55)
  })

  test.describe('on a small touch screen', () => {
    test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true })

    test('one-finger panning', async ({ page, context }) => {
      await openHarness(page)
      await page.evaluate(async () => {
        window.makeChart('chart', { count: 10_000 })
      })
      await page.waitForTimeout(500)
      const stop = await liveFeed(page, 20)
      const session = await context.newCDPSession(page)
      const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
        session.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
      const before = await page.screenshot()
      const result = await frameRate(page, 5000, async () => {
        const start = Date.now()
        let direction = 1
        while (Date.now() - start < 4800) {
          await touch('touchStart', 200, 300)
          for (let i = 1; i <= 12; i++) await touch('touchMove', 200 + direction * i * 10, 300)
          await touch('touchEnd')
          direction = -direction
        }
      })
      await touch('touchStart', 300, 300)
      for (let i = 1; i <= 12; i++) await touch('touchMove', 300 - i * 15, 300)
      await touch('touchEnd')
      await stop()
      await page.waitForTimeout(300)
      expect(result.fps, JSON.stringify(result)).toBeGreaterThanOrEqual(55)
      expect((await page.screenshot()).equals(before)).toBe(false)
    })
  })
})
