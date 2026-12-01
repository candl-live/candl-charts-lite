import { ensureStyleElement } from '../api/html'
import { dividersOf, layoutBoxes, PHONE_BELOW, phoneLayout, resizeTracks, weightsOf, type LayoutId, type Rect } from './layouts'
import { wsWords } from './words'

/** The gap between charts, as on candl.live (px). */
export const GAP = 5
/** How far an arrow key moves a divider (px); with Shift, five times that. */
const KEY_STEP = 10

// The grid fills the room the active chart's bars leave; each chart has a frame when there are several, the
// active one in the accent. The bars' layers lie over everything and take presses only on what they hold. The grid
// is a stacking context of its own (z-index 0), so nothing inside a chart (its empty state, its buttons) can come
// over the bars' layers, which hold every menu, popup and dialog.
const STYLE = `
.candl-ws { overflow: hidden; background: var(--cws-bg, transparent); }
.candl-ws-grid { position: absolute; z-index: 0; }
.candl-ws-cell { position: absolute; overflow: hidden; outline: none; }
.candl-ws[data-multi] .candl-ws-cell::after { content: ''; position: absolute; inset: 0; z-index: 6; border: 1px solid var(--cws-border); pointer-events: none; }
.candl-ws[data-multi] .candl-ws-cell.is-active::after { border: 1.5px solid var(--cws-accent); }
.candl-ws-chrome { position: absolute; inset: 0; z-index: 8; pointer-events: none; }
.candl-ws-chrome[hidden] { display: none; }
.candl-ws-chrome > * { pointer-events: auto; }
.candl-ws-divider { position: absolute; z-index: 7; touch-action: none; outline: none; }
.candl-ws-divider::before { content: ''; position: absolute; inset: -3px; }
.candl-ws-divider[aria-orientation="vertical"] { cursor: col-resize; }
.candl-ws-divider[aria-orientation="horizontal"] { cursor: row-resize; }
.candl-ws-divider:hover, .candl-ws-divider:focus-visible, .candl-ws-divider.is-dragging { background: var(--cws-accent); opacity: 0.6; }
`

export interface GridHost {
  /** A divider moved the tracks to `sizes`; `done` once the drag (or the key) ended. */
  resized(sizes: { cols: number[]; rows: number[] }, done: boolean): void
  /** A double-click on a divider: the layout's own sizes. */
  reset(): void
  /** The box changed size. */
  relayout(): void
  /** A key on a chart. */
  key(event: KeyboardEvent): void
}

/** The charts' cells in a layout, and the lines between them that can be dragged. */
export class Grid {
  readonly element: HTMLDivElement
  private readonly cells: HTMLElement[] = []
  private visible: number[] = []
  private dividers: HTMLDivElement[] = []
  private placed: { layout: LayoutId; weights: { cols: readonly number[]; rows: readonly number[] }; width: number; height: number } | null = null
  private drag: { divider: HTMLDivElement; start: number; weights: { cols: number[]; rows: number[] }; last: { cols: number[]; rows: number[] } | null } | null = null
  private readonly observer: ResizeObserver
  private readonly offs: Array<() => void> = []

