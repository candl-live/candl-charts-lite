// Chart settings, candl.live's window: its tabs down the left (Symbol, Status line, Scales and
// lines, Canvas), each tab's sections and rows on the right, a search that finds a setting on any
// tab, and Cancel and Ok at the foot. A change shows on the chart at once, through setStyles,
// setLegend and setCrosshair; Cancel, × and Escape put back what the window opened with.
import type { ChartChrome } from '../chrome'
import { escapeHtml, ensureStyleElement } from '../html'
import { paint } from '../ui-tokens'
import { uiWords } from '../top-bar/words'
import { openColourPopup } from './colour'
import { openDialog } from './dialog'
import { icon } from './icons'
import { openContextMenu, type MenuEntry } from './menu'
import {
  allRows, applyChange, DASHES, partsSummary, searchSettings, SETTINGS_TABS, type ChoiceControl, type ColourControl, type SettingsChange, type SettingsRow,
  type SettingsSection, type SettingsState, type TabId, type Words,
} from './settings-model'
import { ui } from './words'

const STYLE = `
.candl-settings { width: min(760px, 100%); height: min(600px, 100%); }
.candl-settings .candl-window-body { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.candl-settings-search { flex: none; height: 32px; margin-top: 8px; padding: 0 9px; display: flex; align-items: center; gap: 7px; border: 1px solid var(--cb-border); border-radius: 4px; background: var(--cb-field); color: var(--cb-muted); }
.candl-settings-search:focus-within { border-color: var(--cb-ring); }
.candl-settings-search svg { width: 15px; height: 15px; flex: none; }
.candl-settings-search input { flex: 1; min-width: 0; height: 100%; border: 0; outline: 0; background: transparent; color: var(--cb-fg); font: inherit; font-size: 14px; }
.candl-settings-search input:focus-visible { outline: none; }
.candl-settings-main { flex: 1; min-height: 0; margin-top: 10px; display: grid; grid-template-columns: 172px minmax(0, 1fr); gap: 14px; }
.candl-settings-tabs { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.candl-settings-tab { height: 32px; padding: 0 10px; display: flex; align-items: center; gap: 9px; border: 0; border-radius: 4px; background: transparent; color: var(--cb-fg); font: inherit; font-size: 14px; text-align: left; cursor: pointer; }
.candl-settings-tab:hover { background: var(--cb-hover); }
.candl-settings-tab[aria-selected="true"] { background: var(--cb-active); font-weight: 500; }
.candl-settings-tabs.is-searching .candl-settings-tab[aria-selected="true"] { background: transparent; font-weight: 400; }
.candl-settings-tab svg { width: 20px; height: 20px; flex: none; fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; }
.candl-settings-panel { min-width: 0; min-height: 0; overflow-y: auto; padding-right: 4px; scrollbar-width: thin; outline: none; }
.candl-settings-section + .candl-settings-section { margin-top: 14px; }
.candl-settings-heading { margin: 4px 0; color: var(--cb-hint); font-size: 11px; font-weight: 500; letter-spacing: 0.06em; text-transform: uppercase; }
.candl-settings-row { min-height: 40px; padding: 0 2px; display: flex; align-items: center; justify-content: space-between; gap: 12px; color: var(--cb-fg); font-size: 14px; }
.candl-settings-row.is-indented { padding-left: 26px; }
.candl-settings-row > .candl-check, .candl-settings-label { flex: 1; min-width: 0; }
.candl-settings-controls { display: flex; align-items: center; justify-content: flex-end; gap: 6px; min-width: 0; }
.candl-settings .candl-check input { background: transparent; border: 1px solid color-mix(in srgb, var(--cb-fg) 36%, transparent); border-radius: 4px; }
.candl-settings .candl-check input:checked { background: var(--cb-accent); border-color: var(--cb-accent); }
.candl-settings .candl-check input:checked::after { left: 4.5px; top: 1.5px; border-color: #ffffff; }
.candl-settings .candl-dropdown { background: var(--cb-field); }
.candl-settings-number { display: inline-flex; align-items: center; gap: 6px; color: var(--cb-muted); font-size: 13px; }
.candl-settings-number input { width: 72px; }
.candl-settings-text { width: 210px; max-width: 100%; }
.candl-settings-empty { margin: 14px 2px; color: var(--cb-hint); font-size: 12px; }
.candl-settings-footer { flex: none; margin-top: 10px; display: flex; justify-content: flex-end; gap: 6px; }
@media (max-width: 560px) {
  .candl-settings { height: 100%; }
  .candl-settings-main { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); }
  .candl-settings-tabs { flex-direction: row; overflow-x: auto; scrollbar-width: none; }
  .candl-settings-tab { flex: none; }
  .candl-settings .candl-dropdown, .candl-settings-text { width: 150px; }
}
`

