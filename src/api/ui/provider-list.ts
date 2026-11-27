import type { ApiProvider } from '../ui-options'

// The providers the picker lists by default: the data packages' own, with the fields each one's
// API takes and what to know about them. Their names and notes are the providers' own, not the
// chart's words.
export const DEFAULT_PROVIDERS: readonly ApiProvider[] = [
  {
    id: 'kite',
    name: 'Kite Connect (Zerodha)',
    fields: [
      { key: 'api_key', label: 'API key', hint: 'Your Kite Connect app’s api_key.' },
      { key: 'access_token', label: 'Access token', hint: 'Expires at 6:00 AM IST every day; enter the new one each morning.' },
    ],
    note: 'Make the day’s access_token with your api_secret outside this page (your own server or script, after the Kite login). Never enter the api_secret here.',
  },
  {
    id: 'dhan',
    name: 'Dhan',
    fields: [
      { key: 'client_id', label: 'Client ID' },
      { key: 'access_token', label: 'Access token', hint: 'Made in web.dhan.co under DhanHQ Trading APIs.' },
    ],
  },
  { id: 'groww', name: 'Groww', fields: [{ key: 'access_token', label: 'Access token' }] },
  { id: 'binance', name: 'Binance', fields: [] },
  { id: 'kraken', name: 'Kraken', fields: [] },
  { id: 'coinbase', name: 'Coinbase', fields: [] },
  { id: 'hyperliquid', name: 'Hyperliquid', fields: [] },
]

const ID = /^[a-z][a-z0-9_-]{0,39}$/
const FIELD_KEY = /^[a-z][a-z0-9_]{0,39}$/

/** A provider as the picker can list it (a frozen copy), or the reason it can't. */
function checked(info: ApiProvider): ApiProvider | string {
  if (!info || typeof info !== 'object') return 'a provider must be an object'
  if (typeof info.id !== 'string' || !ID.test(info.id)) return `bad provider id ${JSON.stringify(info.id)}`
  if (typeof info.name !== 'string' || info.name.trim() === '') return `provider ${info.id} needs a name`
  if (!Array.isArray(info.fields)) return `provider ${info.id} needs a fields array (empty when it needs no key)`
  const seen = new Set<string>()
  const fields: Array<ApiProvider['fields'][number]> = []
  for (const field of info.fields) {
    if (!field || typeof field.key !== 'string' || !FIELD_KEY.test(field.key)) return `provider ${info.id} has a bad field key`
    if (seen.has(field.key)) return `provider ${info.id} lists field ${field.key} twice`
    seen.add(field.key)
    fields.push(Object.freeze({ key: field.key, label: String(field.label || field.key), ...(field.hint ? { hint: String(field.hint) } : {}) }))
  }
  return Object.freeze({ id: info.id, name: info.name, fields: Object.freeze(fields), ...(info.note ? { note: String(info.note) } : {}) })
}

/** The providers the picker lists: the option's (each checked; a bad one, or a second with the same id, is left out with a warning), or the defaults. */
export function resolveProviders(given: readonly ApiProvider[] | undefined): ApiProvider[] {
  if (given === undefined) return [...DEFAULT_PROVIDERS]
  if (!Array.isArray(given)) {
    console.warn('[candl-charts] apiProviderKey.providers takes an array of providers; the default list is used')
    return [...DEFAULT_PROVIDERS]
  }
  const out: ApiProvider[] = []
  for (const info of given) {
    const result = checked(info)
    if (typeof result === 'string') console.warn(`[candl-charts] apiProviderKey.providers: ${result}; it is left out`)
    else if (out.some((seen) => seen.id === result.id)) console.warn(`[candl-charts] apiProviderKey.providers: ${result.id} is listed twice; the first is kept`)
    else out.push(result)
  }
  return out
}

