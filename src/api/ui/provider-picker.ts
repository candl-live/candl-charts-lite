// The API_PROVIDER_KEY picker: a panel under the top bar's key button with a drop-down of the
// adapters' providers (grouped by market), that provider's fields (hidden, with show and hide),
// where to keep the key, Save and Remove. A provider with a login has "Log in with …" instead of
// Save: the adapter does the login, and only what it returns is saved; a `secret` field is handed
// to it and never saved. It saves in this browser only (provider-store.ts) and does no other I/O
// itself: the values are never logged. Its own chunk, fetched on the button's first press.
import { onLocaleChange, words } from '../../core/locale'
import type { ChartChrome } from '../chrome'
import { ensureStyleElement, escapeHtml } from '../html'
import { paint } from '../ui-tokens'
import type { ApiProviderKey, ApiProviderKeyOptions } from '../ui-options'
import { API_PROVIDER_KEY_STORAGE } from '../api-provider-key'
import { contextFor, KEY_EVENT, loginState, providerIcon, providersOf } from '../adapters/registry'
import type { ProviderAdapter, ProviderLoginResult } from '../adapters/types'
import { clearApiProviderKey, getApiProviderKey, saveApiProviderKey, whereApiProviderKey, type ApiProviderKeyStorage } from './provider-store'
import { ENGLISH } from './words-provider'

/** Below this width (the chart's) the panel is a sheet across the bottom, as the top bar's menus are. */
const SHEET_BELOW = 600

// The top bar's look (candl.live's): 14 px text, 32 px fields and buttons, the accent for Save.
const STYLE = `
.candl-apikey-panel { position: absolute; z-index: 21; width: 320px; max-width: calc(100% - 16px); padding: 12px; display: grid; gap: 10px; overflow-y: auto; background: var(--cb-bg); color: var(--cb-fg); border-radius: 4px; box-shadow: var(--cb-shadow); font-size: 14px; line-height: normal; }
.candl-apikey-panel[hidden] { display: none; }
.candl-apikey-panel h2 { margin: 0; font-size: 14px; font-weight: 500; }
.candl-apikey-row { display: grid; gap: 4px; }
.candl-apikey-pick { display: flex; align-items: center; gap: 8px; }
.candl-apikey-panel label, .candl-apikey-panel legend { color: var(--cb-muted); font-size: 13px; }
.candl-apikey-panel :is(select, input[type="text"], input[type="password"]) { width: 100%; min-width: 0; height: 32px; padding: 0 8px; border: 1px solid var(--cb-border); outline: 0; border-radius: 4px; background: var(--cb-field); color: var(--cb-fg); font: inherit; font-size: 14px; }
.candl-apikey-panel select { appearance: none; -webkit-appearance: none; padding-right: 30px; background: var(--cb-field) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23a3a3a3' stroke-width='1.25' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M7 10l5 5 5-5'/%3E%3C/svg%3E") no-repeat right 6px center / 20px 20px; }
.candl-apikey-panel select option { background: var(--cb-bg); color: var(--cb-fg); }
.candl-apikey-panel :is(select, input):focus-visible { border-color: var(--cb-ring); }
.candl-apikey-secret { display: flex; gap: 6px; }
.candl-apikey-panel button { height: 32px; padding: 0 12px; display: inline-flex; align-items: center; justify-content: center; border: 0; border-radius: 4px; background: var(--cb-active); color: var(--cb-fg); font: inherit; font-size: 14px; cursor: pointer; white-space: nowrap; }
.candl-apikey-panel button:hover { background: var(--cb-hover); }
.candl-apikey-panel button.is-primary { background: var(--cb-accent); color: var(--cb-accent-fg); font-weight: 500; }
.candl-apikey-panel button.is-primary:hover { background: color-mix(in srgb, var(--cb-accent) 86%, #000); }
.candl-apikey-panel fieldset { margin: 0; padding: 0; border: 0; display: grid; gap: 4px; }
.candl-apikey-choice { display: flex; align-items: center; gap: 8px; color: var(--cb-fg) !important; font-size: 14px !important; cursor: pointer; }
.candl-apikey-choice input { margin: 0; accent-color: var(--cb-accent); }
.candl-apikey-hint, .candl-apikey-note, .candl-apikey-private { margin: 0; color: var(--cb-hint); font-size: 12px; }
.candl-apikey-actions { display: flex; gap: 6px; justify-content: flex-end; }
.candl-apikey-status { margin: 0; min-height: 1.2em; font-size: 13px; color: var(--cb-muted); }
.candl-apikey-status[data-tone="error"] { color: #ff4d5e; }
.candl-apikey-who { margin: 0; font-size: 14px; }
.candl-apikey-panel button:disabled { opacity: .6; cursor: default; }
.candl-apikey-panel.is-sheet { left: 0 !important; right: 0; bottom: 0; top: auto !important; width: auto; max-width: none; max-height: 85% !important; padding: 12px 12px 16px; border-radius: 10px 10px 0 0; }
`

