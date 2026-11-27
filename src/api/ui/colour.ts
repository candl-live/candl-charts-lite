/**
 * The palette a settings swatch opens, candl.live's: its 40 colours, a hex
 * field and Default, and for a fill its opacity, for a line its thickness and
 * style. Every pick applies at once; Escape, Done or a press outside close it,
 * and leave the dialog it sits in open.
 */
import { PALETTE } from '../../drawings/palette'
import { opacityOf, withOpacity } from '../../indicators/style'
import { escapeHtml } from '../html'
import { toHexColour } from './hex'
import { icon } from './icons'
import { ui } from './words'

export type LineDash = 'solid' | 'dashed' | 'dotted'

export interface ColourPopupOptions {
  /** The swatch it opens beside. */
  anchor: HTMLElement
  /** Where it goes: inside the dialog, so a press on it is a press inside the dialog. */
  host: HTMLElement
  title: string
  /** The colour shown now (the setting's, or the theme's while it's unset). */
  colour: string
  opacity?: boolean
  width?: { value: number; choices: readonly number[] }
  dash?: { value: LineDash; choices: readonly LineDash[] }
  /** A colour picked or typed; null: Default (the theme's own). */
  onColour(colour: string | null): void
  onWidth?(width: number): void
  onDash?(dash: LineDash): void
  /** It closed; `refocus`: by Escape or Done, so focus goes back to the swatch. */
  onClose?(refocus: boolean): void
}

const HEX = /^#?[0-9a-f]{6}$/i

const sameColour = (a: string, b: string): boolean => (toHexColour(a) ?? a).toLowerCase() === (toHexColour(b) ?? b).toLowerCase()

