# The script editor

[← All docs](README.md)

candl.live's editor for indicators of your own, on the [indicator popup](indicator-popup.md)'s **Custom** tab. A viewer writes an indicator in the script language (the one the built-in indicators are written in), sees it drawn on the chart as they type, keeps it in a list, and adds it to the chart. A legend row's `{ }` opens the editor on that indicator's code.

```ts
const chart = init('chart', {
  topBar: true,
  indicatorMenu: {
    editor: true,                      // the default
    onScriptsChange: (scripts) => saveToMyServer(scripts),
  },
})!

// From code, without the editor:
const id = await chart.createScriptIndicator(`
const length = input.int("length", "Length", 20, { min: 1 });
plot(ta.sma(close, length), { name: "SMA" });
`, { name: 'My average', pane: 'main', params: { length: 50 } })
```

## What it holds

- **My scripts**, down the left: the saved scripts, the last saved first, each with where it draws (*Chart* or *Pane*) and how many are on the chart (*· 1 active*). A press on one opens it; its **+** adds it to the chart. **New** starts a new script (candl.live's moving average to begin from). Under them, *On this page*: the indicators made with [`createCustomIndicator`](indicators.md#custom-indicators), each with a **+** to add it (none with `indicatorMenu.custom: false`).
- **Name** and **On chart / New pane**: the script's name (at most 80 characters) and where it draws.
- **The code**: 12 px monospace on 18 px lines, the line numbers beside it, coloured as candl.live colours it (comments, keywords, strings, numbers, function calls, the `ta`, `input`, `math`… namespaces), on the chart's ground made darker. A line is never wrapped; a long one scrolls sideways.
- **A live preview**: 280 ms after the last key, the script engine runs the code on the chart's bars, in its workers as it runs the built-ins, and the chart draws it. The note under the code says *Live preview · 1 output*.
- **A mistake** is marked on its line: the line's number in red with a bar beside it, and the line tinted. The note says where (*Line 3, column 1: nope is not defined*); a press on it (or Enter, from the keyboard) puts the caret there. A script that doesn't parse is parsed once more, here, to find the place.
- **The buttons**: the bin (**Delete**, which asks first: its second press says *Delete?*), **Duplicate** (a copy, *Name (copy)*, saved and opened), **Save** (into the list; this is also how a script is renamed), and **Save & add** (saved, then added to the chart, unless the preview says it fails: then it is saved, not added, and the note says why).

Deleting a script takes its indicators off every chart on the page.

### A built-in's code

`{ }` on a built-in's legend row opens its script **read-only** (*JavaScript · read-only*, a *Built-in · Original* badge), with two buttons:

- **Save as copy** saves the code as a script of the list's own, *Relative Strength Index (copy)*, and opens it to edit. The built-in is unchanged.
- **Edit** makes the code editable. **Save** then runs the edit for every one of that built-in on the page's charts (the badge says *Built-in · Modified*), and **Revert to original** (it asks first) brings back the original. An edit of a built-in lasts while the page is open; it isn't kept.

`{ }` on a saved script's row opens it to edit. `{ }` on an indicator made with `createCustomIndicator` shows the function read-only, in a window of its own, as before.

## The keyboard and screen readers

In the code, **Tab** indents by two spaces (each line of a selection), **Shift+Tab** takes one indent off, and **Enter** keeps the line's indent (one more after `{`, `(` or `[`). So that Tab doesn't hold the keyboard: **Escape**, then Tab, moves on from the code; a second Escape closes the popup. **Ctrl+S** (Cmd+S on a Mac) saves, in the code or the name; so does Enter in the name. The textarea is named after the script (*Five average · Script code*) and describes these keys; the note under it is a live region, so what the preview finds is read out. The list's buttons are named *Edit Five average* and *Add Five average*.

## On a phone

On a chart narrower than 600 px the popup is a sheet; on the Custom tab it fills the chart, the list over the editor in two columns. Below 480 px the list is one column, the name and the placement stack, and the buttons wrap under the note.

## Saved scripts

The list is the page's: every chart on it shares it. It is kept in this browser's `localStorage` under `candl-charts.scripts.v1`, as a JSON array of `{ id, name, source, pane, updatedAt }`.

| Option (in `indicatorMenu`) | What it does | Default |
|---|---|---|
| `editor` | The editor on the Custom tab, and `{ }` opening it. `false`: the Custom tab lists the `createCustomIndicator` ones as before, and `{ }` shows code read-only | `true` |
| `scripts` | The list to start with, in place of what this browser kept: for a page that keeps the scripts itself | |
| `storeScripts` | `false`: nothing is read from or written to `localStorage` (for the whole page) | `true` |
| `onScriptsChange(scripts)` | Told the whole list whenever a script is saved or removed, by the editor or a call | |

A page that keeps the scripts on its server hands them in with `scripts`, turns `storeScripts` off, and saves what `onScriptsChange` gives it.

## From code

| Method | Returns | Notes |
|---|---|---|
| `createScriptIndicator(source, { name?, params?, pane? })` | a promise of its id | The script engine checks the script, then it is saved to the list (the same code under the same name is the one already saved) and added. `name` defaults to the script's `//@name`, `pane` to its `//@placement`, else `'separate'`. Rejects with a `ScriptCompileError` (`message`, `line`, `column`) when it doesn't compile; a mistake that only shows when it runs shows in its legend row, as a built-in's does |
| `getCustomScripts()` | `CustomScript[]` | The list, the last saved first |
| `saveCustomScript({ id?, name?, source, pane? })` | the `CustomScript` saved | A new one without an `id`; with one, it replaces it, and its indicators run the new code |
| `removeCustomScript(id)` | whether it was there | Its indicators leave every chart |

A script's indicator is named `script:<id>` in `getIndicators()`, `getState()` and `createIndicator`: `chart.createIndicator('script:' + script.id)` adds a saved script, and `setState` puts one back while the script is in the list. Its [settings](indicator-settings.md) show the inputs it declares (`input.int`, `input.float`, `input.source`…), once the script engine has looked at it.

## What is fetched

The editor is a chunk of its own (about 12 kB gzipped), fetched the first time the Custom tab (or a `{ }`) opens it; `createScriptIndicator` fetches a small one (under 1 kB). Neither, nor the script engine they use, is fetched before a chart needs it.

Its words go through `setLocale`, under names starting `popupScript…` (`popupScriptSave`, `popupScriptSaveAdd`, `popupScriptDuplicate`, `popupScriptDelete`, `popupScriptEdit`, `popupScriptCopy`, the notes…); see [The language](saving-and-language.md#the-language). Messages the script engine gives about a script's mistakes stay as it writes them.
