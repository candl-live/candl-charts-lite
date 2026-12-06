// The same tests are in src/shared/ of candl-charts-crypto-markets and candl-charts-indian-markets (there with those packages' names); change them together.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTelemetry, installOf } from './telemetry'

// The usage counts: who sends (the install script's id, else one kept in the browser), what a batch
// holds, when it goes, and every way of sending nothing.

const INSTALLED = 'cik_1b4e28ba-2fa1-41d2-883f-0016d3cca427'
const UNSET = 'cik_00000000-0000-0000-0000-000000000000'
const OFF = 'cik_ffffffff-ffff-ffff-ffff-ffffffffffff'
const PKG = 'candl-charts-lite'

let fetched: ReturnType<typeof vi.fn>
const sent = () => fetched.mock.calls.map(([url, init]) => ({ url: String(url), init: init as RequestInit, body: JSON.parse(String((init as RequestInit).body)) }))

// These tests run where there is no page: a stand-in for what the sender reads of one.
let listeners: Record<string, Array<() => void>>
function page(): void {
  const kept = new Map<string, string>()
  listeners = {}
  vi.stubGlobal('localStorage', {
    get length() { return kept.size },
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, String(value)),
    clear: () => kept.clear(),
  })
  vi.stubGlobal('location', { hostname: 'charts.example.com' })
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: () => undefined })
  vi.stubGlobal('addEventListener', (type: string, handler: () => void) => void (listeners[type] ??= []).push(handler))
  vi.stubGlobal('window', { dispatchEvent: (event: Event) => (listeners[event.type] ?? []).forEach((handler) => handler()) })
}

