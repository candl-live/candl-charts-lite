// The bar over a selected drawing or indicator. A chart loads this the first time something is selected.
import type { ChartChrome } from '../chrome'

export class SelectionBar {
  constructor(private readonly chrome: ChartChrome) {}

  /** The selection changed, or what is selected did. */
  update(): void {
    void this.chrome
  }

  destroy(): void {}
}
