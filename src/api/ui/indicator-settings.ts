// An indicator's settings, candl.live's: Inputs, Style and Visibility tabs; Defaults ▸ Reset
// settings; Cancel and Ok. Every change shows on the chart at once, made with updateIndicator or
// setIndicatorVisible; Cancel (and ×, and Escape) puts back what it opened with.
import type { ChartChrome } from '../chrome'
import type { ChartIndicator } from '../chart'
import { ensureStyleElement, escapeHtml } from '../html'
import { resolveIndicator } from '../indicators'
import { openColourPopup } from './colour'
import { openDialog } from './dialog'
import { icon } from './icons'
import {
  cancelChanges, colourChange, colourRows, inputChange, inputRows, openedWith, resetChange, type ColourRow, type InputRow, type InputSpec, type Opened,
} from './indicator-settings-model'
import { openContextMenu } from './menu'
import { paint } from '../ui-tokens'
import { filled, indicatorWords as words } from './words-indicators'

// 440 wide on the panel's own ground, 16 in, a 16 px gap; rows 40 high with 32 px fields 172 wide.
const STYLE = `
.candl-modal:has(> .candl-isettings) { grid-template-rows: minmax(0, 1fr); background: transparent; backdrop-filter: none; }
.candl-isettings { width: min(440px, 100%); max-height: min(560px, 100%); gap: 16px; background: var(--cb-surface); border: 1px solid var(--cb-border); }
.candl-isettings .candl-window-head { margin-bottom: 0; align-items: flex-start; }
.candl-isettings-name { display: grid; gap: 2px; }
.candl-isettings-name span { color: var(--cb-hint); font-size: 11px; font-weight: 500; letter-spacing: 0.06em; text-transform: uppercase; }
.candl-isettings .candl-window-body { min-height: 0; display: flex; flex-direction: column; gap: 16px; }
.candl-isettings-tabs { flex: none; display: flex; gap: 16px; border-bottom: 1px solid var(--cb-border); }
.candl-isettings .candl-isettings-tabs button { height: 32px; padding: 0 2px; border: 0; border-bottom: 2px solid transparent; margin-bottom: -1px; background: transparent; color: var(--cb-muted); font-size: 13px; cursor: pointer; }
.candl-isettings .candl-isettings-tabs button[aria-selected="true"] { color: var(--cb-fg); font-weight: 500; border-bottom-color: var(--cb-fg); }
.candl-isettings-body { min-height: 120px; overflow-y: auto; display: grid; align-content: start; gap: 8px; scrollbar-width: thin; }
.candl-isettings-field { min-height: 40px; padding: 4px 4px 4px 12px; display: grid; grid-template-columns: minmax(0, 1fr) 172px; align-items: center; gap: 12px; border-radius: 4px; color: var(--cb-fg); font-size: 14px; }
.candl-isettings-field > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.candl-isettings-field.is-choice { grid-template-columns: minmax(0, 1fr) minmax(172px, max-content); }
.candl-isettings-value { display: grid; min-width: 0; }
.candl-isettings-value > span, .candl-isettings-value::after { grid-area: 1 / 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.candl-isettings-value::after { content: attr(data-longest); visibility: hidden; }
.candl-isettings .candl-isettings-input { height: 32px; min-height: 32px; width: 100%; padding: 0 10px; display: flex; align-items: center; justify-content: space-between; gap: 6px; border: 1px solid var(--cb-border); border-radius: 4px; background: var(--cb-field); color: var(--cb-fg); font: inherit; font-size: 14px; text-align: left; }
.candl-isettings .candl-isettings-input:focus-visible { outline: none; border-color: var(--cb-ring); }
.candl-isettings-input svg { width: 16px; height: 16px; flex: none; }
.candl-isettings-row { min-height: 40px; display: flex; align-items: center; justify-content: space-between; gap: 10px; color: var(--cb-fg); font-size: 14px; }
.candl-isettings-note { margin: 4px 2px; color: var(--cb-hint); font-size: 13px; }
.candl-isettings-actions { flex: none; display: flex; align-items: center; gap: 12px; }
.candl-isettings-actions > span { flex: 1; }
.candl-isettings .candl-isettings-actions .candl-button svg { width: 16px; height: 16px; }
`

const TABS = ['inputs', 'style', 'visibility'] as const
type Tab = (typeof TABS)[number]
/** The tab the settings open on: the one last used. */
let lastTab: Tab = 'inputs'

