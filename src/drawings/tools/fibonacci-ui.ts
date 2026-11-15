import { icon } from '../drawing-icons'
import type { FibonacciLevel } from '../types'
import { hasFibonacciLevels, type FibonacciLevelsDrawing, type FibonacciTool } from './fibonacci-shared'
import { escapeHtml, LINE_STYLES, titleCase, type DrawingUiHost } from './ui-shared'

// The Fibonacci tools' settings UI pieces: the level-table rows, the Style
// tab, and the editor toolbar's rainbow-square control. The dialog itself
// (its tabs, draft levels, Cancel/Done and the Template menu) is the drawing
// UI's, since only one settings dialog is ever open.

export function fibonacciEditorTitle(kind: FibonacciTool): string {
  if (kind === 'fibonacci-extension') return 'Fibonacci extension'
  if (kind === 'fibonacci-time-zones') return 'Fibonacci time zones'
  if (kind === 'fibonacci-speed-fan') return 'Fibonacci speed fan'
  if (kind === 'fibonacci-channel') return 'Fibonacci channel'
  if (kind === 'fibonacci-circle') return 'Fibonacci circle'
  if (kind === 'fibonacci-time-extension') return 'Fibonacci time extension'
  if (kind === 'fibonacci-wedge') return 'Fibonacci wedge'
  return 'Fibonacci retracement'
}

export function fibonacciControlMarkup(selected: boolean): string {
  return `<button class="editor-button fibonacci-levels-control${selected ? ' is-open' : ''}" type="button" data-action="fibonacci-levels" aria-label="Edit Fibonacci levels" title="Edit Fibonacci levels"><span class="fibonacci-rainbow-square" aria-hidden="true"></span></button>`
}

export function formatFibonacciValue(value: number, isExtension = false): string {
  return isExtension
    ? String(roundFibonacciValue(value / 100))
    : `${roundFibonacciValue(value)}%`
}

export function roundFibonacciValue(value: number): number {
  return Math.round(value * 1000) / 1000
}

/** A typed level value, or null when the box is empty or not a number (Number("") is 0,). */
export function typedFibonacciValue(raw: string): number | null {
  if (raw.trim() === '') return null
  const value = Number(raw)
  return Number.isFinite(value) ? value : null
}

export function fibonacciLevelRowMarkup(
  level: FibonacciLevel,
  isHighest: boolean,
  isExtension: boolean,
  isTimeZones = false,
): string {
  const id = escapeHtml(level.id)
  const opacity = Math.round(level.fillOpacity * 100)
  // Zones carry the same ratios as the extension tool, shown as coefficients.
  const asCoefficient = isExtension || isTimeZones
  const displayValue = asCoefficient ? roundFibonacciValue(level.value / 100) : roundFibonacciValue(level.value)
  const label = formatFibonacciValue(level.value, asCoefficient)
  return `
    <div class="fibonacci-level-row" data-fibonacci-level-row="${id}">
      <label class="fibonacci-show-toggle" title="Show ${label} level">
        <input type="checkbox" data-fibonacci-visible="${id}"${level.visible ? ' checked' : ''} />
        <span aria-hidden="true"></span>
      </label>
      <label class="fibonacci-value-field">
        <input type="number" step="${asCoefficient ? '0.001' : '0.1'}" value="${displayValue}" data-fibonacci-value="${id}" aria-label="Fibonacci ${isTimeZones ? 'time zone ratio' : isExtension ? 'extension coefficient' : 'level percentage'}" />
        ${asCoefficient ? '' : '<span>%</span>'}
      </label>
      <button type="button" class="fibonacci-level-color" data-fibonacci-color="${id}" style="--level-colour:${escapeHtml(level.color)}" aria-label="Choose ${label} level colour"></button>
      ${isHighest
        ? '<span class="fibonacci-no-fill" title="The highest level has no following fill band">—</span>'
        : `<div class="slider-control fibonacci-opacity-control">
            <input type="range" min="0" max="100" step="1" value="${opacity}" data-fibonacci-opacity="${id}" aria-label="${label} fill opacity" style="--slider-progress:${opacity}%" />
            <label class="fibonacci-opacity-field" title="Type a fill opacity percentage and press Enter">
              <input type="number" min="0" max="100" step="1" inputmode="numeric" value="${opacity}" data-fibonacci-opacity-input="${id}" aria-label="${label} fill opacity percentage" />
              <span aria-hidden="true">%</span>
            </label>
          </div>`}
      <button type="button" class="icon-button fibonacci-level-delete" data-delete-fibonacci-level="${id}" aria-label="Delete ${label} level" title="Delete level">${icon('trash')}</button>
    </div>
  `
}

