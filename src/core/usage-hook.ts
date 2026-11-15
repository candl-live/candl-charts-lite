// A way for modules that must stay free of the page's network (the drawing layer) to note a usage event: they call noteUsage, and events.ts, once a page starts it, takes them.
// With nothing listening (a test), a note goes nowhere.

type Listener = (name: 'drawing_add' | 'alert_add', label: string) => void

let listener: Listener | null = null

/** A drawing was placed with `tool`. */
export function noteDrawingPlaced(tool: string): void {
  try {
    listener?.('drawing_add', tool)
  } catch {
    // Never in the way.
  }
}

/** A price alert was set, at `timeframe` (or none). */
export function noteAlertSet(timeframe: string | undefined): void {
  try {
    listener?.('alert_add', timeframe ? `price ${timeframe}` : 'price')
  } catch {
    // Never in the way.
  }
}

/** Where the notes go (events.ts). */
export function listenForUsage(next: Listener | null): void {
  listener = next
}
