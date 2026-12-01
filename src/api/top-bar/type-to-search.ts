// Typing on a chart opens its symbol search with what was typed, as on candl.live: a letter or a digit, with no
// Ctrl, Cmd or Alt, while the chart (or the page, when nothing else has the focus) has it, and not while text is
// being typed somewhere or a dialog is open. Keys typed while the search's chunk is on its way go in its box too.
// In a workspace it is the active chart's; with several charts of their own on a page, the last one pressed.
import type { ChartChrome } from '../chrome'

/** The chart of its own a key typed on the page goes to: the last one pressed or focused, else the first made. */
let lastUsed: ChartChrome | null = null

/** Watch the keys; `open(take)` opens the search, `take()` giving what was typed by then. Returns the stop. */
export function watchTyping(chrome: ChartChrome, open: (take: () => string) => void): () => void {
  let typed: string | null = null
  lastUsed ??= chrome
  const used = (): void => {
    lastUsed = chrome
  }
  const key = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.isComposing || !/^[a-zA-Z0-9]$/.test(event.key)) return
    if (typed !== null) {
      event.preventDefault()
      typed += event.key
      return
    }
    // A dialog on the screen keeps its keys (one kept hidden for later doesn't count).
    if (chrome.host.disposed() || [...document.querySelectorAll('[aria-modal="true"]')].some((open) => open.getClientRects().length > 0)) return
    const target = event.target
    if (target instanceof Element && target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="menu"], [role="dialog"]')) return
    const frame = chrome.host.frame
    const on = target instanceof Node && (chrome.host.chart.container.contains(target) || chrome.host.container.contains(target))
    const page = target === document.body || target === document.documentElement
    if (!on && !(page && (frame ? !frame.layer.hidden : lastUsed === chrome))) return
    event.preventDefault()
    typed = event.key
    open(() => {
      const seed = typed ?? ''
      typed = null
      return seed
    })
  }
  const container = chrome.host.chart.container
  document.addEventListener('keydown', key)
  container.addEventListener('pointerdown', used, true)
  container.addEventListener('focusin', used)
  return () => {
    document.removeEventListener('keydown', key)
    container.removeEventListener('pointerdown', used, true)
    container.removeEventListener('focusin', used)
    if (lastUsed === chrome) lastUsed = null
  }
}