/** The Style tab: everything about the drawing that isn't a level row. */
export function fibonacciStylePanelMarkup(drawing: FibonacciLevelsDrawing): string {
  const checked = (on: boolean): string => (on ? ' checked' : '')
  // Only tools whose levels are lines (not rays, rings or verticals) extend.
  const extendable = drawing.kind === 'fibonacci-retracement' || drawing.kind === 'fibonacci-extension' || drawing.kind === 'fibonacci-channel'
    ? drawing
    : null
  const extend = !extendable
    ? ''
    : `<div class="elliott-settings-row">
        <span class="elliott-settings-label">Extend</span>
        <div class="fibonacci-style-options">
          <label class="elliott-checkbox-label"><input type="checkbox" data-action="fibonacci-extend-left"${checked(extendable.extendLeft === true)} /><span>Left</span></label>
          <label class="elliott-checkbox-label"><input type="checkbox" data-action="fibonacci-extend-right"${checked(extendable.extendRight === true)} /><span>Right</span></label>
        </div>
      </div>`
  // Reverse swaps a and b, which only the two-anchor level tools have a direction for.
  const reversible = drawing.kind === 'fibonacci-retracement' || drawing.kind === 'fibonacci-extension' || drawing.kind === 'fibonacci-time-zones'
  return `
      <div class="elliott-settings-row">
        <label class="elliott-checkbox-label"><input type="checkbox" data-action="fibonacci-style-lines"${checked(drawing.linesHidden !== true)} /><span>Lines</span></label>
        <button type="button" class="elliott-line-style-box" data-action="fibonacci-line-style" title="Line style: ${titleCase(drawing.lineStyle)}" aria-label="Line style: ${titleCase(drawing.lineStyle)}">
          <span class="elliott-line-style-preview elliott-line-style-${drawing.lineStyle}"></span>
        </button>
      </div>
      <div class="elliott-settings-row">
        <span class="elliott-settings-label">Width</span>
        <div class="fibonacci-width-options" role="radiogroup" aria-label="Line width">
          ${[1, 2, 3, 4].map((width) => `<button type="button" role="radio" class="fibonacci-width-option${drawing.lineWidth === width ? ' is-selected' : ''}" aria-checked="${drawing.lineWidth === width}" aria-label="${width} px" title="${width} px" data-fibonacci-width="${width}"><span style="--line-width:${width}px"></span></button>`).join('')}
        </div>
      </div>
      <div class="elliott-settings-row">
        <label class="elliott-checkbox-label fibonacci-style-wide"><input type="checkbox" data-action="fibonacci-style-fill"${checked(drawing.fillsHidden !== true)} /><span>Background fill</span></label>
      </div>
      ${extend}
      ${reversible ? `<div class="elliott-settings-row">
        <span class="elliott-settings-label">Direction</span>
        <div class="fibonacci-style-options">
          <button type="button" class="fibonacci-secondary-button" data-action="fibonacci-reverse">${icon('swap-vertical')}<span>Reverse</span></button>
        </div>
      </div>` : ''}
      <p class="fibonacci-style-hint">Level values, colours and fill opacity are on the Levels tab.</p>
    `
}

export function bindFibonacciStylePanel(modal: HTMLElement, host: DrawingUiHost): void {
  const { drawingLayer, signal } = host
  const current = (): FibonacciLevelsDrawing | null => {
    const selected = host.selected()
    return selected && hasFibonacciLevels(selected) ? selected : null
  }
  // Lines and fill can't both go off — the drawing would be invisible and
  // unclickable (same rule as the Levels tab's master switches).
  const bindLayer = (action: string, otherHidden: (drawing: FibonacciLevelsDrawing) => boolean, patch: (off: boolean) => void): void => {
    const input = modal.querySelector<HTMLInputElement>(`[data-action="${action}"]`)
    input?.addEventListener('change', () => {
      const drawing = current()
      if (!drawing) return
      if (!input.checked && otherHidden(drawing)) {
        input.checked = true
        return
      }
      patch(!input.checked)
    }, { signal })
  }
  bindLayer('fibonacci-style-lines', (drawing) => drawing.fillsHidden === true, (off) => drawingLayer.updateSelected({ linesHidden: off }))
  bindLayer('fibonacci-style-fill', (drawing) => drawing.linesHidden === true, (off) => drawingLayer.updateSelected({ fillsHidden: off }))
  modal.querySelector<HTMLButtonElement>('[data-action="fibonacci-line-style"]')?.addEventListener('click', () => {
    const drawing = current()
    if (!drawing) return
    drawingLayer.updateSelected({ lineStyle: LINE_STYLES[(LINE_STYLES.indexOf(drawing.lineStyle) + 1) % LINE_STYLES.length] })
  }, { signal })
  modal.querySelectorAll<HTMLButtonElement>('[data-fibonacci-width]').forEach((button) => {
    button.addEventListener('click', () => {
      drawingLayer.updateSelected({ lineWidth: Number(button.dataset.fibonacciWidth) })
    }, { signal })
  })
  for (const side of ['left', 'right'] as const) {
    modal.querySelector<HTMLInputElement>(`[data-action="fibonacci-extend-${side}"]`)?.addEventListener('change', (event) => {
      const on = (event.currentTarget as HTMLInputElement).checked
      drawingLayer.updateSelected(side === 'left' ? { extendLeft: on } : { extendRight: on })
    }, { signal })
  }
  modal.querySelector<HTMLButtonElement>('[data-action="fibonacci-reverse"]')?.addEventListener('click', () => {
    drawingLayer.reverseSelectedFibonacci()
  }, { signal })
}
