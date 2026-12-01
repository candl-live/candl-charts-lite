// What the chart says in place of candles when it has nothing to show: no adapters (and no data
// loader), no market picked, or a provider that needs a login. Plain elements with inline styles
// (a page's Content-Security-Policy needs nothing extra), over the chart but not in the way of it:
// only its button takes presses.
import type { ChartTheme } from './types'

export interface EmptyView {
  title: string
  text: string
  action?: { label: string; run: () => void }
}

// z-index 6: under the bars (7), popups (21), dialogs (60) and menus (1100+).
const shown = new WeakMap<HTMLElement, HTMLDivElement>()

/** Shows `view` over the chart's box `host` (one at a time), or takes it away with null. */
export function setEmpty(host: HTMLElement, theme: ChartTheme, view: EmptyView | null): void {
  let box = shown.get(host)
  if (!view) {
    box?.remove()
    shown.delete(host)
    return
  }
  if (!box) {
    box = document.createElement('div')
    box.className = 'candl-empty'
    box.setAttribute('role', 'status')
    box.style.cssText = 'position:absolute;inset:0;z-index:6;display:grid;place-content:center;justify-items:center;gap:8px;padding:24px;text-align:center;pointer-events:none;font:14px/1.4 system-ui,sans-serif'
    host.appendChild(box)
    shown.set(host, box)
  }
  const dark = theme === 'dark'
  box.style.color = dark ? '#a3a3a3' : '#52525b'
  const title = document.createElement('strong')
  title.textContent = view.title
  title.style.cssText = `font-size:16px;font-weight:600;color:${dark ? '#f5f5f5' : '#18181b'}`
  const text = document.createElement('span')
  text.textContent = view.text
  text.style.maxWidth = '360px'
  box.replaceChildren(title, text)
  if (view.action) {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = view.action.label
    button.style.cssText = 'pointer-events:auto;margin-top:4px;height:32px;padding:0 14px;border:0;border-radius:4px;background:#5b5bd6;color:#fff;font:inherit;font-weight:500;cursor:pointer'
    button.addEventListener('click', view.action.run)
    box.appendChild(button)
  }
}
