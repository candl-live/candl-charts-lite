# Several charts and desktops

[← All docs](README.md)

A workspace puts several charts in one container, in a layout, and keeps desktops: separate sets of charts, each with its own layout. It is candl.live's multi-chart page as a package: the same 42 layouts, the same "Sync in layout" switches, one top bar acting on the chart in use, and candl.live's workspace menu (here called desktops in the API).

```html
<div id="charts" style="height: 640px"></div>
```

```ts
import { initWorkspace } from 'candl-charts-lite'

const ws = (await initWorkspace('charts', {
  theme: 'dark',
  topBar: true,                                   // with the layout button and the desktops menu at its right
  drawings: { toolbar: true },
  bottomBar: true,
  rightBar: true,
  symbol: { ticker: 'BTCUSDT', pricePrecision: 2 }, // a new chart's market and period
  period: { span: 1, type: 'hour' },
  dataLoader: myLoader,                           // every chart asks it, for its own symbol and period
  layout: '2h',                                   // a first visit's layout; later the saved one
}))!

ws.setLayout('4')                                 // two by two
ws.setSync({ symbol: true, crosshair: true })
ws.activeChart().createIndicator('RSI')
ws.charts()[1].setSymbol({ ticker: 'ETHUSDT', pricePrecision: 2 })

// later
ws.dispose()
```

`initWorkspace` fetches the workspace's code (a chunk of its own, about 11 kB gzipped) and resolves to the workspace, or to `null` when there's no such container. A page that never calls it never downloads it.

## From one chart to a layout

A page that makes one chart with `init()` can offer layouts too, without calling `initWorkspace` itself. Give it the `layouts` option (off by default):

```ts
import { init, toWorkspace } from 'candl-charts-lite'

let chart = init('chart', {
  topBar: true,
  adapters,
  layouts: {
    onWorkspace: (ws) => {                  // the chart has become a workspace: work with it from here
      window.ws = ws
    },
  },
})!
```

