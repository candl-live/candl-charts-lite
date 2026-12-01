// The symbol search: a window over the chart with a search box, the adapters' providers as tabs,
// the kinds of market the answer has as chips, and the provider's markets (logo, ticker, name,
// type and where it trades). Each query goes to the selected provider (its adapter's `search`), a
// moment after the last key; a newer query aborts the one before. Nothing is kept: no lists, no
// cache. Up and Down move, Enter picks (the first row unless moved), Escape closes. A pick sets
// the chart's symbol with `provider` and `nativeId` on it and emits symbolChange. Its own chunk,
// fetched on the top bar's market's first press.
import { onLocaleChange } from '../../../core/locale'
import type { ChartChrome } from '../../chrome'
import { ensureStyleElement, escapeHtml } from '../../html'
import type { Period, SymbolInfo } from '../../types'
import { readApiProviderKey } from '../../api-provider-key'
import { contextFor, needsLogin, providerIcon, providersOf } from '../../adapters/registry'
import type { Instrument, ProviderAdapter, SymbolSearchOptions } from '../../adapters/types'
import { openDialog, type Dialog } from '../dialog'
import { fill, said } from './words'

/** Below this width (the chart's) the window is a sheet across the bottom. */
const SHEET_BELOW = 600
/** Most rows shown. */
export const SEARCH_LIMIT = 100

const CLOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><circle cx="12.5" cy="12.5" r="8"/><path d="M12.5 8V12.5L15.5 14.5"/></svg>'
const DEBOUNCE_MS = 250

const STYLE = `
.candl-modal.candl-ss-back { padding-top: min(72px, 8%); place-items: start center; }
.candl-ss { width: min(760px, 100%); max-height: min(680px, 100%); }
.candl-ss .candl-window-body { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 10px; }
.candl-ss-input { flex: none; width: 100%; height: 32px; margin: 0; padding: 0 12px; border: 1px solid var(--cb-border); border-radius: 4px; outline: 0; background: var(--cb-field); color: var(--cb-fg); font: inherit; font-size: 14px; }
.candl-ss-input:focus { border-color: var(--cb-ring); }
.candl-ss-tabs { flex: none; display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; padding-bottom: 2px; }
.candl-ss-tabs[hidden], .candl-ss-note[hidden] { display: none; }
.candl-ss-tabs button { flex: none; display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border: 0; border-radius: 4px; background: var(--cb-fill); color: var(--cb-muted); font-size: 13px; cursor: pointer; }
.candl-ss-tabs button:hover { background: color-mix(in srgb, var(--cb-fg) 14%, var(--cb-bg)); }
.candl-ss-tabs button[aria-selected="true"] { background: var(--cb-fill-strong); color: var(--cb-fg); font-weight: 500; }
.candl-ss-tabs .candl-pi, .candl-ss-tabs span.candl-pi > :is(svg, img) { width: 16px; height: 16px; }
.candl-ss-tabs .candl-pi.is-letter { font-size: 9px; }
.candl-ss-providers button[aria-selected="true"] { background: var(--cb-accent); color: var(--cb-accent-fg); }
.candl-ss-note { margin: 0; display: grid; justify-items: start; gap: 10px; color: var(--cb-muted); font-size: 13px; }
.candl-ss-list { flex: 1; min-height: 0; display: grid; align-content: start; overflow-x: hidden; overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--cb-border) transparent; }
.candl-ss-list > p { margin: 0 0 6px; color: var(--cb-muted); font-size: 13px; }
.candl-ss-row + .candl-ss-row { border-top: 1px solid color-mix(in srgb, var(--cb-border) 55%, transparent); }
.candl-ss-choice { --logo: 24px; width: 100%; min-width: 0; min-height: 40px; padding: 4px 8px; display: flex; align-items: center; gap: 8px; border: 0; border-radius: 4px; background: transparent; color: var(--cb-muted); font-size: 14px; text-align: left; cursor: pointer; }
.candl-ss-choice:hover, .candl-ss-choice.is-active { color: var(--cb-fg); background: var(--cb-hover); }
.candl-ss-logo { position: relative; width: var(--logo); height: var(--logo); flex: none; display: inline-grid; place-items: center; overflow: hidden; border-radius: 50%; line-height: 1; }
.candl-ss-logo > span { width: 100%; height: 100%; display: grid; place-items: center; border-radius: 50%; color: #fff; font-size: calc(var(--logo) * 0.48); font-weight: 600; }
.candl-ss-clock { color: var(--cb-muted); }
.candl-ss-clock svg { width: 22px; height: 22px; }
.candl-ss-logo > img { position: absolute; inset: 0; width: 100%; height: 100%; display: block; border-radius: inherit; object-fit: cover; }
.candl-ss-logo:has(> img) > span { visibility: hidden; }
.candl-ss-t0 { background: #5b5bd6; } .candl-ss-t1 { background: #0e7490; } .candl-ss-t2 { background: #047857; } .candl-ss-t3 { background: #b45309; }
.candl-ss-t4 { background: #be123c; } .candl-ss-t5 { background: #7e22ce; } .candl-ss-t6 { background: #1d4ed8; } .candl-ss-t7 { background: #4b5563; }
.candl-ss-text { flex: 1; min-width: 0; overflow: hidden; display: flex; align-items: baseline; gap: 12px; }
.candl-ss-text strong { flex: none; min-width: 84px; color: var(--cb-accent-text); font-weight: 600; }
.candl-ss-text small { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--cb-fg); font-size: 13px; }
.candl-ss-where { margin-left: auto; flex: none; display: flex; align-items: center; gap: 8px; }
.candl-ss-type { color: var(--cb-hint); font-size: 12px; white-space: nowrap; }
.candl-ss-tag { color: var(--cb-fg); font-size: 13px; }
.candl-ss-back.is-sheet { padding: 0; place-items: end stretch; }
.candl-ss-back.is-sheet .candl-ss { width: 100%; height: 85%; max-height: 85%; padding: 12px; border-radius: 10px 10px 0 0; }
.candl-ss-back.is-sheet .candl-ss-text { flex-direction: column; align-items: stretch; gap: 1px; }
.candl-ss-back.is-sheet .candl-ss-type { display: none; }
`

