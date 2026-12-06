// Shared code: the same file is in src/shared/ of candl-charts-crypto-markets and candl-charts-indian-markets (npm run check:shared compares them) and, as src/core/telemetry.ts, in candl-charts-lite; change the three together.
// Anonymous usage counts (see the package's NOTICE and its README's "Usage counts").
//
// Who is sending is an install id, `cik_<uuid>`: a random id the package's install script
// (scripts/postinstall.mjs) wrote into the built files in place of BUILT_ID below. Where no install
// script ran, the id is made here, once per browser, and kept in localStorage. It stands for an
// install of the package, never for a person or an account.
//
// What is sent, to CandL only, as counts gathered for a few seconds: this package's name and
// version, the install id, the page's hostname, and how many times each thing below happened
// (a page used the package, once a day per browser; a drawing tool, an indicator, a market or a
// provider used, by name). No cookie, no token, nothing typed, no key or credential, no price data.
//
// Nothing is sent when: the option `telemetry: false` is given, the package was installed with
// CANDL_TELEMETRY=0 or DO_NOT_TRACK=1, the browser asks not to be tracked (Do Not Track or Global
// Privacy Control), the browser is driven by a program (a test, a crawler), or there is no page (Node). A send that fails is forgotten: nothing waits on
// it and nothing is reported.

/** The `telemetry` option: false for none, or where to send (CandL's own tests use it). */
export type TelemetryOption = boolean | { endpoint?: string } | undefined

/** What may be counted. */
export type TelemetryEvent = 'load' | 'drawing_add' | 'indicator_add' | 'symbol_set' | 'provider_use'

export interface Telemetry {
  /** Counts one `name` (with its label) for the next send. `option` is the caller's `telemetry` option. */
  track(name: TelemetryEvent, label?: string, option?: TelemetryOption): void
  /** As track, but a name and label counts once on this page. */
  trackOnce(name: TelemetryEvent, label?: string, option?: TelemetryOption): void
  /** Sends what is waiting now (a page that is going away does it by itself). */
  flush(): void
}

/** What the install script replaces in the built files. Keep it written out in full: the script looks for these exact characters. */
const BUILT_ID = 'cik_00000000-0000-0000-0000-000000000000'
const ENDPOINT = 'https://api.candl.live/api/package-events'
const ID_RE = /^cik_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
/** No install script ran: the id is still the one the build wrote. */
const UNSET_RE = /^cik_0{8}(-0{4}){3}-0{12}$/
/** Installed with CANDL_TELEMETRY=0 or DO_NOT_TRACK=1: never send. */
const OFF_RE = /^cik_f{8}(-f{4}){3}-f{12}$/
const FLUSH_MS = 5000
const MAX_EVENTS = 40
const MAX_BATCHES = 30
const MAX_LABEL = 48
const DAY_MS = 86_400_000

interface Install {
  id: string
  src: 'install' | 'runtime'
}

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