Its top bar then has the layout button (before the picture's) and the desktops button showing "Default" (before full screen), as a workspace has them. Pressing either fetches the workspace's code and turns the container into a workspace:

- **Chart 1 is this chart:** its state (symbol, period, look, indicators, drawings, time window) goes on as the workspace's first chart, and the menu that was pressed opens there, ready to pick a layout or a desktop.
- **The options carry over:** the workspace's charts are made with the chart's own options (less `layouts`), and with its data loader when it has one of its own (with `adapters`, each chart has the adapters instead).
- **The chart itself is disposed.** The `Chart` the page held stops working; `layouts.onWorkspace(workspace)` hands over the workspace. Listeners added with `chart.on()` don't carry over.
- **Kept for the container:** the desktops are kept in localStorage under `candl-charts.layouts.v1.<the container's id>` (`layouts.desktops` takes the same options as `initWorkspace`'s `desktops`). On the next visit, `init()` with `layouts` on the same container finds them and opens that workspace again, as it was left, a moment after the chart is made. With desktops kept from before, a press puts the chart in as chart 1 of the desktop shown.

`toWorkspace(chart, { layout })` does the same from code, with or without the option, and resolves to the workspace (null when the chart was disposed):

```ts
const ws = await toWorkspace(chart, { layout: '2h' })
```

Without `layouts`, a chart made by `init()` has no layout or desktops button and never fetches the workspace's code. `initWorkspace` stays the direct way to several charts.

| `layouts` | What it sets | Default |
|---|---|---|
| `true` or `{ … }` | The layout and desktops buttons in the top bar (with `topBar`), and the container's kept workspace opened again | off |
| `layouts.onWorkspace` | Called with the workspace once the chart has turned into it | none |
| `layouts.desktops` | Where its desktops are kept (see [Keeping the desktops](#keeping-the-desktops)) | localStorage, one key per container |
| `layouts.sync` | What its charts share at first | all off |

## The charts

Each chart is a normal [Chart](api.md), made with the options given to `initWorkspace` (every [chart option](configuration.md) is one of them). `chartOptions(index)` gives a chart options of its own over the shared ones. The data loader is given once and every chart uses it; each chart's `getBars` call carries that chart's `symbol` and `period`, as with a chart of its own.

- **One set of bars, on the active chart.** The top bar, the drawing sidebar, the bottom bar and the right bar (Layers) are drawn once and act on the active chart, as on candl.live: the top, bottom and right bars round the grid, the sidebar floating over the left column of charts (whose legends start past it). A press on a chart (or a right-click) makes it the active one first; `setActiveChart(index)` does too.
- **The active chart** has a frame in the chart's accent; the others have a thin one. With one chart there is no frame.
- **One CandL logo**, on the bottom chart of the left column, as on candl.live (a chart's own `logo` option still turns it off).
- **A drawing tool** picked with one chart active draws on whichever chart is pressed next (the tool moves to it).
- **The theme** is the workspace's: switching it on the active chart (the sidebar's switch, `setTheme`) switches every chart.
- **Keys:** Tab and Shift+Tab move to the next and previous chart, as on candl.live. Alt+Enter maximizes the active chart and puts the layout back (the package's own key). A letter or digit typed opens the active chart's symbol search (see [Adapters](adapters.md#typing-to-search)).
- **A kept market from a provider that isn't given:** with `adapters`, a desktop's chart (or the `symbol` option) whose `provider` none of the adapters has asks for a market to be picked ("Pick a market", with Search markets), rather than saying the provider is missing. A market the page sets itself with `setSymbol` still says so.
- **Menus and dialogs come over every chart:** the charts' own notes (no data, pick a market, log in) stay under the bars, popups, dialogs and menus of the active chart.

## Layouts

candl.live's 42 layouts for one to eight charts. The layout button in the top bar shows the one in use; its menu lists them in rows by how many charts they hold.

| Charts | Layouts (id) |
|---|---|
| 1 | `1` |
| 2 | `2h` side by side, `2v` stacked |
| 3 | `3h`, `3v`, `3s` large left, `3r` large right, `2-1` two over one, `3` one over two |
| 4 | `4` two by two, `4v`, `4h`, `4s`, `4s-l`, `1-3`, `3-1`, `2-2-l` two tall and two stacked on the right, `2-2-r`, `2-2` |
| 5 | `1-4`, `5h`, `5v`, `5s`, `5s-l`, `2-3`, `3-2`, `4-1`, `2-3-l`, `2-3-r` |
| 6 | `6` three by two, `6h`, `6v`, `6c` two by three, `2-4`, `4-2` |
| 7 | `4-3`, `7h`, `7s` |
| 8 | `8` four by two, `8c` two by four, `8h`, `8v` |

`ws.getLayouts()` lists them with their names. Chart 0 is always the top left one and the charts take the cells in reading order, so changing layouts moves no chart to another place.

- **A smaller layout** keeps the charts it no longer shows, with their indicators and drawings, for when the layout grows again; the active chart stays on screen (it trades places with the last chart kept).
- **A bigger layout's new charts** start on the active chart's market, period and chart type.
- **Seven and eight charts** need room: 1,000 × 600 px for the grid, more for a layout with more charts in a line (250 px across and 150 px down for each). The menu greys out those that don't fit and says what they need, as candl.live does.
- **Dividers:** the lines between charts can be dragged to resize the charts either side (never below 80 px). With the keyboard, a divider takes focus (Shift+Tab back to it from the top bar) and the arrow keys move it (10 px, with Shift 50 px); a double-click puts the layout's own sizes back. The sizes are kept with the desktop until the layout changes. candl.live's layouts are fixed; the dividers are the package's own.
- **Maximize:** `setMaximized(true)`, Alt+Enter or the layout menu's switch makes the active chart fill the grid; the others keep running, hidden. candl.live has no such switch; it is the package's own.
- **On a phone** (a container narrower than 720 px, candl.live's breakpoint), the workspace shows at most three charts, stacked (side by side when the container is wider than tall), as candl.live's phone page does, and the layout menu offers one, two or three charts. The menus are sheets across the bottom.

## Sync in layout

What the charts share, as on candl.live. All off until turned on; each desktop keeps its own.

| Switch | What it does |
|---|---|
| `symbol` | Changing the symbol on one chart changes it on all. Turning it on puts the active chart's symbol on every chart |
| `interval` | The same for the period |
| `crosshair` | Hovering one chart shows the crosshair at that time on the others, with its price line only where the market is the same |
| `time` | Scrolling or zooming one chart scrolls the others to the same time; each keeps its zoom |
| `dateRange` | The others show exactly the same time window. Overrides `time` |

```ts
ws.setSync({ time: true })
ws.getSync()   // { symbol, interval, crosshair, time, dateRange }
```

The layout menu has a switch for each, under Sync in layout.

## Desktops

Separate sets of charts: each desktop holds its layout, its sync switches, where its dividers were dragged, which chart is active (and whether it is maximized), and every chart's [state](saving-and-language.md): symbol, period, look, indicators, drawings and time window. candl.live calls them workspaces, and so does the menu: the button at the right of the top bar shows the desktop's name ("Default").

The menu lists the desktops (the one shown ticked); a press switches to one. Below: **New workspace** (one chart on the active chart's market, nothing on it), **Duplicate this workspace** (a copy, separate from then on), **Rename** and **Delete** (asks first). New, Duplicate and Rename ask for a name in the menu, suggesting one no other desktop has; a name another desktop has (letter case aside) is refused there. Default can't be deleted, only renamed, as on candl.live; nor can the last desktop. A workspace holds at most 50 desktops, each name at most 40 characters.

```ts
const made = ws.createDesktop('Stocks')     // shown at once: { id, name, active }
ws.duplicateDesktop()                      // a copy of the one shown (or duplicateDesktop(id, name))
ws.renameDesktop(made.id, 'Equities')
ws.switchDesktop('default')
ws.removeDesktop(made.id)
ws.getDesktops()                           // [{ id, name, active }]
```

A refused change throws an `Error` saying why, in the page's words. Switching happens in place: the charts take the desktop's states (no page reload, unlike candl.live).

## Keeping the desktops

By default the browser keeps them, in `localStorage` under `candl-charts.workspace.v1`, saved a moment after each change and when the page is left, and put back by the next `initWorkspace` on the page. Give each workspace on a page its own `key`.

```ts
// Your server keeps them instead: nothing goes to localStorage.
const ws = await initWorkspace('charts', {
  dataLoader: myLoader,
  desktops: {
    storage: false,
    load: () => fetch('/api/desktops').then((response) => (response.ok ? response.json() : null)),
    save: (state) => void fetch('/api/desktops', { method: 'PUT', body: JSON.stringify(state) }),
    onChange: (state) => console.log('desktops now', state.desktops.map((desktop) => desktop.name)),
  },
})
```

| Option | What it does | Default |
|---|---|---|
| `desktops.storage` | `'local'`: the browser's localStorage; `false`: not at all | `'local'` |
| `desktops.key` | The localStorage key | `'candl-charts.workspace.v1'` |
| `desktops.load` | The state to start with (or a promise of it), in place of what the browser kept; null for none | none |
| `desktops.save` | Called with the whole state after changes settle (under half a second) and when the page is left | none |
| `desktops.onChange` | Called at once when a desktop is made, renamed, switched to or deleted | none |

`ws.getState()` gives every desktop as plain JSON, and `ws.setState(state)` puts it back. It also takes a list of desktops, or one chart's `getState()`, which becomes a desktop with that chart. Something unreadable, or a state from a later version of the package, throws a `TypeError` from `setState`; from `load` or the browser it is set aside with a console warning and the workspace starts afresh.

What a workspace state holds:

```ts
{
  version: 1,
  active: 'default',                   // the desktop shown
  desktops: [{
    id: 'default', name: 'Default',
    layout: '4',
    sync: { symbol: false, interval: false, crosshair: true, time: false, dateRange: false },
    sizes: null,                       // or { cols, rows }: the tracks' weights its dividers were dragged to
    active: 0, maximized: false,
    charts: [/* each chart's getState(), in reading order; past the layout's count, kept for later */],
  }],
}
```

## Options

Every [chart option](configuration.md), given to each chart, and:

| Option | What it sets | Default |
|---|---|---|
| `dataLoader` | The data loader every chart uses | none (`setDataLoader` later) |
| `symbol`, `period` | A new chart's market and period when there is no chart to take them from | none |
| `layout` | A first visit's layout | `'1'` |
| `sync` | A first visit's sync switches | all off |
| `chartOptions` | `(index) => options` for chart `index`, over the shared ones | none |
| `layoutMenu` | The layout button in the top bar (with `topBar`) | `true` |
| `desktopMenu` | The desktops button in the top bar (with `topBar`) | `true` |
| `desktops` | Where the desktops are kept: see above | the browser |

With `topBar`, the bar's items get `'layout'` (before `'screenshot'`) and `'desktops'` (before `'fullscreen'`), as candl.live has them; name them in `topBar.items` to place them yourself. Full screen shows the whole workspace.

## The workspace's methods

| Method | Returns | Notes |
|---|---|---|
| `charts()` | `Chart[]` | The charts the layout holds, in reading order |
| `activeChart()` | `Chart` | The chart the bars act on |
| `setActiveChart(index \| chart)` | nothing | |
| `setDataLoader(loader)` | nothing | For every chart |
| `getLayout()` / `setLayout(id)` | the layout's id / nothing | An id it doesn't know is left out with a warning |
| `getLayouts()` | `[{ id, name, charts }]` | Every layout, in the menu's order |
| `setMaximized(on)` / `isMaximized()` | nothing / boolean | The active chart fills the grid |
| `getSync()` / `setSync(parts)` | `LayoutSync` / nothing | What the charts share; parts left out stay |
| `getDesktops()` | `[{ id, name, active }]` | |
| `createDesktop(name?)` | `{ id, name, active }` | One chart, nothing on it; shown at once |
| `duplicateDesktop(id?, name?)` | `{ id, name, active }` | A copy of the one shown (or `id`); shown at once |
| `renameDesktop(id, name)` / `switchDesktop(id)` / `removeDesktop(id)` | nothing | |
| `getState()` / `setState(state)` | `WorkspaceState` / nothing | Every desktop |
| `on(event, handler)` | a function that stops listening | See below |
| `dispose()` / `isDisposed()` | nothing / boolean | Saves, then removes every chart and what the workspace added; the container is left as it was |

| Event | The handler gets | When |
|---|---|---|
| `layoutChange` | `{ layout, maximized }` | The layout changed, a chart was maximized or put back, or a desktop with another layout was shown |
| `activeChartChange` | `{ index, chart }` | Another chart became the active one |
| `desktopChange` | `{ type, id, desktops }` | A desktop was made (`'create'`, `'duplicate'`), renamed, switched to or deleted (`'remove'`) |
| `syncChange` | `{ sync }` | A sync switch changed |

Calling a method that changes a workspace after `dispose()` throws `This workspace was disposed; call initWorkspace() for a new one.`

## Words

The menus' words go through [setLocale](saving-and-language.md#the-language): the layout menu's start `layout…` (`layoutMenu`, `layoutSync`, `layoutSyncSymbol`, `layoutSyncSymbolHelp`, …, `layoutMaximize`, `layoutRoom`, `layoutDivider`, `layoutChartLabel`), and each layout's name is `layoutName` and its id with `-` written `_` (`layoutName2h`, `layoutName2_1`); the desktops menu's start `desktop…` (`desktopMenu`, `desktopButton`, `desktopNew`, `desktopDuplicate`, `desktopRename`, `desktopDelete`, `desktopDefault`, `desktopCopy`, the form's and the refusals' words). `{name}`, `{count}` and `{size}` in them are filled in.

## What is fetched

The workspace's chunk (about 11 kB gzipped, minified) when `initWorkspace` is called, and the menus' (about 5 kB, with the drop-down they share with the top bar) when the layout or desktops menu first opens. A chart with `layouts` fetches them, with a small chunk of its own (under 1 kB), when its layout or desktops button is first pressed, or when its container kept a workspace. The charts fetch what they use as any chart does. The UMD file has all of it in it.