const optionsOf = (chrome: ChartChrome): Exclude<SymbolSearchOptions, undefined> => {
  const given = chrome.options.symbolSearch
  return typeof given === 'object' && given !== null ? given : {}
}

/** Price decimals for a tick size: 0.01 → 2, 0.25 → 2, 5 → 0. */
export function decimalsOf(tick: number | undefined): number | undefined {
  if (!(typeof tick === 'number' && tick > 0 && Number.isFinite(tick))) return undefined
  const text = tick.toFixed(12).replace(/0+$/, '')
  const dot = text.indexOf('.')
  return dot < 0 ? 0 : text.length - dot - 1
}

const isImage = (url: unknown): url is string => typeof url === 'string' && /^(https:|data:image\/)/.test(url)

/** What setSymbol is given for a pick: the market, its price decimals, and the provider's fields (provider, nativeId…). */
export function symbolOf(entry: Instrument, provider: string): SymbolInfo {
  const precision = Number.isInteger(entry.pricePrecision) ? entry.pricePrecision : decimalsOf(entry.tickSize)
  return {
    ticker: entry.ticker,
    ...(entry.name ? { name: entry.name } : {}),
    ...(entry.exchange ? { exchange: entry.exchange } : {}),
    ...(isImage(entry.logo) ? { logo: entry.logo } : {}),
    ...(precision === undefined ? {} : { pricePrecision: Math.min(precision, 12) }),
    provider,
    nativeId: String(entry.id),
    ...(entry.segment ? { segment: entry.segment } : {}),
    ...(entry.type ? { instrumentType: entry.type } : {}),
  }
}

/** The answer's rows the window can show (an id and a ticker, as text), with the provider filled in. */
export const usable = (given: unknown, provider: string): Instrument[] => (Array.isArray(given) ? given as Instrument[] : [])
  .filter((entry) => entry && typeof entry.ticker === 'string' && entry.ticker !== '' && (typeof entry.id === 'string' || typeof entry.id === 'number'))
  .slice(0, SEARCH_LIMIT)
  .map((entry) => ({ ...entry, id: String(entry.id), provider }))

