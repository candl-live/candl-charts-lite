import type { ChartChrome } from '../chrome'
import { escapeHtml } from '../html'
import { paint } from '../ui-tokens'
import { icon } from './icons'
import { ensureKitStyle } from './style'
import { ui } from './words'

/** An open window: its parts, and how it goes. */
export interface Dialog {
  /** The window itself (role dialog). */
  element: HTMLElement
  /** Where its contents go, under the title. */
  body: HTMLElement
  /** Aborts with the window: listeners added with it go too. */
  signal: AbortSignal
  /** Close it, keeping what was changed. */
  close(): void
}

export interface DialogOptions {
  title: string
  /** A class for the window (its width and parts). */
  className: string
  /** Escape, × or a press on the backdrop: put back what was changed, then close. */
  cancel?(): void
  /** It closed, by any way. */
  closed?(): void
}

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea, [tabindex]:not([tabindex="-1"])'
const open = new WeakMap<ChartChrome, Dialog>()

/**
 * A window over the chart, candl.live's: on a dimmed backdrop over the chart (not the page), its
 * title and × at the top. Focus goes into it and stays there (Tab goes round); Escape, × and a
 * press on the backdrop cancel; focus goes back where it was when it closes. One per chart.
 */
export function openDialog(chrome: ChartChrome, options: DialogOptions): Dialog {
  open.get(chrome)?.close()
  ensureKitStyle()
  const { host } = chrome
  const before = document.activeElement as HTMLElement | null
  const abort = new AbortController()
  const { signal } = abort
  const modal = document.createElement('div')
  modal.className = 'candl-modal'
  paint(modal, host.theme(), host.colors())
  const id = `candl-dialog-${Math.random().toString(36).slice(2, 8)}`
  modal.innerHTML = `<div class="candl-window ${options.className}" role="dialog" aria-modal="true" aria-labelledby="${id}"><div class="candl-window-head"><strong id="${id}">${escapeHtml(options.title)}</strong><button type="button" class="candl-icon-button" data-dialog-close aria-label="${escapeHtml(ui().settingsClose)}">${icon('close')}</button></div><div class="candl-window-body"></div></div>`
  const element = modal.firstElementChild as HTMLElement
  const body = element.querySelector<HTMLElement>('.candl-window-body')!
  host.container.appendChild(modal)
  const close = (): void => {
    if (signal.aborted) return
    abort.abort()
    modal.remove()
    open.delete(chrome)
    chrome.closers.delete(close)
    options.closed?.()
    if (before && document.contains(before)) before.focus({ preventScroll: true })
  }
  const cancel = (): void => {
    options.cancel?.()
    close()
  }
  const dialog: Dialog = { element, body, signal, close }
  open.set(chrome, dialog)
  chrome.closers.add(close)
  element.querySelector('[data-dialog-close]')!.addEventListener('click', cancel, { signal })
  // Its presses, wheel and keys are its own, not the chart's.
  for (const type of ['pointerdown', 'wheel', 'click', 'contextmenu'] as const) modal.addEventListener(type, (event) => event.stopPropagation(), { signal })
  modal.addEventListener('pointerdown', (event) => {
    if (event.target === modal) cancel()
  }, { signal })
  modal.addEventListener('keydown', (event) => {
    event.stopPropagation()
    if (event.key === 'Escape' && !event.defaultPrevented) {
      event.preventDefault()
      cancel()
    } else if (event.key === 'Tab') {
      const stops = [...element.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((stop) => stop.offsetParent !== null)
      if (stops.length === 0) return
      const first = stops[0]
      const last = stops[stops.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
  }, { signal })
  requestAnimationFrame(() => {
    if (signal.aborted) return
    const first = element.querySelector<HTMLElement>('[data-autofocus]') ?? element.querySelector<HTMLElement>(FOCUSABLE)
    first?.focus({ preventScroll: true })
  })
  return dialog
}
