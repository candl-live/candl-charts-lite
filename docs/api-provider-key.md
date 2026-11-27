# The API_PROVIDER_KEY picker

[← All docs](README.md)

The **API_PROVIDER_KEY** is a *data provider's* credentials: a broker's or an exchange's API key and token. It is the person's own, typed into the chart, and kept in their browser. (candl-charts-lite needs no licence key; the full candl-charts package's CANDL_KEY is a different thing.)

The picker is a key button in the [top bar](top-bar.md)'s right side. A press opens a panel under it: a drop-down of data providers, that provider's fields (hidden as you type, each with Show and Hide), where to keep the key (*Remember on this device* or *This session only*), and Save and Remove. Its note, if the provider has one, says what to know first (for example, which secret never to type in).

The chart does not fetch data with the key. It keeps it for your page and for the data packages, which read the same saved key: `chart.getApiProviderKey()` gives it, and the `apiProviderKeyChange` event says when it changes.

```ts
const chart = init('chart', {
  topBar: true,
  apiProviderKey: true,                     // the button and the default providers
})!

chart.getApiProviderKey()                   // { provider: 'kite', fields: { api_key: '…', access_token: '…' } } or null
chart.on('apiProviderKeyChange', (key) => { // after Save, Remove, or a change in another tab
  if (key) myLoader.useProvider(key.provider, key.fields)
})

// Your own list, kept for this tab only by default
init('chart', {
  topBar: true,
  apiProviderKey: {
    providers: [
      { id: 'mybroker', name: 'My broker', fields: [{ key: 'token', label: 'API token', hint: 'From your account page' }] },
      { id: 'public', name: 'Public feed', fields: [] },
    ],
    storage: 'session',
  },
})
```

| Option | What it sets | Default |
|---|---|---|
| `apiProviderKey` | `true`, `false`, or an object (which shows it unless it says `show: false`). Needs the top bar. | `false` |
| `apiProviderKey.providers` | The providers listed, each `{ id, name, fields: [{ key, label, hint? }], note? }`. An `id` is lower case letters, digits, `-` and `_` (up to 40); a field `key` lower case letters, digits and `_`. A bad or repeated one is left out with a console warning. | Kite Connect (Zerodha): `api_key`, `access_token`; Dhan: `client_id`, `access_token`; Groww: `access_token`; Binance, Kraken, Coinbase, Hyperliquid: no fields |
| `apiProviderKey.storage` | Where a new key is kept unless the person picks otherwise: `'local'` (this device) or `'session'` (this tab, until it closes) | `'local'` |

The button goes right after the top bar's `'spacer'` (before the picture and full screen) unless you place it yourself with the item name `'apiProviderKey'` in `topBar.items`. It shows only while the option is on.

## Where the key is kept

- Under one storage key, **`candl-charts-data.provider.v1`**, as JSON `{ "provider": "<id>", "fields": { "<key>": "<value>" } }`, the same as the data packages save it, so a key saved in either is the other's too.
- In `localStorage` (this device) **or** `sessionStorage` (this tab), never both: saving in one removes the copy in the other, so *This session only* leaves nothing on disk. Reading takes this tab's key first.
- A browser that blocks storage (a private window, blocked site data, a sandboxed frame) keeps nothing; the panel says so, and `getApiProviderKey()` gives `null`.
- **Nothing is sent anywhere.** The picker makes no request of its own (only its own code chunk is fetched, the first time the button is pressed), and the values are never logged or written into the page's markup.
- A provider with no fields still saves its choice (`fields: {}`).

## Its API

| | |
|---|---|
| `chart.getApiProviderKey()` | The saved key, `{ provider, fields }`, or `null`. Reads storage each time, so a key saved by the data packages shows too. |
| `chart.on('apiProviderKeyChange', (key) => …)` | After Save or Remove in the picker, and after another tab changes the saved key while the picker has been opened on this page. `key` is the saved key or `null`. |

## The keyboard and screen readers

The panel is a dialog named *Data provider key*; focus goes to the provider drop-down when it opens. Every field has its label (and its hint as its description); the Show and Hide buttons say which field they show and whether it is shown. Save is the form's Enter. Escape closes it and puts focus back on the button; a press outside, or Tab out of it, closes it too. On a chart narrower than 600 px it is a sheet across the bottom.

Its words go through [setLocale](saving-and-language.md#the-language) (`providerButton`, `providerSelect`, `providerSave`, `providerRemove`…). The providers' names, field labels, hints and notes are the providers' own, from the list.

## What is fetched

The button comes with the top bar. The panel is a chunk of its own (about 5 kB gzipped), fetched the first time the button is pressed, and in candl-charts only.