/** The tab last open while the page is open: the window opens on it again. */
let lastTab: TabId = 'symbol'

/** What the dialog shows: the chart's styles, legend and crosshair now, and the colours it draws with. */
export function settingsState(chrome: ChartChrome): SettingsState {
  const { chart } = chrome.host
  const colors = chrome.host.colors()
  return {
    styles: chart.getStyles(),
    legend: chart.getLegend(),
    crosshair: chart.getCrosshair(),
    colors: { up: colors.up, down: colors.down, accent: colors.accent, bg: colors.bg, grid: colors.grid, text: colors.text, axisLine: colors.axisLine, crosshair: colors.crosshair },
  }
}

/** Opens the chart settings on `tab` (else the one open last). */
export function openChartSettings(chrome: ChartChrome, tab?: TabId): void {
  ensureStyleElement('candl-charts-settings', STYLE)
  if (tab) lastTab = tab
  const { chart } = chrome.host
  const w = { ...uiWords(), ...ui() } as Words & ReturnType<typeof uiWords>
  // What Cancel puts back: the styles first, then the legend and crosshair (setStyles would fold the legend's parts).
  const before = { styles: chart.getStyles(), legend: chart.getLegend(), crosshair: chart.getCrosshair() }
  let query = ''
  let colourOpen: { close(refocus?: boolean): void } | null = null
  const dialog = openDialog(chrome, {
    title: w.settingsTitle,
    className: 'candl-settings',
    cancel: () => {
      chart.setStyles(before.styles)
      chart.setLegend(before.legend)
      chart.setCrosshair(before.crosshair)
    },
    closed: () => colourOpen?.close(),
  })
  const { body, signal, element } = dialog
  body.innerHTML = `<label class="candl-settings-search">${icon('search')}<input type="search" data-settings-search data-autofocus placeholder="${escapeHtml(w.settingsSearch)}" aria-label="${escapeHtml(w.settingsSearch)}" autocomplete="off"></label>
    <div class="candl-settings-main"><div class="candl-settings-tabs" role="tablist" aria-orientation="vertical" aria-label="${escapeHtml(w.settingsTitle)}"></div><div class="candl-settings-panel" role="tabpanel" tabindex="-1"></div></div>
    <div class="candl-settings-footer"><button type="button" class="candl-button" data-settings-cancel>${escapeHtml(w.settingsCancel)}</button><button type="button" class="candl-button is-primary" data-settings-ok>${escapeHtml(w.settingsOk)}</button></div>`
  const tabs = body.querySelector<HTMLElement>('.candl-settings-tabs')!
  const panel = body.querySelector<HTMLElement>('.candl-settings-panel')!
  const search = body.querySelector<HTMLInputElement>('[data-settings-search]')!
  const state = (): SettingsState => settingsState(chrome)
  const set = (change: SettingsChange): void => applyChange(chart, change)
  const tabLabel = (id: string): string => (w as unknown as Record<string, string>)[id] ?? id
  const seriesTitle = (): string => {
    const type = chart.getStyles().candle.type
    return (w as unknown as Record<string, string>)[`chartType${type.charAt(0).toUpperCase()}${type.slice(1)}`] ?? w.settingsPriceSection
  }

  // ----- markup ---------------------------------------------------------------------------

  const swatch = (control: ColourControl, s: SettingsState): string => {
    const shown = control.get(s) ?? control.fallback(s)
    const line = control.width || control.dash
      ? `<span class="candl-swatch-line" style="border-top-width:${control.width ? control.width.get(s) : 1}px;border-top-style:${control.dash ? control.dash.get(s) : 'solid'};border-top-color:${escapeHtml(shown)}"></span>`
      : ''
    return `<button type="button" class="candl-swatch${line ? ' has-line' : ''}" data-colour="${control.id}" style="--swatch:${escapeHtml(shown)}" aria-haspopup="dialog" aria-label="${escapeHtml(`${control.label}: ${shown}`)}" title="${escapeHtml(shown.toUpperCase())}">${line}</button>`
  }
  const dropdown = (attribute: string, id: string, text: string, labelId: string): string =>
    `<button type="button" class="candl-dropdown" ${attribute}="${id}" aria-haspopup="menu" aria-labelledby="${labelId} ${labelId}-value"><span id="${labelId}-value">${escapeHtml(text)}</span>${icon('chevron-down')}</button>`
  const choiceMarkup = (choice: ChoiceControl, s: SettingsState, labelId: string): string => {
    const value = choice.get(s)
    return dropdown('data-choice', choice.id, choice.choices(s).find((entry) => entry.value === value)?.label ?? value, labelId)
  }
  const rowMarkup = (row: SettingsRow, s: SettingsState): string => {
    const labelId = `candl-setting-${row.id}`
    const open = `<div class="candl-settings-row${row.indent ? ' is-indented' : ''}" data-settings-row="${row.id}">`
    const swatches = (colours?: ColourControl[]): string => (colours ?? []).map((control) => swatch(control, s)).join('')
    const label = `<span class="candl-settings-label" id="${labelId}">${escapeHtml(row.label)}</span>`
    switch (row.kind) {
      case 'check':
        return `${open}<label class="candl-check"><input type="checkbox" data-toggle="${row.id}"${row.get(s) ? ' checked' : ''}><span id="${labelId}">${escapeHtml(row.label)}</span></label><div class="candl-settings-controls">${swatches(row.colours)}${row.choice ? choiceMarkup(row.choice, s, labelId) : ''}</div></div>`
      case 'colours':
        return `${open}${label}<div class="candl-settings-controls">${swatches(row.colours)}</div></div>`
      case 'choice':
        return `${open}${label}<div class="candl-settings-controls">${choiceMarkup(row.choice, s, labelId)}${swatches(row.colours)}</div></div>`
      case 'parts':
        return `${open}${label}<div class="candl-settings-controls">${dropdown('data-parts', row.id, partsSummary(row.parts, s, w.settingsHidden), labelId)}${swatches(row.colours)}</div></div>`
      case 'range':
        return `${open}${label}<div class="candl-settings-controls"><span class="candl-range"><input type="range" min="${row.min}" max="${row.max}" step="1" data-range="${row.id}" value="${row.get(s)}" aria-labelledby="${labelId}"><output>${row.get(s)}%</output></span></div></div>`
      case 'number':
        return `${open}<label class="candl-settings-label" for="${labelId}-input" id="${labelId}">${escapeHtml(row.label)}</label><div class="candl-settings-controls"><span class="candl-settings-number"><input type="number" class="candl-field" id="${labelId}-input" min="${row.min}" max="${row.max}" step="1" value="${row.get(s)}" data-number="${row.id}"><span>${escapeHtml(row.unit)}</span></span></div></div>`
      case 'text':
        return `${open}<label class="candl-settings-label" for="${labelId}-input" id="${labelId}">${escapeHtml(row.label)}</label><div class="candl-settings-controls"><input type="text" class="candl-field candl-settings-text" id="${labelId}-input" maxlength="${row.maxLength}" data-text="${row.id}" value="${escapeHtml(row.get(s))}" placeholder="${escapeHtml(row.placeholder)}"></div></div>`
    }
  }
  const sectionMarkup = (section: SettingsSection, rows: SettingsRow[], s: SettingsState, heading: string): string =>
    `<section class="candl-settings-section" data-settings-section="${section.id}"><h3 class="candl-settings-heading">${escapeHtml(heading)}</h3>${rows.map((row) => rowMarkup(row, s)).join('')}</section>`

  function renderPanel(): void {
    const s = state()
    const top = panel.scrollTop
    if (query.trim()) {
      const found = searchSettings(query, s, w)
      panel.removeAttribute('aria-labelledby')
      panel.setAttribute('aria-label', w.settingsFound)
      panel.innerHTML = found.length === 0
        ? `<p class="candl-settings-empty">${escapeHtml(w.settingsNone)}</p>`
        : found.map(({ tab, section, rows }) => sectionMarkup(section, rows, s, `${tabLabel(tab.label)} · ${section.id === 'series' ? seriesTitle() : section.title}`)).join('')
    } else {
      const tab = SETTINGS_TABS.find((entry) => entry.id === lastTab) ?? SETTINGS_TABS[0]
      panel.removeAttribute('aria-label')
      panel.setAttribute('aria-labelledby', `candl-settings-tab-${tab.id}`)
      panel.innerHTML = tab.sections(s, w).map((section) => {
        const rows = section.rows.filter((row) => !row.when || row.when(s))
        return rows.length > 0 ? sectionMarkup(section, rows, s, section.id === 'series' ? seriesTitle() : section.title) : ''
      }).join('')
    }
    panel.scrollTop = top
  }

  function render(focus?: string): void {
    tabs.innerHTML = SETTINGS_TABS.map((tab) => {
      const on = tab.id === lastTab
      return `<button type="button" role="tab" class="candl-settings-tab" id="candl-settings-tab-${tab.id}" aria-selected="${on}" tabindex="${on ? 0 : -1}" data-tab="${tab.id}"><svg viewBox="0 0 24 24" aria-hidden="true">${tab.icon}</svg><span>${escapeHtml(tabLabel(tab.label))}</span></button>`
    }).join('')
    tabs.classList.toggle('is-searching', query.trim() !== '')
    renderPanel()
    if (focus) element.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true })
  }

  /** After a change: everything as it is now, focus kept on the control used. */
  const refresh = (control: HTMLElement): void => {
    for (const attribute of ['data-toggle', 'data-colour', 'data-choice', 'data-parts', 'data-range', 'data-number', 'data-text', 'data-tab']) {
      const value = control.getAttribute(attribute)
      if (value !== null) return render(`[${attribute}="${CSS.escape(value)}"]`)
    }
    render()
  }
  const rowById = (id: string): SettingsRow | undefined => allRows(state(), w).find((entry) => entry.row.id === id)?.row
  const colourById = (id: string): ColourControl | undefined => {
    for (const { row } of allRows(state(), w)) {
      const found = ('colours' in row ? row.colours ?? [] : []).find((control) => control.id === id)
      if (found) return found
    }
    return undefined
  }
  /** A drop-down's list under its button; focus goes back to the button (as drawn again) when it closes, unless it opens again. */
  const menu = (entries: MenuEntry[], button: HTMLElement, label: string, selector: string, again = false): void => {
    const handle = openContextMenu(chrome.host.container, entries, button, {
      label,
      paint: (menuElement) => paint(menuElement, chrome.host.theme(), chrome.host.colors()),
      onClose: () => {
        if (!again) element.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true })
      },
    })
    signal.addEventListener('abort', () => handle.close())
    // A list opens on its current choice, as a drop-down does.
    chrome.host.container.querySelector<HTMLElement>('.candl-cmenu [aria-checked="true"]')?.focus({ preventScroll: true })
  }

  function openChoice(button: HTMLElement): void {
    const id = button.dataset.choice ?? ''
    const found = allRows(state(), w).map(({ row }) => ('choice' in row ? row.choice : undefined)).find((choice) => choice?.id === id)
    if (!found) return
    const s = state()
    const value = found.get(s)
    menu(found.choices(s).map((entry) => ({
      label: entry.label, radio: true, checked: entry.value === value,
      run: () => {
        set(found.set(entry.value))
        refresh(button)
      },
    })), button, found.label, `[data-choice="${CSS.escape(id)}"]`)
  }

  /** A drop-down of switches stays open while they're flipped: it opens again after each. */
  function openParts(button: HTMLElement): void {
    const row = rowById(button.dataset.parts ?? '')
    if (!row || row.kind !== 'parts') return
    const s = state()
    menu(row.parts.map((part) => ({
      label: part.label, checked: part.get(s),
      run: () => {
        set(part.set(!part.get(state())))
        refresh(button)
        const again = element.querySelector<HTMLElement>(`[data-parts="${CSS.escape(row.id)}"]`)
        if (again) openParts(again)
      },
    })), button, row.label, `[data-parts="${CSS.escape(row.id)}"]`, true)
  }

  function openColour(button: HTMLElement): void {
    const control = colourById(button.dataset.colour ?? '')
    if (!control) return
    colourOpen?.close()
    const s = state()
    const update = (): void => {
      const holder = document.createElement('div')
      holder.innerHTML = swatch(control, state())
      const fresh = holder.firstElementChild as HTMLElement
      const now = element.querySelector<HTMLElement>(`[data-colour="${CSS.escape(control.id)}"]`)
      if (!now) return
      for (const name of ['style', 'aria-label', 'title']) now.setAttribute(name, fresh.getAttribute(name) ?? '')
      now.innerHTML = fresh.innerHTML
    }
    colourOpen = openColourPopup({
      anchor: button,
      host: element,
      title: control.label,
      colour: control.get(s) ?? control.fallback(s),
      opacity: control.opacity,
      width: control.width ? { value: control.width.get(s), choices: [1, 2, 3, 4] } : undefined,
      dash: control.dash ? { value: control.dash.get(s), choices: DASHES } : undefined,
      onColour: (colour) => {
        set(control.set(colour))
        update()
      },
      onWidth: (width) => {
        if (control.width) set(control.width.set(width))
        update()
      },
      onDash: (dash) => {
        if (control.dash) set(control.dash.set(dash))
        update()
      },
      onClose: () => {
        colourOpen = null
      },
    })
  }

  function selectTab(id: TabId, focus = false): void {
    lastTab = id
    if (query) {
      query = ''
      search.value = ''
    }
    colourOpen?.close()
    render(focus ? `[data-tab="${id}"]` : undefined)
    panel.scrollTop = 0
  }

  // ----- events ------------------------------------------------------------------------------

  tabs.addEventListener('click', (event) => {
    const tab = (event.target as Element).closest<HTMLElement>('[data-tab]')
    if (tab) selectTab(tab.dataset.tab as TabId)
  }, { signal })
  tabs.addEventListener('keydown', (event) => {
    if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const index = SETTINGS_TABS.findIndex((tab) => tab.id === lastTab)
    const step = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : -1
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? SETTINGS_TABS.length - 1 : (index + step + SETTINGS_TABS.length) % SETTINGS_TABS.length
    selectTab(SETTINGS_TABS[next].id, true)
  }, { signal })
  panel.addEventListener('change', (event) => {
    const target = event.target as HTMLInputElement
    const row = rowById(target.dataset.toggle ?? target.dataset.number ?? '')
    if (row?.kind === 'check') {
      set(row.set(target.checked))
      refresh(target)
    } else if (row?.kind === 'number') {
      const value = Math.round(Number(target.value))
      if (target.value === '' || !Number.isFinite(value)) {
        target.value = String(row.get(state()))
        return
      }
      const kept = Math.max(row.min, Math.min(row.max, value))
      target.value = String(kept)
      set(row.set(kept))
    }
  }, { signal })
  panel.addEventListener('input', (event) => {
    const target = event.target as HTMLInputElement
    const row = rowById(target.dataset.range ?? target.dataset.text ?? '')
    if (row?.kind === 'range') {
      set(row.set(Number(target.value)))
      const shown = target.parentElement?.querySelector('output')
      if (shown) shown.textContent = `${target.value}%`
    } else if (row?.kind === 'text') set(row.set(target.value))
  }, { signal })
  panel.addEventListener('click', (event) => {
    const target = event.target as Element
    const colour = target.closest<HTMLElement>('[data-colour]')
    const choice = target.closest<HTMLElement>('[data-choice]')
    const parts = target.closest<HTMLElement>('[data-parts]')
    if (colour) openColour(colour)
    else if (choice) openChoice(choice)
    else if (parts) openParts(parts)
  }, { signal })
  search.addEventListener('input', () => {
    query = search.value
    tabs.classList.toggle('is-searching', query.trim() !== '')
    renderPanel()
  }, { signal })
  search.addEventListener('keydown', (event) => {
    // Escape clears the search first; a second one closes the window.
    if (event.key === 'Escape' && search.value) {
      event.preventDefault()
      event.stopPropagation()
      search.value = query = ''
      render()
    }
  }, { signal })
  body.querySelector('[data-settings-cancel]')!.addEventListener('click', () => {
    chart.setStyles(before.styles)
    chart.setLegend(before.legend)
    chart.setCrosshair(before.crosshair)
    dialog.close()
  }, { signal })
  body.querySelector('[data-settings-ok]')!.addEventListener('click', () => dialog.close(), { signal })
  render()
}
