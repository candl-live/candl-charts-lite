import type { Page } from '@playwright/test'
import { openHarness } from './support'

// A test adapter, made up for these tests: three providers with invented ids that answer from
// memory. It imitates no real provider; it only exercises the adapter interface.

export async function openWithTestAdapter(page: Page): Promise<void> {
  await openHarness(page)
  await installTestAdapter(page)
}

/** window.testAdapter(options) on the harness page, with storage cleared. */
export async function installTestAdapter(page: Page): Promise<void> {
  await page.evaluate(() => {
    localStorage.clear()
    sessionStorage.clear()
    const w = window as unknown as Record<string, unknown> & { makeBars(count: number): unknown[] }
    const log: unknown[][] = []
    w.adapterLog = log
    const instruments = [
      { id: 'TA-1', ticker: 'AAA1', name: 'Alpha One', type: 'spot', exchange: 'Test X', tickSize: 0.001 },
      { id: 'TA-2', ticker: 'AAB', name: 'Alpha Bee', type: 'perpetual' },
      { id: 'TA-3', ticker: 'ZZZ', name: 'Zed', type: 'spot' },
    ]
    type Ctx = { provider: string; key(): { session?: Record<string, string> } | null; sessionEnded(reason: string): void }
    const needsLogin = (): Error => Object.assign(new Error('log in first'), { reason: 'login' })
    const search = (who: string) => async (query: string, ctx: Ctx) => {
      log.push(['search', who, query])
      if (who === 'test-keyed' && !ctx.key()?.session) throw needsLogin()
      return instruments.filter((entry) => query === '' || entry.ticker.startsWith(query.toUpperCase()))
    }
    const loader = (who: string) => (ctx: Ctx) => {
      ;(w.contexts as Record<string, Ctx> | undefined ?? (w.contexts = {}) as Record<string, Ctx>)[who] = ctx
      return {
        getBars: ({ symbol, type, callback }: { symbol: { nativeId?: string }; type: string; callback(bars: unknown[], more: boolean): void }) => {
          log.push(['getBars', who, symbol.nativeId, type])
          if (who === 'test-keyed' && !ctx.key()?.session) throw needsLogin()
          if (symbol.nativeId === 'TA-FAIL') throw new Error('[test-adapter] the test provider refused this market')
          callback(type === 'init' ? w.makeBars(120) : [], false)
        },
        subscribeBar: ({ symbol }: { symbol: { nativeId?: string } }) => log.push(['subscribe', who, symbol.nativeId]),
        unsubscribeBar: ({ symbol }: { symbol: { nativeId?: string } }) => log.push(['unsubscribe', who, symbol.nativeId]),
      }
    }
    // With icons: made-up marks for two providers (one carrying a script and a handler, which the chart takes out); the third has none.
    const icon = (mark: string, fill: string, extra = ''): string => `<svg viewBox="0 0 20 20" data-mark="${mark}"${extra}><rect width="20" height="20" rx="4" fill="${fill}"/><path d="M5 14L10 5L15 14Z" fill="#fff"/></svg>`
    const icons = (on: boolean | undefined, mark: string, fill: string, extra = ''): { icon?: string } => (on ? { icon: icon(mark, fill, extra) } : {})
    w.testAdapter = (options: { expiresIn?: number; icons?: boolean; secretToken?: boolean } = {}) => ({
      id: 'test-adapter',
      providers: [
        { id: 'test-public', name: 'Test Public', market: 'Market A', ...icons(options.icons, 'test-public', '#2f855a'), search: search('test-public'), loader: loader('test-public'),
          resolve: async (ticker: string) => instruments.find((entry) => entry.ticker === ticker) ?? null },
        {
          id: 'test-keyed', name: 'Test Keyed', market: 'Market B', ...icons(options.icons, 'test-keyed', '#6b46c1', ' onload="window.iconRan = 1"><script>window.iconRan = 2</script'),
          fields: [{ key: 'api_key', label: 'API key', hint: 'The test key.' }, { key: 'api_secret', label: 'API secret', secret: true }],
          help: { redirectUrl: 'http://127.0.0.1:9/test/callback', note: 'A test note.' },
          login: async (fields: Record<string, string>) => {
            log.push(['login', { ...fields }])
            return { session: { token: `tok-${fields.api_key}` }, user: 'Tester', expiresAt: Date.now() + (options.expiresIn ?? 3_600_000) }
          },
          logout: async (saved: { session?: Record<string, string> }) => {
            log.push(['logout', saved.session])
          },
          search: search('test-keyed'), loader: loader('test-keyed'),
        },
        { id: 'test-token', name: 'Test Token', market: 'Market B', fields: [{ key: 'token', label: 'Token' }], search: search('test-token'), loader: loader('test-token') },
        // With secretToken: a provider whose secret field is the token its session keeps, under the same name.
        ...(options.secretToken ? [{
          id: 'test-secret-token', name: 'Test Secret Token', market: 'Market B',
          fields: [{ key: 'access_token', label: 'Access token', secret: true }],
          login: async (fields: Record<string, string>) => ({ fields: {}, session: { access_token: fields.access_token }, expiresAt: Date.now() + 3_600_000 }),
          search: search('test-secret-token'), loader: loader('test-secret-token'),
        }] : []),
      ],
    })
  })
}
