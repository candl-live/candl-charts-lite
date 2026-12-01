// The adapters' providers as the chart uses them: checked once, and the context each call gets
// (the provider's saved key, and how to say its session ended). Shared by the adapters' chunk, the
// key picker, the session watch and the symbol search; nothing here knows any provider.
import { readApiProviderKey } from '../api-provider-key'
import type { ChartChrome } from '../chrome'
import { ensureStyleElement, escapeHtml, iconMarkup, isIcon } from '../html'
import type { ApiProviderKey } from '../ui-options'
import type { ChartOptions } from '../types'
import type { ChartAdapter, ProviderAdapter, ProviderContext, ProviderKey } from './types'
import { saveApiProviderKey, whereApiProviderKey } from '../ui/provider-store'

/** The same-page event that a provider's session ended: every chart on the page hears it (`detail: { provider, reason }`). */
export const SESSION_EVENT = 'candl-charts.provider-session'
/** The same-page event that a chart's picker changed a provider's key (`detail: { provider, source }`, source the chart's chrome). */
export const KEY_EVENT = 'candl-charts.provider-key'

const ID = /^[a-z][a-z0-9_-]{0,39}$/
const FIELD_KEY = /^[a-z][a-z0-9_]{0,39}$/
const checkedLists = new WeakMap<readonly ChartAdapter[], ProviderAdapter[]>()

/** A provider the chart can use, or why not. */
function problem(provider: ProviderAdapter): string | null {
  if (!provider || typeof provider !== 'object') return 'a provider must be an object'
  if (typeof provider.id !== 'string' || !ID.test(provider.id)) return `bad provider id ${JSON.stringify(provider.id)}`
  if (typeof provider.name !== 'string' || provider.name.trim() === '') return `provider ${provider.id} needs a name`
  if (typeof provider.search !== 'function' || typeof provider.loader !== 'function') return `provider ${provider.id} needs search and loader`
  const keys = new Set<string>()
  for (const field of provider.fields ?? []) {
    if (!field || typeof field.key !== 'string' || !FIELD_KEY.test(field.key) || keys.has(field.key)) return `provider ${provider.id} has a bad or repeated field key`
    if (field.secret && typeof provider.login !== 'function') return `provider ${provider.id} has a secret field but no login`
    keys.add(field.key)
  }
  return null
}

/** The adapters' providers, in order: a bad one, or a second with the same id, is left out with a warning. */
export function providersOf(options: ChartOptions): ProviderAdapter[] {
  const adapters = options.adapters
  if (!Array.isArray(adapters) || adapters.length === 0) return []
  let list = checkedLists.get(adapters)
  if (list) return list
  list = []
  for (const adapter of adapters as readonly ChartAdapter[]) {
    for (const provider of Array.isArray(adapter?.providers) ? adapter.providers : []) {
      const wrong = problem(provider)
      if (wrong) console.warn(`[candl-charts] adapters: ${wrong}; it is left out`)
      else if (list.some((seen) => seen.id === provider.id)) console.warn(`[candl-charts] adapters: provider ${provider.id} is given twice; the first is kept`)
      else list.push(provider)
    }
  }
  checkedLists.set(adapters, list)
  return list
}

export const providerOf = (options: ChartOptions, id: unknown): ProviderAdapter | undefined => providersOf(options).find((entry) => entry.id === id)

/** Whether a provider has a key to enter: fields, or a login. */
export const takesKey = (provider: ProviderAdapter): boolean => (provider.fields?.length ?? 0) > 0 || typeof provider.login === 'function'

/** The key button shows: as the apiProviderKey option says, else when a provider takes a key. */
export function keyOn(options: ChartOptions): boolean {
  const given = options.apiProviderKey
  if (given === false || (typeof given === 'object' && given !== null && given.show === false)) return false
  return !!given || providersOf(options).some(takesKey)
}

/** The symbol search is on: with adapters, unless symbolSearch is false. */
export function searchOn(options: ChartOptions): boolean {
  const given = options.symbolSearch
  if (given === false || (typeof given === 'object' && given !== null && given.show === false)) return false
  return providersOf(options).length > 0
}

export type LoginState = { state: 'out' } | { state: 'in'; user: string; expiresAt: number | null } | { state: 'ended' }

/** A provider's session in its saved key at `now`: logged in, ended (expiresAt kept, session gone), or neither. */
export function loginState(saved: ApiProviderKey | null, now: number): LoginState {
  const ends = saved?.expiresAt ?? null
  if (saved?.session && Object.keys(saved.session).length > 0 && (ends === null || ends > now)) return { state: 'in', user: saved.user ?? '', expiresAt: ends }
  return saved && ends !== null ? { state: 'ended' } : { state: 'out' }
}