/** A row's logo: the provider's image, when it gives one, over a letter badge in one of eight tints. */
function logoMarkup(entry: Instrument): string {
  const letter = (entry.base || entry.ticker).slice(0, 1).toUpperCase() || '•'
  const image = isImage(entry.logo) ? `<img src="${escapeHtml(entry.logo)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ''
  return `<span class="candl-ss-logo" aria-hidden="true"><span class="candl-ss-t${(letter.codePointAt(0) ?? 0) % 8}">${escapeHtml(letter)}</span>${image}</span>`
}

/** The provider the window starts on: the chart's, else the one whose key was saved last, else the first. */
function startOn(chrome: ChartChrome, providers: readonly ProviderAdapter[]): ProviderAdapter | undefined {
  const ids = [chrome.host.chart.getSymbol()?.provider, readApiProviderKey()?.provider]
  return providers.find((entry) => ids.includes(entry.id)) ?? providers[0]
}

/** What's typed as a time frame, '15', '15m', '4h', '1D', '2w', '1M' (M months, m or nothing minutes): the period, or null. */
export function typedPeriod(text: string): Period | null {
  const match = /^\s*(\d{1,3})\s*([mhdwMHDW]?)\s*$/.exec(text)
  const span = Number(match?.[1])
  if (!match || span < 1) return null
  const unit = match[2] === 'M' ? 'month' : ({ '': 'minute', m: 'minute', h: 'hour', d: 'day', w: 'week' } as const)[match[2]!.toLowerCase() as '' | 'm' | 'h' | 'd' | 'w']
  return { span, type: unit }
}

/** A period written short: 15m, 4H, 1D, 1W, 1M. */
const shortOf = (period: Period): string => `${period.span}${{ minute: 'm', hour: 'H', day: 'D', week: 'W', month: 'M' }[period.type as 'minute'] ?? ''}`

/** The window for this chart; `openPicker` opens the key picker (null when the top bar has none); `seed` is what was
 *  typed on the chart to open it, in the box at once. */
export function openSymbolSearch(chrome: ChartChrome, openPicker: (() => void) | null, seed = ''): Dialog {
  const w = said()
  const providers = providersOf(chrome.options)
  let provider = startOn(chrome, providers)
  const dialog = openDialog(chrome, { title: w.providerSearchTitle, className: 'candl-ss' })
  const { element, body, signal } = dialog
  const modal = element.parentElement!
  modal.classList.add('candl-ss-back')
  ensureStyleElement('candl-charts-symbol-search', STYLE)
  const id = element.getAttribute('aria-labelledby') ?? 'candl-ss'
  body.innerHTML = `<div class="candl-ss-tabs candl-ss-providers" role="tablist" hidden></div>`
    + `<input class="candl-ss-input" type="search" data-autofocus autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="${id}-list" aria-autocomplete="list">`
    + `<div class="candl-ss-tabs candl-ss-kinds" role="tablist" hidden></div><div class="candl-ss-note" role="status" hidden></div>`
    + `<div class="candl-ss-list" id="${id}-list" role="listbox"></div>`
  const input = body.querySelector<HTMLInputElement>('input')!
  const providerTabs = body.querySelector<HTMLElement>('.candl-ss-providers')!
  const kinds = body.querySelector<HTMLElement>('.candl-ss-kinds')!
  const note = body.querySelector<HTMLElement>('.candl-ss-note')!
  const listBox = body.querySelector<HTMLElement>('.candl-ss-list')!
  let list: Instrument[] = []
  let shown: Instrument[] = []
  let kind = ''
  let active = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let asking: AbortController | null = null
  let asked = 0
  const wait = Math.max(0, Number(optionsOf(chrome).debounce ?? DEBOUNCE_MS) || 0)

  const words = (): void => {
    const now = said()
    element.querySelector(`#${CSS.escape(id)}`)!.textContent = now.providerSearchTitle
    const name = { provider: provider?.name ?? '' }
    input.placeholder = fill(now.providerSearchPlaceholder, name)
    input.setAttribute('aria-label', fill(now.providerSearchLabel, name))
    providerTabs.setAttribute('aria-label', now.providerSearchProviders)
    kinds.setAttribute('aria-label', now.providerSearchKinds)
    listBox.setAttribute('aria-label', now.providerSearchMarkets)
  }
  const sheet = (): void => {
    modal.classList.toggle('is-sheet', chrome.host.container.getBoundingClientRect().width < SHEET_BELOW)
  }
  const say = (message: string, extra: '' | 'connect' | 'retry' = ''): void => {
    const now = said()
    note.hidden = false
    note.innerHTML = `<span>${escapeHtml(message)}</span>`
      + (extra === 'connect' && openPicker ? `<button type="button" class="candl-button is-primary" data-connect>${escapeHtml(now.providerSearchConnect)}</button>` : '')
      + (extra === 'retry' ? `<button type="button" class="candl-button" data-retry>${escapeHtml(now.providerSearchRetry)}</button>` : '')
    listBox.replaceChildren()
  }
  const rowsOf = (): HTMLElement[] => [...listBox.querySelectorAll<HTMLElement>('[role="option"]')]
  const highlight = (at: number): void => {
    const rows = rowsOf()
    active = Math.max(0, Math.min(rows.length - 1, at))
    rows.forEach((row, index) => {
      row.classList.toggle('is-active', index === active)
      row.setAttribute('aria-selected', String(index === active))
    })
    if (rows[active]) input.setAttribute('aria-activedescendant', rows[active].id)
    else input.removeAttribute('aria-activedescendant')
  }
  const render = (): void => {
    const now = said()
    const query = input.value.trim()
    shown = kind === '' ? list : list.filter((entry) => entry.type === kind)
    // A time frame typed ("15", "4h", "1D"): the first row switches the chart to it.
    const period = typedPeriod(query)
    const switchRow = period
      ? `<div class="candl-ss-row"><button type="button" class="candl-ss-choice" role="option" tabindex="-1" id="${id}-switch" data-switch="${period.span} ${period.type}" aria-selected="false">`
        + `<span class="candl-ss-logo candl-ss-clock">${CLOCK}</span><span class="candl-ss-text"><strong>${escapeHtml(fill(now.providerSearchSwitch, { period: shortOf(period) }))}</strong></span></button></div>`
      : ''
    listBox.innerHTML = switchRow + (shown.length === 0
      ? `<p>${escapeHtml(query ? fill(now.providerSearchNoMatch, { query }) : fill(now.providerSearchEmpty, { provider: provider?.name ?? '' }))}</p>`
      : shown.map((entry, index) => `<div class="candl-ss-row"><button type="button" class="candl-ss-choice" role="option" tabindex="-1" id="${id}-o${index}" data-at="${index}" aria-selected="false">`
        + `${logoMarkup(entry)}<span class="candl-ss-text"><strong>${escapeHtml(entry.ticker)}</strong><small>${escapeHtml(entry.name ?? '')}</small></span>`
        + `<span class="candl-ss-where">${entry.type ? `<small class="candl-ss-type">${escapeHtml(entry.type)}</small>` : ''}${entry.exchange ? `<span class="candl-ss-tag">${escapeHtml(entry.exchange)}</span>` : ''}</span></button></div>`).join(''))
    listBox.scrollTop = 0
    highlight(0)
  }
  const tabsFor = (box: HTMLElement, entries: Array<{ value: string; label: string; icon?: string }>, selected: string, attribute: string): void => {
    box.hidden = entries.length < 2
    box.innerHTML = entries.length < 2 ? '' : entries.map((entry) => `<button type="button" role="tab" tabindex="-1" aria-selected="${entry.value === selected}" ${attribute}="${escapeHtml(entry.value)}">${entry.icon ?? ''}${escapeHtml(entry.label)}</button>`).join('')
  }
  const show = (given: Instrument[]): void => {
    const filter = optionsOf(chrome).filter
    list = typeof filter === 'function' ? given.filter((entry) => {
      try {
        return filter(entry) !== false
      } catch (error) {
        console.warn('[candl-charts] symbolSearch.filter threw', error)
        return true
      }
    }) : given
    note.hidden = true
    note.replaceChildren()
    const types = [...new Set(list.map((entry) => entry.type).filter((type): type is string => !!type))]
    if (!types.includes(kind)) kind = ''
    tabsFor(kinds, ['', ...types].map((type) => ({ value: type, label: type === '' ? said().providerSearchAll : type.length <= 3 ? type.toUpperCase() : type[0]!.toUpperCase() + type.slice(1) })), kind, 'data-kind')
    if (types.length < 2) kinds.hidden = true
    render()
  }
  /** Ask the provider now; an older answer that comes later is dropped. */
  const search = (): void => {
    clearTimeout(timer)
    timer = undefined
    asking?.abort()
    if (!provider) {
      say(said().providerSearchNone)
      return
    }
    const target = provider
    const query = input.value.trim()
    const turn = ++asked
    asking = new AbortController()
    const { signal: stop } = asking
    if (list.length === 0) say(fill(said().providerSearchLoading, { provider: target.name }))
    let pending: Promise<readonly Instrument[]>
    try {
      pending = Promise.resolve(target.search(query, contextFor(target.id, stop)))
    } catch (error) {
      pending = Promise.reject(error)
    }
    pending.then((answer) => {
      if (turn !== asked || signal.aborted) return
      show(usable(answer, target.id))
    }, (error: unknown) => {
      if (turn !== asked || signal.aborted || stop.aborted) return
      list = []
      if (needsLogin(error)) say(fill(said().providerSearchLogin, { provider: target.name }), 'connect')
      else {
        console.warn(`[candl-charts] ${target.id} search failed`, error)
        say(fill(said().providerSearchFailed, { provider: target.name }), 'retry')
      }
    })
  }
  const later = (): void => {
    clearTimeout(timer)
    timer = setTimeout(search, wait)
  }
  /** The row at `at` of the list as shown: the time frame typed, or a market. */
  const choose = (row: HTMLElement | undefined): void => {
    const period = row?.dataset.switch?.split(' ')
    if (period) {
      dialog.close()
      if (!chrome.host.disposed()) chrome.host.chart.setPeriod({ span: Number(period[0]), type: period[1] as Period['type'] })
    } else if (row?.dataset.at !== undefined) pick(Number(row.dataset.at))
  }
  const pick = (at: number): void => {
    const entry = shown[at]
    if (!entry || !provider || chrome.host.disposed()) return
    let symbol = symbolOf(entry, provider.id)
    const onSelect = optionsOf(chrome).onSelect
    if (typeof onSelect === 'function') {
      try {
        const answer = onSelect({ ...entry }, { ...symbol })
        if (answer === false) {
          dialog.close()
          return
        }
        if (answer && typeof answer === 'object' && typeof answer.ticker === 'string') symbol = answer
      } catch (error) {
        console.warn('[candl-charts] symbolSearch.onSelect threw', error)
      }
    }
    dialog.close()
    chrome.host.chart.setSymbol(symbol)
    chrome.host.events.emit('symbolChange', { symbol: { ...symbol }, instrument: { ...entry } })
  }

  input.addEventListener('input', later, { signal })
  input.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      highlight(active + (event.key === 'ArrowDown' ? 1 : -1))
      rowsOf()[active]?.scrollIntoView({ block: 'nearest' })
    } else if (event.key === 'Enter') {
      event.preventDefault()
      // Typed and not yet asked: ask now, then pick.
      if (timer !== undefined) search()
      else choose(rowsOf()[active])
    }
  }, { signal })
  body.addEventListener('click', (event) => {
    const target = event.target as Element
    const row = target.closest<HTMLElement>('[data-at], [data-switch]')
    const tab = target.closest<HTMLElement>('[data-kind]')
    const source = target.closest<HTMLElement>('[data-provider]')
    if (row) choose(row)
    else if (source && source.dataset.provider !== provider?.id) {
      provider = providers.find((entry) => entry.id === source.dataset.provider) ?? provider
      list = []
      kind = ''
      providerTabs.querySelectorAll('[data-provider]').forEach((button) => button.setAttribute('aria-selected', String((button as HTMLElement).dataset.provider === provider?.id)))
      words()
      search()
      input.focus()
    } else if (tab && tab.dataset.kind !== kind) {
      kind = tab.dataset.kind ?? ''
      kinds.querySelectorAll('[data-kind]').forEach((button) => button.setAttribute('aria-selected', String((button as HTMLElement).dataset.kind === kind)))
      render()
      input.focus()
    } else if (target.closest('[data-connect]')) {
      dialog.close()
      openPicker?.()
    } else if (target.closest('[data-retry]')) search()
  }, { signal })
  // A logo that can't load: its letter shows.
  listBox.addEventListener('error', (event) => {
    if ((event.target as Element).tagName === 'IMG') (event.target as Element).remove()
  }, { signal, capture: true })
  const resize = new ResizeObserver(sheet)
  resize.observe(chrome.host.container)
  const offLocale = onLocaleChange(() => {
    words()
    if (list.length > 0) render()
  })
  signal.addEventListener('abort', () => {
    clearTimeout(timer)
    asking?.abort()
    resize.disconnect()
    offLocale()
  })
  tabsFor(providerTabs, providers.map((entry) => ({ value: entry.id, label: entry.name, icon: providerIcon(entry) })), provider?.id ?? '', 'data-provider')
  words()
  sheet()
  input.value = seed
  search()
  // Typing goes in at once (the window's own focus waits a frame), after what was typed to open it.
  input.focus({ preventScroll: true })
  input.setSelectionRange(seed.length, seed.length)
  return dialog
}