/** Opens indicator `id`'s settings on the chart; nothing when it has no such indicator. */
export function openIndicatorSettings(chrome: ChartChrome, id: string): void {
  const { host } = chrome
  const { chart } = host
  const find = (): ChartIndicator | undefined => chart.getIndicators().find((indicator) => indicator.id === id)
  const first = find()
  if (!first) return
  ensureStyleElement('candl-charts-indicator-settings', STYLE)
  const definitionId = resolveIndicator(first.name)?.id ?? ''
  // The script's own description (labels, limits, choices), once it is in.
  const script = (): { label: string; shortLabel: string; params: readonly InputSpec[] } | null => host.indicators.definitionOf(definitionId) ?? null
  const lines = (): ColourRow[] | null => {
    const parts = host.indicators.styleParts(id)
    const now = find()
    return parts && now ? colourRows(parts.outputs.map((output) => ({ name: output.name, color: output.color, style: output.style })), now, script()?.shortLabel ?? first.name) : null
  }
  const w = words()
  let tab: Tab = lastTab
  let opened: Opened = openedWith(first, lines() ?? [])
  let colourHeld = lines() !== null
  let colour: { close(refocus?: boolean): void } | null = null
  let finished = false
  const dialog = openDialog(chrome, {
    title: script()?.label ?? first.name,
    className: 'candl-isettings',
    cancel: () => cancel(),
    closed: () => {
      finished = true
      colour?.close()
    },
  })
  const { element, body, signal } = dialog
  const ids = element.getAttribute('aria-labelledby') ?? 'candl-isettings'
  // Its short name over its full one, as candl.live writes them.
  const strong = element.querySelector('.candl-window-head strong') as HTMLElement
  const name = document.createElement('div')
  name.className = 'candl-isettings-name'
  name.innerHTML = `<span>${escapeHtml(first.name)}</span>`
  strong.replaceWith(name)
  name.appendChild(strong)
  body.innerHTML = `<div class="candl-isettings-tabs" role="tablist" aria-label="${escapeHtml(`${first.name} ${w.inputsOpen}`)}">`
    + TABS.map((entry) => `<button type="button" role="tab" id="${ids}-${entry}" data-tab="${entry}">${escapeHtml(tabName(entry))}</button>`).join('')
    + '</div><div class="candl-isettings-body" role="tabpanel"></div>'
    + `<div class="candl-isettings-actions"><button type="button" class="candl-button" data-defaults aria-haspopup="menu">${escapeHtml(w.inputsDefaults)}${icon('chevron-down')}</button><span></span>`
    + `<button type="button" class="candl-button" data-cancel>${escapeHtml(w.inputsCancel)}</button><button type="button" class="candl-button is-primary" data-ok>${escapeHtml(w.inputsOk)}</button></div>`
  const panel = body.querySelector('.candl-isettings-body') as HTMLElement
  ;(element.querySelector('[data-dialog-close]') as HTMLElement).setAttribute('aria-label', w.inputsClose)

  function tabName(entry: Tab): string {
    return entry === 'inputs' ? w.inputsTabInputs : entry === 'style' ? w.inputsTabStyle : w.inputsTabVisibility
  }

  function rows(): InputRow[] {
    const now = find()
    return now ? inputRows(now, script()?.params ?? null) : []
  }

  function render(focus?: string): void {
    if (finished) return
    const now = find()
    if (!now) {
      dialog.close()
      return
    }
    // The colours it first showed, once its lines are in (Cancel puts them back).
    if (!colourHeld) {
      const drawn = lines()
      if (drawn) {
        opened = { ...opened, colours: openedWith(now, drawn).colours }
        colourHeld = true
      }
    }
    for (const button of body.querySelectorAll<HTMLElement>('[data-tab]')) {
      const on = button.dataset.tab === tab
      button.setAttribute('aria-selected', String(on))
      button.tabIndex = on ? 0 : -1
      button.toggleAttribute('data-autofocus', on)
    }
    panel.setAttribute('aria-labelledby', `${ids}-${tab}`)
    if (tab === 'inputs') {
      const list = rows()
      panel.innerHTML = list.length === 0 ? `<p class="candl-isettings-note">${escapeHtml(w.inputsNone)}</p>` : list.map((row) => {
        const key = escapeHtml(row.key)
        if (row.options) {
          const chosen = row.options.find((option) => option.value === row.value)?.label ?? String(row.value)
          // The box is as wide as its longest choice (an unseen copy of it, in the same place), so none is cut.
          const longest = row.options.reduce((most, option) => (option.label.length > most.length ? option.label : most), '')
          return `<div class="candl-isettings-field is-choice"><span id="${ids}-${key}">${escapeHtml(row.label)}</span><button type="button" class="candl-isettings-input" data-choice="${key}" aria-haspopup="menu" aria-labelledby="${ids}-${key} ${ids}-${key}-value"><span class="candl-isettings-value" data-longest="${escapeHtml(longest)}"><span id="${ids}-${key}-value">${escapeHtml(chosen)}</span></span>${icon('chevron-down')}</button></div>`
        }
        const limits = `${row.min !== undefined ? ` min="${row.min}"` : ''}${row.max !== undefined ? ` max="${row.max}"` : ''} step="${row.step ?? 'any'}"`
        return `<label class="candl-isettings-field"><span>${escapeHtml(row.label)}</span><input type="number" inputmode="decimal" class="candl-isettings-input" data-input="${key}" value="${row.value}"${limits}></label>`
      }).join('')
    } else if (tab === 'style') {
      const drawn = lines()
      panel.innerHTML = drawn === null ? `<p class="candl-isettings-note">${escapeHtml(w.inputsWait)}</p>`
        : drawn.length === 0 ? `<p class="candl-isettings-note">${escapeHtml(w.inputsNothing)}</p>`
          : drawn.map((row) => `<div class="candl-isettings-row"><span>${escapeHtml(row.title)}</span><button type="button" class="candl-swatch" data-line="${escapeHtml(row.line)}" style="--swatch:${escapeHtml(row.colour)}" aria-haspopup="dialog" aria-label="${escapeHtml(filled(w.inputsColour, { name: row.title }))}" title="${escapeHtml(row.colour.toUpperCase())}"></button></div>`).join('')
      // Its lines come with its first run: look again until they're in.
      if (drawn === null) window.setTimeout(() => { if (!signal.aborted && tab === 'style') render() }, 250)
    } else {
      panel.innerHTML = `<label class="candl-check"><input type="checkbox" data-visible${now.visible ? ' checked' : ''}><span>${escapeHtml(w.inputsShown)}</span></label>`
    }
    if (focus) panel.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true })
  }

  function cancel(): void {
    const now = find()
    if (!now) return
    const { update, visible } = cancelChanges(opened, now)
    if (update) chart.updateIndicator(id, update)
    if (visible !== null) chart.setIndicatorVisible(id, visible)
  }

  function setTab(next: Tab, focus: boolean): void {
    tab = lastTab = next
    colour?.close()
    render()
    if (focus) body.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus()
  }

  const paintMenu = (menu: HTMLElement): void => paint(menu, host.theme(), host.colors())
  body.addEventListener('click', (event) => {
    const target = event.target as Element
    const tabButton = target.closest<HTMLElement>('[data-tab]')
    if (tabButton) {
      setTab(tabButton.dataset.tab as Tab, false)
      return
    }
    if (target.closest('[data-cancel]')) {
      cancel()
      dialog.close()
      return
    }
    if (target.closest('[data-ok]')) {
      dialog.close()
      return
    }
    const defaults = target.closest<HTMLElement>('[data-defaults]')
    if (defaults) {
      const reset = resetChange(rows(), script()?.params ?? null)
      openContextMenu(host.container, [{
        label: w.inputsReset,
        disabled: reset === null,
        run: () => {
          if (reset) chart.updateIndicator(id, reset)
          render()
        },
      }], defaults, { label: w.inputsDefaults, paint: paintMenu })
      return
    }
    const choice = target.closest<HTMLElement>('[data-choice]')
    const row = choice ? rows().find((entry) => entry.key === choice.dataset.choice) : undefined
    if (choice && row?.options) {
      openContextMenu(host.container, row.options.map((option) => ({
        label: option.label,
        radio: true,
        checked: option.value === row.value,
        run: () => {
          const change = inputChange(row, option.value)
          if (change) chart.updateIndicator(id, change)
          render(`[data-choice="${CSS.escape(row.key)}"]`)
        },
      })), choice, { label: row.label, paint: paintMenu })
      return
    }
    const swatch = target.closest<HTMLElement>('[data-line]')
    const line = swatch ? lines()?.find((entry) => entry.line === swatch.dataset.line) : undefined
    if (swatch && line) {
      colour?.close()
      colour = openColourPopup({
        anchor: swatch,
        host: element,
        title: filled(w.inputsColour, { name: line.title }),
        colour: line.colour,
        onColour: (picked) => {
          // Default: the colour it opened with.
          chart.updateIndicator(id, colourChange(line.line, picked ?? opened.colours[line.line] ?? line.colour))
          const shown = lines()?.find((entry) => entry.line === line.line)?.colour
          if (shown) {
            swatch.style.setProperty('--swatch', shown)
            swatch.title = shown.toUpperCase()
          }
        },
        onClose: () => {
          colour = null
        },
      })
    }
  }, { signal })
  body.addEventListener('change', (event) => {
    const target = event.target as HTMLInputElement
    if (target.matches('[data-visible]')) {
      chart.setIndicatorVisible(id, target.checked)
      return
    }
    const row = rows().find((entry) => entry.key === target.dataset.input)
    if (!row) return
    const change = inputChange(row, target.value)
    if (change) chart.updateIndicator(id, change)
    // What was typed and not taken is put back; a number past its limits shows the one taken.
    target.value = String(rows().find((entry) => entry.key === row.key)?.value ?? row.value)
  }, { signal })
  body.addEventListener('keydown', (event) => {
    const target = event.target as HTMLElement
    if (target.matches('[role="tab"]') && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
      event.preventDefault()
      const at = TABS.indexOf(tab)
      setTab(TABS[(at + (event.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length], true)
    } else if (event.key === 'Enter' && target.matches('[data-input]')) {
      // Enter takes the number, as leaving the field does.
      target.dispatchEvent(new Event('change', { bubbles: true }))
    }
  }, { signal })
  // An indicator removed while its settings are open takes them with it; a change made elsewhere shows here.
  const off = chart.on('indicatorChange', (event) => {
    if (event.id !== id) return
    if (event.type === 'remove') dialog.close()
    else if (!(document.activeElement instanceof HTMLInputElement && body.contains(document.activeElement))) render()
  })
  signal.addEventListener('abort', off)
  render()
}