type Options = Exclude<ApiProviderKeyOptions, undefined>

let made = 0

/** The words, the page's over English. */
const said = (): typeof ENGLISH => ({ ...ENGLISH, ...(words() as Partial<typeof ENGLISH>) })
const fill = (text: string, values: Record<string, string>): string => text.replace(/\{(\w+)\}/g, (whole, key: string) => values[key] ?? whole)
/** An expiry as the page's language writes a day and time: 'Tue 06:00'. */
const when = (ms: number): string => new Date(ms).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })

/**
 * The picker panel for one chart. A dialog (not modal) under its button: focus goes to the
 * provider drop-down when it opens; Escape, a press outside or Tab out of it close it, and Escape
 * gives focus back to the button. Every save or removal, here or in another tab, is the chart's
 * apiProviderKeyChange event.
 */
export class ProviderPicker {
  readonly element: HTMLFormElement
  private readonly providers: ProviderAdapter[]
  private readonly options: Options
  /** A login is under way: its button waits. */
  private busy = false
  private readonly id = `candl-apikey-${++made}`
  private readonly cleanups: Array<() => void> = []
  private provider = ''
  private storage: ApiProviderKeyStorage = 'local'
  private status: { text: string; tone: 'info' | 'error' } = { text: '', tone: 'info' }

  constructor(private readonly chrome: ChartChrome, private readonly anchor: () => HTMLElement | null, private readonly openChange: (open: boolean) => void) {
    ensureStyleElement('candl-charts-api-provider-key', STYLE)
    const given = chrome.options.apiProviderKey
    this.options = typeof given === 'object' && given !== null ? given : {}
    this.providers = providersOf(chrome.options)
    const { host } = chrome
    this.element = document.createElement('form')
    this.element.className = 'candl-apikey-panel'
    this.element.noValidate = true
    this.element.hidden = true
    this.element.setAttribute('role', 'dialog')
    host.container.appendChild(this.element)
    this.setTheme()
    const listen = <K extends keyof HTMLElementEventMap>(target: HTMLElement | Document, type: K, handler: (event: HTMLElementEventMap[K]) => void): void => {
      target.addEventListener(type, handler as EventListener)
      this.cleanups.push(() => target.removeEventListener(type, handler as EventListener))
    }
    // Its presses, wheel and keys are its own, not the chart's.
    listen(this.element, 'pointerdown', (event) => event.stopPropagation())
    listen(this.element, 'wheel', (event) => event.stopPropagation())
    listen(this.element, 'keydown', (event) => {
      event.stopPropagation()
      if (event.key === 'Escape') {
        event.preventDefault()
        this.close(true)
      }
    })
    listen(this.element, 'submit', (event) => {
      event.preventDefault()
      // A login is called here, in the press, so the window it opens isn't blocked.
      if (typeof this.info()?.login === 'function') this.login()
      else this.save()
    })
    listen(this.element, 'change', (event) => {
      const target = event.target as HTMLInputElement
      if (target.name === 'provider') {
        this.provider = target.value
        this.status = { text: '', tone: 'info' }
        this.render()
        this.element.querySelector<HTMLElement>('select')?.focus({ preventScroll: true })
      } else if (target.name === 'storage') this.storage = target.value === 'session' ? 'session' : 'local'
    })
    listen(this.element, 'click', (event) => {
      const button = (event.target as Element).closest<HTMLButtonElement>('button[data-action]')
      if (button?.dataset.action === 'remove') this.remove()
      else if (button?.dataset.action === 'logout') void this.logout()
      else if (button?.dataset.action === 'copy') this.copy()
      else if (button?.dataset.action === 'reveal') this.reveal(button)
    })
    listen(document, 'pointerdown', (event) => {
      const target = event.target as Node
      if (this.isOpen() && !this.element.contains(target) && !this.anchor()?.contains(target)) this.close(false)
    })
    listen(this.element, 'focusout', (event) => {
      const next = event.relatedTarget as Node | null
      if (next && this.isOpen() && !this.element.contains(next) && !this.anchor()?.contains(next)) this.close(false)
    })
    // Another tab saved or removed the key: the chart says so, and the panel shows it.
    const other = (event: StorageEvent): void => {
      if (event.key !== API_PROVIDER_KEY_STORAGE && event.key !== null) return
      if (!chrome.host.disposed()) chrome.host.events.emit('apiProviderKeyChange', getApiProviderKey())
      if (this.isOpen()) this.load()
    }
    window.addEventListener('storage', other)
    this.cleanups.push(() => window.removeEventListener('storage', other), onLocaleChange(() => {
      if (this.isOpen()) this.render()
    }), chrome.host.events.on('apiProviderKeyExpired', () => {
      // A session ended while the panel is open: it says so.
      if (!this.isOpen()) return
      this.status = { text: '', tone: 'info' }
      this.load()
    }))
  }