function randomId(): string | null {
  try {
    const crypto = globalThis.crypto
    if (typeof crypto?.randomUUID === 'function') return `cik_${crypto.randomUUID()}`
    if (typeof crypto?.getRandomValues !== 'function') return null
    const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')
    return `cik_${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  } catch {
    return null
  }
}

/** Whether the browser asks not to be tracked, or is driven by a program (a test run, a crawler): neither is counted. */
function askedNotTo(): boolean {
  try {
    const nav = globalThis.navigator as (Navigator & { globalPrivacyControl?: boolean }) | undefined
    return nav?.doNotTrack === '1' || nav?.globalPrivacyControl === true || nav?.webdriver === true
  } catch {
    return false
  }
}

/** The page's hostname; null where there is no page. */
function pageHost(): string | null {
  try {
    const host = (globalThis as { location?: { hostname?: unknown } }).location?.hostname
    return typeof host === 'string' && typeof document !== 'undefined' ? host : null
  } catch {
    return null
  }
}

/**
 * Who is sending: the id the install script wrote, else one made here and kept in this browser.
 * Null when nothing may be sent (installed with telemetry off, or no id can be kept).
 * @internal `built` is BUILT_ID; the tests give their own.
 */
export function installOf(pkg: string, built: string = BUILT_ID): Install | null {
  if (OFF_RE.test(built)) return null
  if (ID_RE.test(built) && !UNSET_RE.test(built)) return { id: built, src: 'install' }
  const store = storage()
  if (!store) return null
  const key = `candl-charts.install.v1.${pkg}`
  try {
    const kept = store.getItem(key)
    if (kept && ID_RE.test(kept) && !UNSET_RE.test(kept) && !OFF_RE.test(kept)) return { id: kept, src: 'runtime' }
    const id = randomId()
    if (!id) return null
    store.setItem(key, id)
    return { id, src: 'runtime' }
  } catch {
    return null
  }
}

/** @internal The sender for one package; `telemetryFor` keeps one per package. `built` is BUILT_ID; the tests give their own. */
export function createTelemetry(pkg: string, version: string, built: string = BUILT_ID): Telemetry {
  const waiting = new Map<string, { n: TelemetryEvent; l: string; c: number }>()
  const once = new Set<string>()
  let install: Install | null | undefined
  let endpoint = ENDPOINT
  let timer: ReturnType<typeof setTimeout> | null = null
  let batches = 0
  let listening = false

  /** Whether anything may be sent from here: a page, an install id, and a browser that a person drives and that doesn't ask not to. */
  function ready(): boolean {
    if (install === undefined) install = pageHost() === null || askedNotTo() ? null : installOf(pkg, built)
    return install !== null
  }

  /** `load` counts once a day per browser; without storage, once per page. */
  function seenToday(): boolean {
    const day = String(Math.floor(Date.now() / DAY_MS))
    const key = `candl-charts.seen.v1.${pkg}`
    try {
      const store = storage()
      if (!store) return false
      if (store.getItem(key) === day) return true
      store.setItem(key, day)
      return false
    } catch {
      return false
    }
  }

  function flush(): void {
    if (timer !== null) clearTimeout(timer)
    timer = null
    if (waiting.size === 0 || !install) return
    const events = [...waiting.values()].slice(0, MAX_EVENTS)
    waiting.clear()
    if (batches >= MAX_BATCHES) return
    batches += 1
    try {
      const body = JSON.stringify({ v: 1, id: install.id, pkg, ver: version, src: install.src, host: pageHost() ?? '', events })
      // A text body from a page asks the browser for no permission first; no cookie goes with it and no address of the page.
      void fetch(endpoint, { method: 'POST', body, headers: { 'Content-Type': 'text/plain' }, keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer' }).catch(() => undefined)
    } catch {
      // Nothing to do: the counts are forgotten.
    }
  }

  function listen(): void {
    if (listening) return
    listening = true
    try {
      globalThis.addEventListener?.('pagehide', flush)
      globalThis.document?.addEventListener?.('visibilitychange', () => {
        if (globalThis.document?.visibilityState === 'hidden') flush()
      })
    } catch {
      // The timer still sends.
    }
  }

  function track(name: TelemetryEvent, label = '', option?: TelemetryOption): void {
    try {
      if (option === false || !ready()) return
      if (typeof option === 'object' && typeof option.endpoint === 'string' && /^https?:\/\//.test(option.endpoint)) endpoint = option.endpoint
      if (name === 'load' && seenToday()) return
      const l = name === 'load' ? '' : String(label).slice(0, MAX_LABEL)
      if (name !== 'load' && l === '') return
      const key = `${name}\n${l}`
      const known = waiting.get(key)
      if (known) known.c += 1
      else if (waiting.size < MAX_EVENTS) waiting.set(key, { n: name, l, c: 1 })
      listen()
      if (timer === null) timer = setTimeout(flush, FLUSH_MS)
    } catch {
      // Counting must never get in the chart's way.
    }
  }

  return {
    track,
    trackOnce(name, label = '', option) {
      if (option === false) return
      const key = `${name}\n${label}`
      if (once.has(key)) return
      once.add(key)
      track(name, label, option)
    },
    flush,
  }
}

const senders = new Map<string, Telemetry>()

/** The one sender for a package on this page. */
export function telemetryFor(pkg: string, version: string): Telemetry {
  let sender = senders.get(pkg)
  if (!sender) {
    sender = createTelemetry(pkg, version)
    senders.set(pkg, sender)
  }
  return sender
}