  constructor(private readonly root: HTMLElement, private readonly host: GridHost) {
    ensureStyleElement('candl-charts-workspace', STYLE)
    this.element = document.createElement('div')
    this.element.className = 'candl-ws-grid'
    root.appendChild(this.element)
    const listen = <K extends keyof HTMLElementEventMap>(type: K, handler: (event: HTMLElementEventMap[K]) => void, capture = false): void => {
      this.element.addEventListener(type, handler, capture)
      this.offs.push(() => this.element.removeEventListener(type, handler, capture))
    }
    listen('pointerdown', (event) => this.down(event))
    listen('pointermove', (event) => this.move(event))
    listen('pointerup', () => this.up())
    listen('pointercancel', () => this.up())
    listen('dblclick', (event) => {
      if ((event.target as Element).closest('.candl-ws-divider')) host.reset()
    })
    listen('keydown', (event) => {
      const divider = (event.target as Element).closest<HTMLDivElement>('.candl-ws-divider')
      if (divider) this.key(divider, event)
      else host.key(event)
    }, true)
    let frame = 0
    this.observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => host.relayout())
    })
    this.observer.observe(root)
    this.offs.push(() => cancelAnimationFrame(frame))
  }

  add(cell: HTMLElement): void {
    cell.className = 'candl-ws-cell'
    cell.setAttribute('role', 'group')
    this.cells.push(cell)
    this.element.appendChild(cell)
  }

  remove(cell: HTMLElement): void {
    const at = this.cells.indexOf(cell)
    if (at >= 0) this.cells.splice(at, 1)
    cell.remove()
  }

  /** The cells in their slots' order (two charts traded places). */
  order(cells: readonly HTMLElement[]): void {
    this.cells.splice(0, this.cells.length, ...cells)
  }

  /** The room for the charts, and whether it is laid out as on a phone. */
  box(): { width: number; height: number; phone: boolean } {
    return { width: this.element.clientWidth, height: this.element.clientHeight, phone: this.root.clientWidth < PHONE_BELOW }
  }

  /** The slots on screen, in reading order. */
  shown(): number[] {
    return [...this.visible]
  }

  /**
   * Lay `cells` out as `layout` (its tracks weighted as `sizes` say) inside the
   * room the bars leave (top, right and bottom: the drawing sidebar floats over
   * the left column, as on candl.live); `maximized`, the active one alone. On a
   * phone, three charts at most, stacked. Returns the slots on screen.
   */
  place(layout: LayoutId, sizes: { cols: number[]; rows: number[] } | null, room: readonly number[], cells: readonly HTMLElement[], active: number, maximized: boolean): number[] {
    const [top, right, bottom] = room
    const left = 0
    const style = this.element.style
    ;[style.top, style.right, style.bottom, style.left] = [top, right, bottom, left].map((px) => `${px}px`)
    const width = Math.max(0, this.root.clientWidth - left! - right!)
    const height = Math.max(0, this.root.clientHeight - top! - bottom!)
    const phone = this.root.clientWidth < PHONE_BELOW
    const shownLayout = phone ? phoneLayout(layout, width > height) : layout
    const weights = phone ? weightsOf(shownLayout) : weightsOf(layout, sizes)
    const boxes: Rect[] = maximized ? [{ x: 0, y: 0, width, height }] : layoutBoxes(shownLayout, width, height, GAP, weights)
    this.visible = maximized ? [active] : boxes.map((_, index) => index)
    cells.forEach((cell, index) => {
      const at = this.visible.indexOf(index)
      const box = boxes[at]
      cell.style.display = box ? '' : 'none'
      if (box) Object.assign(cell.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.width}px`, height: `${box.height}px` })
    })
    this.root.toggleAttribute('data-multi', this.visible.length > 1)
    this.placed = { layout, weights, width, height }
    this.drawDividers(phone || maximized ? [] : dividersOf(layout, width, height, GAP, weights), weights)
    return this.shown()
  }

  destroy(): void {
    this.observer.disconnect()
    for (const off of this.offs.splice(0)) off()
    this.element.remove()
    this.root.removeAttribute('data-multi')
  }

  private drawDividers(lines: ReturnType<typeof dividersOf>, weights: { cols: readonly number[]; rows: readonly number[] }): void {
    while (this.dividers.length > lines.length) this.dividers.pop()!.remove()
    const label = wsWords().layoutDivider
    lines.forEach((line, at) => {
      let divider = this.dividers[at]
      if (!divider) {
        divider = document.createElement('div')
        divider.className = 'candl-ws-divider'
        divider.setAttribute('role', 'separator')
        divider.tabIndex = 0
        this.element.appendChild(divider)
        this.dividers.push(divider)
      }
      const tracks = line.axis === 'col' ? weights.cols : weights.rows
      const total = tracks.reduce((sum, weight) => sum + weight, 0)
      const before = tracks.slice(0, line.index + 1).reduce((sum, weight) => sum + weight, 0)
      divider.dataset.axis = line.axis
      divider.dataset.index = String(line.index)
      divider.setAttribute('aria-orientation', line.axis === 'col' ? 'vertical' : 'horizontal')
      divider.setAttribute('aria-label', label)
      divider.setAttribute('aria-valuemin', '0')
      divider.setAttribute('aria-valuemax', '100')
      divider.setAttribute('aria-valuenow', String(Math.round((100 * before) / total)))
      Object.assign(divider.style, { left: `${line.rect.x}px`, top: `${line.rect.y}px`, width: `${line.rect.width}px`, height: `${line.rect.height}px` })
    })
  }

  /** The tracks after `divider`'s line moved `delta` px. */
  private moved(divider: HTMLElement, delta: number, from: { cols: readonly number[]; rows: readonly number[] }): { cols: number[]; rows: number[] } | null {
    const placed = this.placed
    if (!placed) return null
    const axis = divider.dataset.axis === 'row' ? 'rows' : 'cols'
    const length = axis === 'cols' ? placed.width : placed.height
    const tracks = resizeTracks(from[axis], Number(divider.dataset.index), delta, length, GAP)
    return { cols: [...from.cols], rows: [...from.rows], [axis]: tracks }
  }

  private down(event: PointerEvent): void {
    const divider = (event.target as Element).closest<HTMLDivElement>('.candl-ws-divider')
    if (!divider || !this.placed || event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    divider.setPointerCapture?.(event.pointerId)
    divider.classList.add('is-dragging')
    const start = divider.dataset.axis === 'row' ? event.clientY : event.clientX
    this.drag = { divider, start, weights: { cols: [...this.placed.weights.cols], rows: [...this.placed.weights.rows] }, last: null }
  }

  private move(event: PointerEvent): void {
    const drag = this.drag
    if (!drag) return
    const delta = (drag.divider.dataset.axis === 'row' ? event.clientY : event.clientX) - drag.start
    drag.last = this.moved(drag.divider, delta, drag.weights)
    if (drag.last) this.host.resized(drag.last, false)
  }

  private up(): void {
    const drag = this.drag
    if (!drag) return
    this.drag = null
    drag.divider.classList.remove('is-dragging')
    if (drag.last) this.host.resized(drag.last, true)
  }

  /** Arrow keys along the divider's axis move it 10 px (with Shift, 50). */
  private key(divider: HTMLDivElement, event: KeyboardEvent): void {
    const vertical = divider.getAttribute('aria-orientation') === 'vertical'
    const sign = event.key === (vertical ? 'ArrowLeft' : 'ArrowUp') ? -1 : event.key === (vertical ? 'ArrowRight' : 'ArrowDown') ? 1 : 0
    if (!sign || !this.placed) return
    event.preventDefault()
    event.stopPropagation()
    const sizes = this.moved(divider, sign * KEY_STEP * (event.shiftKey ? 5 : 1), this.placed.weights)
    if (!sizes) return
    const axis = divider.dataset.axis
    const index = divider.dataset.index
    this.host.resized(sizes, true)
    // The divider is drawn again in its new place: focus stays on it.
    this.element.querySelector<HTMLElement>(`.candl-ws-divider[data-axis="${axis}"][data-index="${index}"]`)?.focus({ preventScroll: true })
  }
}