export function openColourPopup(options: ColourPopupOptions): { element: HTMLElement; close(refocus?: boolean): void } {
  const { anchor, host } = options
  let opacity = options.opacity ? Math.round(opacityOf(options.colour) * 100) : 100
  let colour = options.colour
  const w = ui()
  const dashName = { solid: w.settingsSolidLine, dashed: w.settingsDashed, dotted: w.settingsDotted }
  const element = document.createElement('div')
  element.className = 'candl-colour'
  element.setAttribute('role', 'dialog')
  element.setAttribute('aria-label', options.title)
  const hexOf = (value: string): string => toHexColour(value)?.toUpperCase() ?? ''
  const widthChoices = options.width
    ? `<div class="candl-colour-choices" role="group" aria-label="${escapeHtml(w.settingsThickness)}">${options.width.choices.map((width) => `<button type="button" class="${width === options.width?.value ? 'is-on' : ''}" aria-pressed="${width === options.width?.value}" data-colour-width="${width}" aria-label="${width} px"><span style="border-top-width:${width}px"></span></button>`).join('')}</div>`
    : ''
  const dashChoices = options.dash
    ? `<div class="candl-colour-choices" role="group" aria-label="${escapeHtml(w.settingsLineStyle)}">${options.dash.choices.map((dash) => `<button type="button" class="${dash === options.dash?.value ? 'is-on' : ''}" aria-pressed="${dash === options.dash?.value}" data-colour-dash="${dash}" aria-label="${escapeHtml(dashName[dash])}"><span style="border-top-style:${dash}"></span></button>`).join('')}</div>`
    : ''
  element.innerHTML = `
    <div class="candl-colour-head"><span></span><button type="button" class="candl-icon-button" data-close-colour aria-label="${escapeHtml(w.settingsCloseColour)}">${icon('close')}</button></div>
    <div class="candl-colour-grid" role="listbox" aria-label="${escapeHtml(w.settingsColours)}">${PALETTE.map((entry) => `<button type="button" class="${sameColour(entry, colour) ? 'is-current' : ''}" role="option" aria-selected="${sameColour(entry, colour)}" data-colour-choice="${entry}" style="--swatch:${entry}" aria-label="${(toHexColour(entry) ?? entry).toUpperCase()}"></button>`).join('')}</div>
    ${options.opacity ? `<div class="candl-colour-opacity"><input type="range" min="0" max="100" step="1" value="${opacity}" aria-label="${escapeHtml(w.settingsOpacity)}" data-colour-opacity /><div><span>${escapeHtml(w.settingsOpacity)}</span><span data-colour-value>${opacity}%</span></div></div>` : ''}
    ${widthChoices}
    ${dashChoices}
    <div class="candl-colour-row"><input type="text" data-colour-hex maxlength="7" spellcheck="false" autocomplete="off" placeholder="#RRGGBB" aria-label="${escapeHtml(w.settingsHex)}" value="${hexOf(colour)}"><button type="button" data-colour-default>${escapeHtml(w.settingsDefault)}</button></div>
    <div class="candl-colour-done"><button type="button" class="candl-button is-primary" data-close-colour>${escapeHtml(w.settingsDone)}</button></div>`
  element.querySelector('.candl-colour-head > span')!.textContent = options.title
  host.appendChild(element)
  // Beside the swatch, inside the window.
  const at = anchor.getBoundingClientRect()
  let left = at.left
  let top = at.bottom + 6
  if (left + element.offsetWidth > window.innerWidth - 8) left = window.innerWidth - element.offsetWidth - 8
  if (top + element.offsetHeight > window.innerHeight - 8) top = at.top - element.offsetHeight - 6
  element.style.left = `${Math.max(8, left)}px`
  element.style.top = `${Math.max(8, top)}px`

  const own = new AbortController()
  const { signal } = own
  const close = (refocus = false): void => {
    if (signal.aborted) return
    own.abort()
    element.remove()
    if (refocus) anchor.focus({ preventScroll: true })
    options.onClose?.(refocus)
  }
  const pick = (value: string | null): void => {
    if (value !== null) colour = value
    options.onColour(value)
    element.querySelectorAll<HTMLElement>('[data-colour-choice]').forEach((button) => {
      const on = value !== null && sameColour(button.dataset.colourChoice ?? '', value)
      button.classList.toggle('is-current', on)
      button.setAttribute('aria-selected', String(on))
    })
    const hex = element.querySelector<HTMLInputElement>('[data-colour-hex]')
    if (hex && value !== null) hex.value = hexOf(value)
  }
  /** A colour as settings keep it: #rrggbb, or rgba() at the slider's opacity under 100%. */
  const atOpacity = (value: string): string => {
    const hex = toHexColour(value) ?? value
    return opacity >= 100 ? hex : withOpacity(hex, opacity / 100)
  }

  element.querySelectorAll<HTMLButtonElement>('[data-close-colour]').forEach((button) => button.addEventListener('click', () => close(true), { signal }))
  element.querySelectorAll<HTMLButtonElement>('[data-colour-choice]').forEach((button) => {
    button.addEventListener('click', () => pick(atOpacity(button.dataset.colourChoice ?? '')), { signal })
  })
  element.querySelector<HTMLButtonElement>('[data-colour-default]')?.addEventListener('click', () => {
    options.onColour(null)
    close(true)
  }, { signal })
  const hexField = element.querySelector<HTMLInputElement>('[data-colour-hex]')
  hexField?.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return
    event.preventDefault()
    const value = hexField.value.trim()
    if (!HEX.test(value)) {
      hexField.setAttribute('aria-invalid', 'true')
      return
    }
    hexField.removeAttribute('aria-invalid')
    pick(atOpacity(`#${value.replace('#', '').toLowerCase()}`))
  }, { signal })
  hexField?.addEventListener('input', () => hexField.removeAttribute('aria-invalid'), { signal })
  const slider = element.querySelector<HTMLInputElement>('[data-colour-opacity]')
  if (slider) {
    slider.addEventListener('input', () => {
      opacity = Number(slider.value)
      const shown = element.querySelector<HTMLElement>('[data-colour-value]')
      if (shown) shown.textContent = `${slider.value}%`
      pick(atOpacity(colour))
    }, { signal })
  }
  element.querySelectorAll<HTMLButtonElement>('[data-colour-width]').forEach((button) => {
    button.addEventListener('click', () => {
      options.onWidth?.(Number(button.dataset.colourWidth))
      element.querySelectorAll<HTMLElement>('[data-colour-width]').forEach((other) => {
        other.classList.toggle('is-on', other === button)
        other.setAttribute('aria-pressed', String(other === button))
      })
    }, { signal })
  })
  element.querySelectorAll<HTMLButtonElement>('[data-colour-dash]').forEach((button) => {
    button.addEventListener('click', () => {
      options.onDash?.(button.dataset.colourDash as LineDash)
      element.querySelectorAll<HTMLElement>('[data-colour-dash]').forEach((other) => {
        other.classList.toggle('is-on', other === button)
        other.setAttribute('aria-pressed', String(other === button))
      })
    }, { signal })
  })
  // Escape and a press outside close the palette, not the dialog it's in.
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    event.preventDefault()
    close(true)
  }, { capture: true, signal })
  document.addEventListener('pointerdown', (event) => {
    if (event.target instanceof Node && (element.contains(event.target) || anchor.contains(event.target))) return
    close(false)
  }, { capture: true, signal })
  element.querySelector<HTMLElement>('.color-swatch.is-current, .color-swatch')?.focus({ preventScroll: true })
  return { element, close }
}
