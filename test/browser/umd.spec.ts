import { expect, test } from '@playwright/test'

// The one-file build a <script> tag loads: everything in it, nothing fetched later.

test('the UMD build draws a chart with an indicator and the drawing tools, from one file', async ({ page }) => {
  const errors: string[] = []
  const requests: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('request', (request) => requests.push(request.url()))
  await page.goto('/test/browser/pages/umd.html')
  await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true)
  const result = await page.evaluate(async () => {
    const w = window as unknown as { CandlCharts: { version: string; dispose(id: string): void }; chart: any; indicator: string | null }
    const loaded = await w.chart.ready()
    const armed = w.chart.setDrawingTool('trend-line')
    const state = {
      version: typeof w.CandlCharts.version,
      loaded,
      bars: w.chart.getDataList().length,
      indicator: w.indicator !== null && w.chart.getIndicators().length === 1,
      armed,
      sidebar: document.querySelector('.candl-toolbar') !== null,
      canvas: document.querySelector('#chart canvas') !== null,
    }
    w.CandlCharts.dispose('chart')
    return { ...state, left: document.getElementById('chart')!.children.length }
  })
  expect(result).toEqual({ version: 'string', loaded: true, bars: 400, indicator: true, armed: true, sidebar: true, canvas: true, left: 0 })
  expect(requests.filter((url) => url.includes('/chunks/'))).toEqual([])
  expect(errors).toEqual([])
})

test('the UMD build makes a workspace too, with nothing fetched', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  await page.goto('/test/browser/pages/umd.html')
  await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true)
  const result = await page.evaluate(async () => {
    const w = window as unknown as { CandlCharts: { initWorkspace(id: string, options: unknown): Promise<any>; dispose(id: string): void } }
    w.CandlCharts.dispose('chart')
    const ws = await w.CandlCharts.initWorkspace('chart', { desktops: { storage: false }, symbol: { ticker: 'U' }, period: { span: 1, type: 'day' } })
    ws.setLayout('2h')
    const charts = ws.charts().length
    ws.dispose()
    return { charts, left: document.getElementById('chart')!.children.length }
  })
  expect(result).toEqual({ charts: 2, left: 0 })
  expect(requests.filter((url) => url.includes('/chunks/'))).toEqual([])
})

test('the minified ES build (dist/browser) draws the same chart, fetching its chunks from beside it', async ({ page }) => {
  const errors: string[] = []
  const requests: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('request', (request) => requests.push(new URL(request.url()).pathname))
  await page.goto('/test/browser/pages/minified.html')
  await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true)
  const result = await page.evaluate(async () => {
    const w = window as unknown as { version: string; chart: any; indicator: string | null }
    const loaded = await w.chart.ready()
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    return {
      version: typeof w.version,
      loaded,
      bars: w.chart.getDataList().length,
      indicator: w.indicator !== null,
      armed: w.chart.setDrawingTool('trend-line'),
      sidebar: document.querySelector('.candl-toolbar') !== null,
      picture: w.chart.toImage().startsWith('data:image/png'),
    }
  })
  expect(result).toEqual({ version: 'string', loaded: true, bars: 400, indicator: true, armed: true, sidebar: true, picture: true })
  const scripts = requests.filter((path) => path.endsWith('.js'))
  expect(scripts.length).toBeGreaterThan(2)
  expect(scripts.every((path) => path.startsWith('/dist/browser/'))).toBe(true)
  expect(errors).toEqual([])
})