  isOpen(): boolean {
    return !this.element.hidden
  }

  toggle(): void {
    if (this.isOpen()) this.close(true)
    else this.open()
  }

  /** Open under its button, as the key is saved now; focus on the provider drop-down. */
  open(): void {
    this.status = { text: '', tone: 'info' }
    this.load()
    this.element.hidden = false
    this.openChange(true)
    this.place()
    ;(this.element.querySelector<HTMLElement>('select') ?? this.element.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true })
  }

  /** Close; with `restore`, focus goes back to the button. The fields' values go with the panel's contents. */
  close(restore: boolean): void {
    if (!this.isOpen()) return
    const hadFocus = this.element.contains(document.activeElement)
    this.element.hidden = true
    this.element.replaceChildren()
    this.openChange(false)
    if (restore && hadFocus) this.anchor()?.focus({ preventScroll: true })
  }

  setTheme(): void {
    paint(this.element, this.chrome.host.theme(), this.chrome.host.colors())
  }

  destroy(): void {
    for (const cleanup of this.cleanups.splice(0)) cleanup()
    this.element.remove()
  }

  /** The provider and storage as saved now (or the first provider and the option's storage). */
  private load(): void {
    // The chart's provider, else the one saved last, else the first.
    const ids = [this.chrome.host.chart.getSymbol()?.provider, getApiProviderKey()?.provider]
    this.provider = (ids.find((id) => this.providers.some((info) => info.id === id)) as string | undefined) ?? this.providers[0]?.id ?? ''
    this.storage = whereApiProviderKey() ?? (this.options.storage === 'session' ? 'session' : 'local')
    this.render()
  }

  private info(): ProviderAdapter | undefined {
    return this.providers.find((entry) => entry.id === this.provider)
  }

  private render(): void {
    const w = said()
    const { id } = this
    this.element.setAttribute('aria-labelledby', `${id}-title`)
    const head = `<h2 id="${id}-title">${escapeHtml(w.providerHeading)}</h2>`
    const info = this.info()
    if (!info) {
      this.element.innerHTML = `${head}<p class="candl-apikey-note">${escapeHtml(w.providerNone)}</p>`
      return
    }
    const saved = getApiProviderKey(info.id)
    const values = saved?.fields ?? {}
    const fieldsOf = info.fields ?? []
    const login = typeof info.login === 'function'
    const state = login ? loginState(saved, Date.now()) : null
    const markets = [...new Set(this.providers.map((entry) => entry.market || ''))]
    const option = (entry: ProviderAdapter): string => `<option value="${escapeHtml(entry.id)}"${entry.id === info.id ? ' selected' : ''}>${escapeHtml(entry.name)}</option>`
    const options = markets.length < 2 ? this.providers.map(option).join('')
      : markets.map((market) => `<optgroup label="${escapeHtml(market)}">${this.providers.filter((entry) => (entry.market || '') === market).map(option).join('')}</optgroup>`).join('')
    const fields = state?.state === 'in' ? '' : fieldsOf.map((field, index) => {
      const inputId = `${id}-field-${index}`
      // A secret has no data-field: nothing that saves reads it.
      const hintText = field.secret ? w.providerSecretHint : field.hint
      const hint = hintText ? `<p class="candl-apikey-hint" id="${inputId}-hint">${escapeHtml(hintText)}</p>` : ''
      return `<div class="candl-apikey-row"><label for="${inputId}">${escapeHtml(field.label)}</label><div class="candl-apikey-secret">`
        + `<input id="${inputId}" type="password" autocomplete="${field.secret ? 'new-password' : 'off'}" autocapitalize="off" spellcheck="false" ${field.secret ? 'data-secret' : 'data-field'}="${escapeHtml(field.key)}"${hint ? ` aria-describedby="${inputId}-hint"` : ''}>`
        + `<button type="button" data-action="reveal" aria-controls="${inputId}" aria-pressed="false" aria-label="${escapeHtml(fill(w.providerShowField, { field: field.label }))}">${escapeHtml(w.providerShow)}</button></div>${hint}</div>`
    }).join('')
    const redirect = typeof info.help?.redirectUrl === 'string' && info.help.redirectUrl && state?.state !== 'in' ? info.help.redirectUrl : ''
    const copy = redirect
      ? `<div class="candl-apikey-row"><label for="${id}-copy">${escapeHtml(w.providerRedirect)}</label><div class="candl-apikey-secret">`
        + `<input id="${id}-copy" type="text" readonly data-copy aria-describedby="${id}-copy-hint">`
        + `<button type="button" data-action="copy" aria-controls="${id}-copy" aria-label="${escapeHtml(fill(w.providerCopyLabel, { field: w.providerRedirect }))}">${escapeHtml(w.providerCopy)}</button></div>`
        + `<p class="candl-apikey-hint" id="${id}-copy-hint">${escapeHtml(fill(w.providerRedirectHint, { provider: info.name }))}</p></div>`
      : ''
    const who = state?.state === 'in'
      ? `<p class="candl-apikey-who">${escapeHtml(fill(w.providerLoggedIn, { user: state.user || info.name, time: state.expiresAt === null ? '–' : when(state.expiresAt) }))}</p>`
      : ''
    const notes = [info.note, info.help?.note].filter((text): text is string => typeof text === 'string' && text !== '').map((text) => `<p class="candl-apikey-note">${escapeHtml(text)}</p>`).join('')
    const actions = fieldsOf.length === 0 && !login ? ''
      : !login
        ? `<button type="button" data-action="remove">${escapeHtml(w.providerRemove)}</button><button type="submit" class="is-primary">${escapeHtml(w.providerSave)}</button>`
        : state?.state === 'in'
          ? `<button type="button" data-action="logout">${escapeHtml(w.providerLogout)}</button>`
          : `${saved ? `<button type="button" data-action="remove">${escapeHtml(w.providerRemove)}</button>` : ''}<button type="submit" class="is-primary"${this.busy ? ' disabled' : ''}>${escapeHtml(fill(w.providerLogin, { provider: info.name }))}</button>`
    if (state?.state === 'ended' && !this.status.text) this.status = { text: fill(w.providerExpired, { provider: info.name }), tone: 'error' }
    const keep = (['local', 'session'] as const).map((kind) => `<label class="candl-apikey-choice"><input type="radio" name="storage" value="${kind}"${this.storage === kind ? ' checked' : ''}>${escapeHtml(kind === 'local' ? w.providerLocal : w.providerSession)}</label>`).join('')
    this.element.innerHTML = head
      + `<div class="candl-apikey-row"><label for="${id}-provider">${escapeHtml(w.providerSelect)}</label><div class="candl-apikey-pick">${providerIcon(info)}<select id="${id}-provider" name="provider">${options}</select></div></div>`
      + who + fields + copy + notes
      + (fieldsOf.length > 0 && state?.state !== 'in' ? `<fieldset><legend>${escapeHtml(w.providerKeep)}</legend>${keep}</fieldset>` : '')
      + `<p class="candl-apikey-private">${escapeHtml(login ? w.providerLoginPrivate : fieldsOf.length > 0 ? w.providerPrivate : fill(w.providerNoFields, { provider: info.name }))}</p>`
      + (actions ? `<div class="candl-apikey-actions">${actions}</div>` : '')
      + `<p class="candl-apikey-status" role="status" aria-live="polite"${this.status.tone === 'error' ? ' data-tone="error"' : ''}></p>`
    // Values go in as properties, never into the markup.
    this.element.querySelectorAll<HTMLInputElement>('input[data-field]').forEach((input) => {
      input.value = values[input.dataset.field ?? ''] ?? ''
    })
    const copyBox = this.element.querySelector<HTMLInputElement>('input[data-copy]')
    if (copyBox) copyBox.value = redirect
    this.element.querySelector('.candl-apikey-status')!.textContent = this.status.text
  }

  private say(text: string, tone: 'info' | 'error' = 'info'): void {
    this.status = { text, tone }
    const status = this.element.querySelector<HTMLElement>('.candl-apikey-status')
    if (!status) return
    status.textContent = text
    if (tone === 'error') status.dataset.tone = 'error'
    else delete status.dataset.tone
  }

  private reveal(button: HTMLButtonElement): void {
    const input = this.element.querySelector<HTMLInputElement>(`#${CSS.escape(button.getAttribute('aria-controls') ?? '')}`)
    if (!input) return
    const w = said()
    const show = input.type === 'password'
    const label = this.element.querySelector(`label[for="${CSS.escape(input.id)}"]`)?.textContent ?? ''
    input.type = show ? 'text' : 'password'
    button.textContent = show ? w.providerHide : w.providerShow
    button.setAttribute('aria-pressed', String(show))
    button.setAttribute('aria-label', fill(show ? w.providerHideField : w.providerShowField, { field: label }))
  }

  private save(): void {
    const info = this.info()
    if (!info) return
    const w = said()
    const fields: Record<string, string> = {}
    for (const input of this.element.querySelectorAll<HTMLInputElement>('input[data-field]')) {
      const value = input.value.trim()
      const field = info.fields?.find((entry) => entry.key === input.dataset.field)
      if (!field) continue
      if (!value) {
        this.say(fill(w.providerFill, { field: field.label }), 'error')
        input.focus()
        return
      }
      fields[field.key] = value
    }
    const value: ApiProviderKey = { provider: info.id, fields }
    if (!saveApiProviderKey(value, this.storage)) {
      this.say(w.providerSaveBlocked, 'error')
      return
    }
    this.say(this.storage === 'session' ? w.providerSavedSession : w.providerSavedLocal)
    this.emit(getApiProviderKey(info.id))
  }

  /** The provider's login, called in the press: the typed fields (secrets included) to the adapter, then what it gives back is saved. The secrets' boxes are emptied at once. */
  private login(): void {
    const info = this.info()
    if (!info?.login || this.busy) return
    const w = said()
    const typed: Record<string, string> = {}
    const secrets = new Set((info.fields ?? []).filter((field) => field.secret).map((field) => field.key))
    for (const input of this.element.querySelectorAll<HTMLInputElement>('input[data-field], input[data-secret]')) {
      const key = input.dataset.field ?? input.dataset.secret ?? ''
      const field = info.fields?.find((entry) => entry.key === key)
      if (!field) continue
      const value = input.value.trim()
      if (!value) {
        this.say(fill(w.providerFill, { field: field.label }), 'error')
        input.focus()
        return
      }
      typed[key] = value
    }
    this.element.querySelectorAll<HTMLInputElement>('input[data-secret]').forEach((input) => {
      input.value = ''
    })
    let pending: Promise<ProviderLoginResult>
    try {
      pending = Promise.resolve(info.login({ ...typed }, contextFor(info.id)))
    } catch (error) {
      pending = Promise.reject(error)
    }
    this.busy = true
    this.element.querySelector<HTMLButtonElement>('button[type="submit"]')?.setAttribute('disabled', '')
    this.say(fill(w.providerLoggingIn, { provider: info.name }))
    const storage = this.storage
    // Strings only; secret fields are left out of the saved fields, but the session is the adapter's own
    // (a token it was handed, possibly under the same name as the secret field it came from) and is kept whole.
    const plain = (given: unknown, dropSecrets: boolean): Record<string, string> => {
      const out: Record<string, string> = {}
      if (given && typeof given === 'object') for (const [key, text] of Object.entries(given)) if (!(dropSecrets && secrets.has(key)) && typeof text === 'string') out[key] = text
      return out
    }
    pending.then((result) => {
      this.busy = false
      if (this.chrome.host.disposed()) return
      const kept = Object.fromEntries(Object.entries(typed).filter(([key]) => !secrets.has(key)))
      const saved: ApiProviderKey = {
        provider: info.id, fields: result?.fields ? plain(result.fields, true) : kept, session: plain(result?.session, false),
        ...(typeof result?.user === 'string' && result.user ? { user: result.user } : {}),
        ...(typeof result?.expiresAt === 'number' && result.expiresAt > Date.now() ? { expiresAt: result.expiresAt } : {}),
      }
      if (!saveApiProviderKey(saved, storage)) {
        this.say(w.providerSaveBlocked, 'error')
        return
      }
      this.status = { text: '', tone: 'info' }
      if (this.isOpen() && this.provider === info.id) {
        this.render()
        this.element.querySelector<HTMLElement>('button[data-action="logout"]')?.focus({ preventScroll: true })
      }
      this.emit(getApiProviderKey(info.id))
    }, (error: unknown) => {
      this.busy = false
      if (this.chrome.host.disposed()) return
      const message = error instanceof Error ? error.message.replace(/^\[[^\]]+\]\s*/, '') : String(error)
      this.status = { text: message, tone: 'error' }
      if (this.isOpen() && this.provider === info.id) this.render()
    })
  }

  /** The address to register, to the clipboard; selected in its box when the clipboard refuses. */
  private copy(): void {
    const box = this.element.querySelector<HTMLInputElement>('input[data-copy]')
    if (!box) return
    const w = said()
    const selectIt = (): void => {
      box.focus()
      box.select()
    }
    const clipboard = navigator.clipboard
    if (!clipboard?.writeText) return selectIt()
    clipboard.writeText(box.value).then(() => this.say(w.providerCopied), selectIt)
  }

  /** Log out: the adapter's logout (its failure doesn't keep the session), then only the typed fields stay saved. */
  private async logout(): Promise<void> {
    const info = this.info()
    const saved = info && getApiProviderKey(info.id)
    if (!info || !saved) return
    const w = said()
    try {
      await info.logout?.({ fields: { ...saved.fields }, ...(saved.session ? { session: { ...saved.session } } : {}), ...(saved.user ? { user: saved.user } : {}) }, contextFor(info.id))
    } catch {
      // The provider may have ended it already; it is cleared here either way.
    }
    const kept = saveApiProviderKey({ provider: info.id, fields: saved.fields }, whereApiProviderKey() ?? this.storage)
    this.status = { text: kept ? w.providerLoggedOut : w.providerRemoveBlocked, tone: kept ? 'info' : 'error' }
    if (this.isOpen()) {
      this.render()
      this.element.querySelector<HTMLElement>('input[data-secret], button[type="submit"]')?.focus({ preventScroll: true })
    }
    this.emit(getApiProviderKey(info.id))
  }

  private remove(): void {
    const info = this.info()
    if (!info) return
    const w = said()
    const cleared = clearApiProviderKey(info.id)
    this.element.querySelectorAll<HTMLInputElement>('input[data-field]').forEach((input) => {
      input.value = ''
    })
    this.status = { text: '', tone: 'info' }
    this.render()
    this.say(cleared ? fill(w.providerRemoved, { provider: info.name }) : w.providerRemoveBlocked, cleared ? 'info' : 'error')
    this.emit(getApiProviderKey(info.id))
  }

  private emit(value: ApiProviderKey | null): void {
    if (this.chrome.host.disposed()) return
    this.chrome.host.events.emit('apiProviderKeyChange', value)
    // The page's other charts hear it too (a storage event reaches only other tabs).
    try {
      window.dispatchEvent(new CustomEvent(KEY_EVENT, { detail: { provider: this.provider, source: this.chrome } }))
    } catch {
      // No window.
    }
  }

  /** 8 px under its button, ending at its right edge when there's no room, kept inside the chart; across the bottom on a narrow chart. */
  private place(): void {
    const box = this.chrome.host.container.getBoundingClientRect()
    const sheet = box.width < SHEET_BELOW
    this.element.classList.toggle('is-sheet', sheet)
    if (sheet) return
    const at = this.anchor()?.getBoundingClientRect()
    const top = (at ? at.bottom - box.top : 44) + 8
    const width = this.element.offsetWidth
    let left = at ? at.right - box.left - width : box.width - width - 8
    if (at && left < 8) left = at.left - box.left
    this.element.style.left = `${Math.max(8, Math.min(left, box.width - width - 8))}px`
    this.element.style.top = `${top}px`
    this.element.style.maxHeight = `${Math.max(160, box.height - top - 8)}px`
  }
}
