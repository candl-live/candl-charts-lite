// The watch on the providers' sessions, for one chart: at a session's expiresAt, or when an adapter
// says its provider refused it (ctx.sessionEnded), the session is cleared, the chart sends
// apiProviderKeyExpired (and apiProviderKeyChange), and the top bar asks for a new login. It looks
// when the chart opens, at the next expiry (a timer), when the tab is shown again (timers stall
// while a laptop sleeps), after every change to a key, and when another tab changes one.
import { API_PROVIDER_KEY_STORAGE, readApiProviderKey } from '../api-provider-key'
import type { ChartChrome } from '../chrome'
import { endSession, KEY_EVENT, loginState, providersOf, SESSION_EVENT } from './registry'

/** How long to wait before looking again: up to the expiry, but no longer than setTimeout can count (about 24 days). */
export const nextCheck = (expiresAt: number, now: number): number => Math.min(Math.max(0, expiresAt - now), 2 ** 31 - 1)

export class ProviderExpiry {
  private timer: ReturnType<typeof setTimeout> | null = null
  private readonly cleanups: Array<() => void> = []
  private readonly listeners = new Set<() => void>()
  private endedNow = new Set<string>()

  constructor(chrome: ChartChrome) {
    const ids = (): string[] => providersOf(chrome.options).filter((entry) => typeof entry.login === 'function').map((entry) => entry.id)
    const all = (): string[] => providersOf(chrome.options).map((entry) => entry.id)
    const said = (event: Event): void => {
      const detail = (event as CustomEvent<{ provider?: unknown; reason?: unknown }>).detail
      if (!detail || typeof detail.provider !== 'string' || !all().includes(detail.provider) || chrome.host.disposed()) return
      chrome.host.events.emit('apiProviderKeyExpired', { provider: detail.provider, reason: detail.reason === 'time' ? 'time' : 'refused' })
      chrome.host.events.emit('apiProviderKeyChange', readApiProviderKey(detail.provider))
      this.check()
    }
    const look = (): void => this.check()
    const shown = (): void => {
      if (document.visibilityState === 'visible') this.check()
    }
    const stored = (event: StorageEvent): void => {
      if (event.key === API_PROVIDER_KEY_STORAGE || event.key === null) this.check()
    }
    // A key saved, logged in or out on another chart of this page: this chart hears it too.
    const changed = (event: Event): void => {
      const detail = (event as CustomEvent<{ provider?: unknown; source?: unknown }>).detail
      if (!detail || detail.source === chrome || typeof detail.provider !== 'string' || !all().includes(detail.provider) || chrome.host.disposed()) return
      chrome.host.events.emit('apiProviderKeyChange', readApiProviderKey(detail.provider))
    }
    window.addEventListener(KEY_EVENT, changed)
    window.addEventListener(SESSION_EVENT, said)
    window.addEventListener('storage', stored)
    document.addEventListener('visibilitychange', shown)
    this.cleanups.push(
      () => window.removeEventListener(SESSION_EVENT, said),
      () => window.removeEventListener(KEY_EVENT, changed),
      () => window.removeEventListener('storage', stored),
      () => document.removeEventListener('visibilitychange', shown),
      chrome.host.events.on('apiProviderKeyChange', look),
    )
    this.ids = ids
    this.check()
  }

  private readonly ids: () => string[]

  /** The providers whose session ended and haven't logged in again. */
  ended(): ReadonlySet<string> {
    return this.endedNow
  }

  /** Called when the ended set changes; returns a function that stops it. */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Look at the saved sessions now: end those past their time, and wait for the next. */
  check(): void {
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
    const now = Date.now()
    const ended = new Set<string>()
    let next: number | null = null
    for (const id of this.ids()) {
      const saved = readApiProviderKey(id)
      const state = loginState(saved, now)
      if (state.state === 'in' && state.expiresAt !== null) next = Math.min(next ?? Infinity, state.expiresAt)
      else if (state.state === 'ended') {
        ended.add(id)
        // Past its time with the session still saved: it goes now (the event comes back here).
        if (saved?.session) endSession(id, 'time')
      }
    }
    if (next !== null) this.timer = setTimeout(() => this.check(), nextCheck(next, now) + 50)
    if ([...ended].join() !== [...this.endedNow].join()) {
      this.endedNow = ended
      for (const listener of this.listeners) listener()
    }
  }

  destroy(): void {
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
    this.listeners.clear()
    for (const cleanup of this.cleanups.splice(0)) cleanup()
  }
}