beforeEach(() => {
  vi.useFakeTimers()
  page()
  fetched = vi.fn(async () => new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', fetched)
  // A browser a person drives (the test environment's own says a program does).
  vi.stubGlobal('navigator', { webdriver: false })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('who is sending', () => {
  it('is the id the install script wrote', () => {
    expect(installOf(PKG, INSTALLED)).toEqual({ id: INSTALLED, src: 'install' })
    expect(localStorage.length).toBe(0)
  })

  it('is an id made once and kept in this browser when no install script ran', () => {
    const first = installOf(PKG, UNSET)
    expect(first?.src).toBe('runtime')
    expect(first?.id).toMatch(/^cik_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
    expect(installOf(PKG, UNSET)).toEqual(first)
    expect(installOf('candl-charts-crypto-markets', UNSET)?.id).not.toBe(first?.id)
  })

  it('is nobody when the package was installed with telemetry off', () => {
    expect(installOf(PKG, OFF)).toBeNull()
    expect(localStorage.length).toBe(0)
  })
})

describe('the usage counts', () => {
  it('go a few seconds later as one batch: the install, the package, the page’s hostname and how many of each', () => {
    const telemetry = createTelemetry(PKG, '1.2.3', INSTALLED)
    telemetry.track('load')
    telemetry.track('provider_use', 'binance')
    telemetry.track('symbol_set', 'binance:BTCUSDT')
    telemetry.track('symbol_set', 'binance:BTCUSDT')
    expect(fetched).not.toHaveBeenCalled()
    vi.advanceTimersByTime(5000)
    const [batch] = sent()
    expect(batch!.url).toBe('https://api.candl.live/api/package-events')
    expect(batch!.body).toEqual({
      v: 1, id: INSTALLED, pkg: PKG, ver: '1.2.3', src: 'install', host: location.hostname,
      events: [{ n: 'load', l: '', c: 1 }, { n: 'provider_use', l: 'binance', c: 1 }, { n: 'symbol_set', l: 'binance:BTCUSDT', c: 2 }],
    })
    expect(Object.keys(batch!.body).sort()).toEqual(['events', 'host', 'id', 'pkg', 'src', 'v', 'ver'])
  })

  it('go without cookies, without the page’s address, and as text so the browser asks nothing first', () => {
    const telemetry = createTelemetry(PKG, '1.2.3', INSTALLED)
    telemetry.track('provider_use', 'kraken')
    telemetry.flush()
    const [batch] = sent()
    expect(batch!.init).toMatchObject({ method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true, headers: { 'Content-Type': 'text/plain' } })
  })

  it('count a page’s use of the package once a day per browser', () => {
    vi.setSystemTime(new Date('2026-12-06T10:00:00Z'))
    const telemetry = createTelemetry(PKG, '1.2.3', INSTALLED)
    telemetry.track('load')
    telemetry.flush()
    // Another page the same day.
    const again = createTelemetry(PKG, '1.2.3', INSTALLED)
    again.track('load')
    again.flush()
    expect(sent()).toHaveLength(1)
    vi.setSystemTime(new Date('2026-12-07T10:00:00Z'))
    const next = createTelemetry(PKG, '1.2.3', INSTALLED)
    next.track('load')
    next.flush()
    expect(sent()).toHaveLength(2)
  })

  it('count a thing once a page with trackOnce', () => {
    const telemetry = createTelemetry(PKG, '1.2.3', INSTALLED)
    telemetry.trackOnce('provider_use', 'binance')
    telemetry.trackOnce('provider_use', 'binance')
    telemetry.trackOnce('provider_use', 'kraken')
    telemetry.flush()
    expect(sent()[0]!.body.events).toEqual([{ n: 'provider_use', l: 'binance', c: 1 }, { n: 'provider_use', l: 'kraken', c: 1 }])
  })

  it('cut a label to 48 characters and need one for anything but load', () => {
    const telemetry = createTelemetry(PKG, '1.2.3', INSTALLED)
    telemetry.track('symbol_set', 'x'.repeat(80))
    telemetry.track('indicator_add', '')
    telemetry.flush()
    expect(sent()[0]!.body.events).toEqual([{ n: 'symbol_set', l: 'x'.repeat(48), c: 1 }])
  })

  it('say the id was made in the browser when no install script ran', () => {
    const telemetry = createTelemetry(PKG, '1.2.3', UNSET)
    telemetry.track('provider_use', 'binance')
    telemetry.flush()
    expect(sent()[0]!.body).toMatchObject({ src: 'runtime', id: localStorage.getItem(`candl-charts.install.v1.${PKG}`) })
  })

  it('go when the page is hidden, and stop after 30 batches a page', () => {
    const telemetry = createTelemetry(PKG, '1.2.3', INSTALLED)
    telemetry.track('provider_use', 'binance')
    window.dispatchEvent(new Event('pagehide'))
    expect(sent()).toHaveLength(1)
    for (let i = 0; i < 40; i += 1) {
      telemetry.track('symbol_set', `binance:S${i}`)
      telemetry.flush()
    }
    expect(sent()).toHaveLength(30)
  })

  it('can be sent elsewhere (CandL’s own tests)', () => {
    const telemetry = createTelemetry(PKG, '1.2.3', INSTALLED)
    telemetry.track('provider_use', 'binance', { endpoint: 'http://127.0.0.1:3001/api/package-events' })
    telemetry.flush()
    expect(sent()[0]!.url).toBe('http://127.0.0.1:3001/api/package-events')
  })
})

describe('nothing is sent', () => {
  const nothing = (telemetry: ReturnType<typeof createTelemetry>, option?: false) => {
    telemetry.track('load', '', option)
    telemetry.track('provider_use', 'binance', option)
    telemetry.trackOnce('symbol_set', 'binance:BTCUSDT', option)
    telemetry.flush()
    vi.advanceTimersByTime(60_000)
    expect(fetched).not.toHaveBeenCalled()
  }

  it('with telemetry: false', () => {
    nothing(createTelemetry(PKG, '1.2.3', INSTALLED), false)
    expect(localStorage.length).toBe(0)
  })

  it('when the package was installed with telemetry off', () => {
    nothing(createTelemetry(PKG, '1.2.3', OFF))
    expect(localStorage.length).toBe(0)
  })

  it('when the browser asks not to be tracked', () => {
    vi.stubGlobal('navigator', { doNotTrack: '1' })
    nothing(createTelemetry(PKG, '1.2.3', INSTALLED))
    vi.stubGlobal('navigator', { globalPrivacyControl: true })
    nothing(createTelemetry(PKG, '1.2.3', INSTALLED))
  })

  it('from a browser a program drives (a test run, a crawler)', () => {
    vi.stubGlobal('navigator', { webdriver: true })
    nothing(createTelemetry(PKG, '1.2.3', INSTALLED))
  })

  it('when a send fails: nothing is thrown and nothing is tried again', async () => {
    fetched.mockRejectedValue(new Error('offline'))
    const telemetry = createTelemetry(PKG, '1.2.3', INSTALLED)
    telemetry.track('provider_use', 'binance')
    telemetry.flush()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fetched).toHaveBeenCalledTimes(1)
  })

  it('when fetch itself throws', () => {
    vi.stubGlobal('fetch', () => { throw new Error('blocked') })
    const telemetry = createTelemetry(PKG, '1.2.3', INSTALLED)
    telemetry.track('provider_use', 'binance')
    expect(() => telemetry.flush()).not.toThrow()
  })
})
