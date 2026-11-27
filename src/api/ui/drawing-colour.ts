import { escapeHtml } from '../html'
import { toHexColour } from './hex'
import { icon } from './icons'
import { drawingWords } from './words-drawings'

/** What the drawings' palette edits: a colour (one of the drawing palette's, or any) and, for a line or a fill, its opacity. */
export interface PaletteOptions {
  /** The button it opens under, inside `container`. */
  anchor: HTMLElement
  container: HTMLElement
  /** Gives it the bars' look. */
  paint(element: HTMLElement): void
  colours: readonly string[]
  title: string
  colour: string
  /** 0 to 1; without it, no opacity slider. */
  opacity?: number
  onColour(colour: string): void
  onOpacity?(opacity: number): void
  /** It closed: by Done, Escape or a press outside. */
  onClose?(): void
}

const same = (a: string, b: string): boolean => (toHexColour(a) ?? a).toLowerCase() === (toHexColour(b) ?? b).toLowerCase()

/**
 * The drawings' palette, candl.live's: its 40 colours and, for a line or a fill, an opacity slider;
 * every pick applies at once. Done, Escape or a press outside close it.
 */
export function openPalette(options: PaletteOptions): { element: HTMLElement; close(): void } {
  const w = drawingWords()
  const abort = new AbortController()
  const { signal } = abort
  const element = document.createElement('div')
  element.className = 'candl-dcolour'
  options.paint(element)
  element.setAttribute('role', 'dialog')
  element.setAttribute('aria-label', options.title)
  const opacity = options.opacity === undefined ? null : Math.round(options.opacity * 100)
  element.innerHTML = `<div class="candl-dcolour-head"><span>${escapeHtml(options.title)}</span><button type="button" class="candl-icon-button" data-close aria-label="${escapeHtml(w.floatCloseColour)}">${icon('close')}</button></div>`
    + `<div class="candl-dcolour-grid" role="listbox" aria-label="${escapeHtml(w.floatColours)}">${options.colours.map((entry) => `<button type="button" role="option" aria-selected="${same(entry, options.colour)}" data-colour="${escapeHtml(entry)}" style="--swatch:${escapeHtml(entry)}" aria-label="${(toHexColour(entry) ?? entry).toUpperCase()}"></button>`).join('')}</div>`
    + (opacity === null ? '' : `<div class="candl-dcolour-opacity"><input type="range" min="0" max="100" step="1" value="${opacity}" aria-label="${escapeHtml(w.floatOpacity)}"><div><span>${escapeHtml(w.floatOpacity)}</span><span data-value>${opacity}%</span></div></div>`)
    + `<div class="candl-dcolour-done"><button type="button" class="candl-button is-primary" data-close>${escapeHtml(w.floatDone)}</button></div>`
  options.container.appendChild(element)
  const at = options.anchor.getBoundingClientRect()
  const box = options.container.getBoundingClientRect()
  let left = at.left
  let top = at.bottom + 8
  if (left + element.offsetWidth > box.right - 8) left = box.right - element.offsetWidth - 8
  if (top + element.offsetHeight > box.bottom - 8) top = at.top - element.offsetHeight - 8
  element.style.left = `${Math.max(box.left + 8, left)}px`
  element.style.top = `${Math.max(box.top + 8, top)}px`

  const close = (): void => {
    if (signal.aborted) return
    abort.abort()
    element.remove()
    options.onClose?.()
  }
  for (const type of ['pointerdown', 'wheel', 'contextmenu'] as const) element.addEventListener(type, (event) => event.stopPropagation(), { signal })
  element.addEventListener('click', (event) => {
    const target = event.target as Element
    if (target.closest('[data-close]')) {
      close()
      options.anchor.focus({ preventScroll: true })
      return
    }
    const choice = target.closest<HTMLElement>('[data-colour]')
    if (!choice) return
    const colour = choice.dataset.colour ?? ''
    element.querySelectorAll<HTMLElement>('[data-colour]').forEach((button) => button.setAttribute('aria-selected', String(button === choice)))
    options.onColour(colour)
  }, { signal })
  const slider = element.querySelector<HTMLInputElement>('input[type="range"]')
  slider?.addEventListener('input', () => {
    const shown = element.querySelector<HTMLElement>('[data-value]')
    if (shown) shown.textContent = `${slider.value}%`
    options.onOpacity?.(Number(slider.value) / 100)
  }, { signal })
  // Escape and a press outside close the palette, not what it sits in.
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    event.preventDefault()
    close()
    options.anchor.focus({ preventScroll: true })
  }, { capture: true, signal })
  document.addEventListener('pointerdown', (event) => {
    if (event.target instanceof Node && (element.contains(event.target) || options.anchor.contains(event.target))) return
    close()
  }, { capture: true, signal })
  element.querySelector<HTMLElement>('[aria-selected="true"], [data-colour]')?.focus({ preventScroll: true })
  return { element, close }
}
