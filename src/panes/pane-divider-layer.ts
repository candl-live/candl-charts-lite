import type { IndicatorLayer } from '../indicators/indicator-layer'
import type { Layer } from '../surface/types'

/** Drag handles on the lines between regions: an indicator pane and the
 *  price chart (the pane changes, the price chart takes the difference), or
 *  two panes (they share their height). No other pane changes size. */
export class PaneDividerLayer implements Layer {
  /** The line being dragged, by its index top to bottom. */
  private dragging: number | null = null

  constructor(
    private readonly indicators: IndicatorLayer,
    private readonly onResized: () => void = () => undefined,
  ) {}

  private dividerAt(y: number): number | null {
    const index = this.indicators.paneDividers().findIndex((top) => Math.abs(y - top) <= 4)
    return index < 0 ? null : index
  }

  render(): void {}

  hover(_x: number, y: number): string | null {
    return this.dragging !== null || this.dividerAt(y) !== null ? 'ns-resize' : null
  }

  pointerDown(_x: number, y: number): boolean {
    this.dragging = this.dividerAt(y)
    return this.dragging !== null
  }

  pointerMove(_x: number, y: number): void {
    if (this.dragging !== null) this.indicators.movePaneDivider(this.dragging, y)
  }

  pointerUp(): void {
    if (this.dragging !== null) this.onResized()
    this.dragging = null
  }

  pointerCancel(): void {
    this.dragging = null
  }
}
