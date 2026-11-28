// An indicator's code, read-only (the legend row's { }): a built-in's script, a script of the page's own, or the
// function a custom indicator was made from, in a window like the other dialogs, with a Copy button. The code is the
// one the chart already holds: opening it fetches nothing.
import type { ChartChrome } from '../chrome'
import { ensureStyleElement, escapeHtml } from '../html'
import { indicatorSource } from '../../indicators/indicator-layer/legend'
import { openDialog } from './dialog'
import { icon } from './icons'
import { indicatorWords as words } from './words-indicators'

const STYLE = `
.candl-isource { width: min(640px, 100%); max-height: min(620px, 100%); gap: 12px; background: var(--cb-surface); border: 1px solid var(--cb-border); }
.candl-isource .candl-window-head { margin-bottom: 0; align-items: flex-start; }
.candl-isource-name { display: grid; gap: 2px; }
.candl-isource-name span { color: var(--cb-hint); font-size: 11px; font-weight: 500; letter-spacing: 0.06em; text-transform: uppercase; }
.candl-isource .candl-window-body { min-height: 0; display: flex; flex-direction: column; gap: 12px; }
.candl-isource-code { flex: 1 1 auto; min-height: 120px; margin: 0; padding: 12px; overflow: auto; border: 1px solid var(--cb-border); border-radius: 4px; background: var(--cb-field); color: var(--cb-fg); font: 12px/1.55 ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace; white-space: pre; tab-size: 2; user-select: text; -webkit-user-select: text; scrollbar-width: thin; }
.candl-isource-code:focus-visible { outline: none; border-color: var(--cb-ring); }
.candl-isource-note { margin: 4px 2px; color: var(--cb-hint); font-size: 13px; }
.candl-isource-actions { flex: none; display: flex; justify-content: flex-end; }
.candl-isource-actions .candl-button svg { width: 16px; height: 16px; }
`

/** Writes `text` to the clipboard; where the page may not, through a selected text box. */
async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none'
    document.body.appendChild(area)
    area.select()
    const done = document.execCommand('copy')
    area.remove()
    return done
  }
}

/** Opens indicator `id`'s code on the chart; nothing when the chart has no such indicator. */
export function openIndicatorSource(chrome: ChartChrome, id: string): void {
  const { indicators } = chrome.host
  const computed = indicators.results.get(id)
  const instance = indicators.instances.find((entry) => entry.uid === id)
  if (!computed && !instance) return
  ensureStyleElement('candl-charts-indicator-source', STYLE)
  const definition = computed?.definition ?? (instance ? indicators.definitionOf(instance.id) : undefined)
  const source = indicatorSource(definition)
  const w = words()
  const dialog = openDialog(chrome, { title: definition?.label ?? computed?.label ?? id, className: 'candl-isource' })
  const { element, body, signal } = dialog
  // Its short name over its full one, as the settings write them.
  const strong = element.querySelector('.candl-window-head strong') as HTMLElement
  const name = document.createElement('div')
  name.className = 'candl-isource-name'
  name.innerHTML = `<span>${escapeHtml(w.sourceHeading)}</span>`
  strong.replaceWith(name)
  name.appendChild(strong)
  ;(element.querySelector('[data-dialog-close]') as HTMLElement).setAttribute('aria-label', w.sourceClose)
  if (source === null) {
    body.innerHTML = `<p class="candl-isource-note">${escapeHtml(w.sourceNone)}</p>`
    return
  }
  body.innerHTML = `<pre class="candl-isource-code" tabindex="0" aria-label="${escapeHtml(w.sourceHeading)}"></pre>`
    + `<div class="candl-isource-actions"><button type="button" class="candl-button is-primary" data-copy data-autofocus>${icon('copy')}<span>${escapeHtml(w.sourceCopy)}</span></button></div>`
  ;(body.querySelector('.candl-isource-code') as HTMLElement).textContent = source
  const button = body.querySelector<HTMLButtonElement>('[data-copy]')!
  const label = button.querySelector('span')!
  let reset = 0
  button.addEventListener('click', () => {
    void copy(source).then((done) => {
      if (!done || signal.aborted) return
      label.textContent = w.sourceCopied
      clearTimeout(reset)
      reset = window.setTimeout(() => {
        label.textContent = w.sourceCopy
      }, 1500)
    })
  }, { signal })
  signal.addEventListener('abort', () => clearTimeout(reset))
}