/** What the adapter sees of a saved key. */
const keyView = (saved: ApiProviderKey | null): ProviderKey | null => saved && {
  fields: { ...saved.fields },
  ...(saved.session ? { session: { ...saved.session } } : {}),
  ...(saved.user ? { user: saved.user } : {}),
  ...(saved.expiresAt ? { expiresAt: saved.expiresAt } : {}),
}

/**
 * `provider`'s session is over: it goes from the saved key (expiresAt stays, no later than now, so
 * the picker says it ended), and every chart on the page is told.
 */
export function endSession(provider: string, reason: 'time' | 'refused'): void {
  const saved = readApiProviderKey(provider)
  // Another chart on the page saw the same time pass first: said once.
  if (!saved?.session && reason === 'time') return
  if (saved?.session) {
    const { session: _gone, ...rest } = saved
    // A storage that refuses keeps it; the next look tries again.
    saveApiProviderKey({ ...rest, expiresAt: Math.min(saved.expiresAt ?? Date.now(), Date.now()) }, whereApiProviderKey() ?? 'local')
  }
  try {
    globalThis.dispatchEvent?.(new CustomEvent(SESSION_EVENT, { detail: { provider, reason } }))
  } catch {
    // No window.
  }
}

/** The context for a call to `provider`; `signal` for a search. */
export function contextFor(provider: string, signal?: AbortSignal): ProviderContext {
  return {
    provider,
    key: () => keyView(readApiProviderKey(provider)),
    sessionEnded: (reason) => endSession(provider, reason === 'time' ? 'time' : 'refused'),
    ...(signal ? { signal } : {}),
  }
}

/** A provider's name, or its id when no adapter lists it. */
export const nameOf = (chrome: ChartChrome, id: string): string => providerOf(chrome.options, id)?.name ?? id

/** An error that says the provider needs a login first. */
export const needsLogin = (error: unknown): boolean => typeof error === 'object' && error !== null && (error as { reason?: unknown }).reason === 'login'

/** What a provider's `icon` is: SVG markup, an image's address, or neither (the chart draws its first letter). */
export function iconKind(icon: unknown): 'svg' | 'url' | 'letter' {
  if (!isIcon(icon)) return 'letter'
  if (typeof icon !== 'string') return 'svg'
  const text = icon.trim()
  if (text.startsWith('<')) return 'svg'
  return /^(https?:\/\/|data:image\/[\w.+-]+[;,]|\.{0,2}\/)\S*$/i.test(text) ? 'url' : 'letter'
}

/** The letter on a provider's badge when it has no icon: the first letter or digit of its name. */
export const providerLetter = (name: string): string => (/[\p{L}\p{N}]/u.exec(name)?.[0] ?? '?').toUpperCase()

const ICON_STYLE = `
.candl-pi { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; overflow: hidden; border-radius: 4px; }
span.candl-pi > :is(svg, img) { display: block; width: 20px; height: 20px; object-fit: contain; }
.candl-pi.is-letter { border-radius: 50%; background: var(--cb-accent, #7c3aed); color: var(--cb-accent-fg, #fff); font-size: 11px; font-weight: 600; line-height: 1; }
.candl-pi.is-letter::before { content: attr(data-letter); }
`

/** A provider's icon, 20 px, as markup that is safe to insert: its SVG cleaned (as a top bar button's icon is), its image, or its first letter on a badge (drawn by
 *  CSS, so it isn't in the text of the button or tab it is on). */
export function providerIcon(provider: ProviderAdapter): string {
  ensureStyleElement('candl-charts-provider-icon', ICON_STYLE)
  const kind = iconKind(provider.icon)
  const inner = kind === 'svg' ? iconMarkup(provider.icon, provider) : kind === 'url' ? `<img src="${escapeHtml(String(provider.icon).trim())}" alt="">` : ''
  return inner ? `<span class="candl-pi" aria-hidden="true">${inner}</span>`
    : `<span class="candl-pi is-letter" data-letter="${escapeHtml(providerLetter(provider.name))}" aria-hidden="true"></span>`
}

/**
 * The chart's provider when it is in use: one that takes no key, one logged in, or one whose key
 * fields are saved; null otherwise (no provider, logged out, or its session ended).
 */
export function activeProvider(options: ChartOptions, id: unknown, now: number): { provider: ProviderAdapter; user: string } | null {
  const provider = providerOf(options, id)
  if (!provider) return null
  if (!takesKey(provider)) return { provider, user: '' }
  const saved = readApiProviderKey(provider.id)
  if (typeof provider.login === 'function') {
    const state = loginState(saved, now)
    return state.state === 'in' ? { provider, user: state.user } : null
  }
  return saved && Object.keys(saved.fields).length > 0 ? { provider, user: saved.user ?? '' } : null
}
