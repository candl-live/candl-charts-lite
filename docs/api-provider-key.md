# The API_PROVIDER_KEY picker

[← All docs](README.md)

The **API_PROVIDER_KEY** is a *data provider's* credentials: a broker's or an exchange's API key, or the session its login makes. It is the person's own, typed into the chart, and kept in their browser. (candl-charts-lite needs no licence key; the adapter packages' CANDL_KEY is a different thing.)

The picker lists **the providers of the adapters given to the chart** ([adapters](adapters.md)) and nothing else, grouped by market. The chart has no providers of its own: with no adapters it says so.

It is a button in the [top bar](top-bar.md), right after the market, with a line between them. A press opens a panel under it: a drop-down of the providers (the chosen one's icon beside it), that provider's fields (hidden as you type, each with Show and Hide), where to keep the key (*Remember on this device* or *This session only*), and Save and Remove. What the panel shows comes from the provider's descriptor:

- **`fields`**: one box each. A `secret` field is typed for the login only, handed to the adapter's `login`, and never saved ("Used once to log in, not saved.").
- **`login`**: a *Log in with …* button in place of Save, which calls the adapter from the press (so a popup it opens isn't blocked). What it gives back is saved: the typed fields, the `session`, `user` and `expiresAt`. After it: *Logged in as … · expires …* and *Log out* (the adapter's `logout`, then the session goes).
- **`help.redirectUrl`**: an address to register with the provider, read-only with Copy. **`note`** and **`help.note`**: lines under the fields.

```ts
const chart = init('chart', { topBar: true, adapters })!   // the key button shows when a provider takes a key

chart.getApiProviderKey('some-provider')    // { provider, fields, session?, user?, expiresAt? } or null
chart.getApiProviderKey()                   // the one saved last
chart.on('apiProviderKeyChange', (key) => …)       // after Save, Remove, a login or logout, or another tab's change
chart.on('apiProviderKeyExpired', ({ provider, reason }) => …)   // 'time' or 'refused'
```

| Option | What it sets | Default |
|---|---|---|
| `apiProviderKey` | `true`, `false`, or an object (which shows it unless it says `show: false`). Needs the top bar. | on when an adapter's provider has fields or a login |
| `apiProviderKey.storage` | Where a new key is kept unless the person picks otherwise: `'local'` (this device) or `'session'` (this tab, until it closes) | `'local'` |

The button goes right after the market (`'symbol'`) unless you place it yourself with the item name `'apiProviderKey'` in `topBar.items`; your order wins. Items without `'symbol'` get it after the `'spacer'`, or at the end.

## The button's icon

The button shows the provider the chart's market comes from, while that provider is in use:

| The chart's provider | The button shows | Its name (tooltip and screen readers) |
|---|---|---|
| Logged in | The provider's icon | *<provider> · logged in as <user>* (just the provider's name without a user) |
| Takes no key, or its key fields are saved | The provider's icon | The provider's name |
| Logged out, its session ended, or no market from an adapter | The key | *Connect a data provider* |

The icon is the adapter's (`ProviderAdapter.icon`, see [adapters](adapters.md#the-interface)): SVG markup, cleaned as a [top bar button](top-bar.md)'s icon is (scripts, event handlers and links taken out), or an image's address. A provider without one gets its name's first letter on a round badge in the chart's accent. Icons are drawn 20 px. The same icon is beside the picker's drop-down and on the symbol search's provider tabs. In a [workspace](workspace.md) the button follows the active chart's provider. It changes at once on a login, logout, saved or removed key (here, on another chart, or in another tab), and when the chart's market changes.

## Where the keys are kept

- Every provider keeps its own key, so several can be logged in at once. They are kept together under one storage key, **`candl-charts-data.provider.v1`**, as JSON `{ "last": "<id>", "keys": { "<id>": { "fields": {…}, "session"?: {…}, "user"?: "…", "expiresAt"?: <ms> } } }`. A key kept in the earlier shape (`{ provider, fields }`) is still read.
- In `localStorage` (this device) **or** `sessionStorage` (this tab), never both: saving in one moves the keys there and removes the other copy. Reading takes this tab's first.
- A browser that blocks storage keeps nothing; the panel says so, and `getApiProviderKey()` gives `null`.
- **The chart sends nothing anywhere.** A provider's key goes only to its own adapter (`ctx.key()`), which talks to the provider. The picker's values are never logged or written into the page's markup.

## When a session ends

A session ends at its `expiresAt` (looked at when the chart opens, by a timer, and when the tab is shown again) or when the adapter says the provider refused it (`ctx.sessionEnded('refused')`). Then its `session` is cleared (the typed fields stay), every chart on the page sends `apiProviderKeyExpired` and `apiProviderKeyChange`, and a chart showing that provider's market says *<provider> session ended, log in again* by the key button, which shows the key again with a red dot; a press on either opens the picker. After a new login the chart loads again.

## The keyboard and screen readers

The panel is a dialog named *Data provider key*; focus goes to the provider drop-down when it opens. Every field has its label (and its hint as its description); the Show and Hide buttons say which field they show and whether it is shown. Save (or the login) is the form's Enter. Escape closes it and puts focus back on the button; a press outside, or Tab out of it, closes it too. On a chart narrower than 600 px it is a sheet across the bottom.

Its words go through [setLocale](saving-and-language.md#the-language) (`providerConnect`, `providerAs`, `providerSelect`, `providerSave`, `providerLogin`, `providerExpired`…). The providers' names, field labels, hints and notes are the adapters' own.

## What is fetched

The button comes with the top bar. The panel is a chunk of its own, fetched the first time the button is pressed. The session watch is in the adapters' chunk, fetched when a chart is given adapters.
