import { LINE_HIT_RADIUS } from './tools/shared'

/**
 * Picking by paint: a click picks the drawing painted under it. Drawings are
 * painted into an offscreen canvas, each in a colour of its own, through a
 * stand-in 2D context: every fill, stroke and text is painted solid in that
 * colour, widened by the hit radius on every side (strokes and text outlines
 * thicker, fills ringed), dashes drawn solid, and anything invisible (no
 * alpha, a transparent colour) left out. A drawing is then picked exactly
 * where it shows, with the same reach around every line, fill and label, and
 * every tool gets that without a hit test of its own.
 */

/** How far (px) past its paint a drawing is still picked. */
export const PICK_RADIUS = LINE_HIT_RADIUS
/** Paint fainter than this shows as nothing: a canvas rounds it to alpha 9/255 or less. */
const VISIBLE_ALPHA = 9.5 / 255
/** Only a pixel the drawing covers whole is read, so edges never mix two colours. */
const SOLID = 250

const alphaCache = new Map<string, number>()
let probe: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null

/** A colour's own alpha (a gradient or pattern counts as opaque). */
function styleAlpha(style: unknown): number {
  if (typeof style !== 'string') return 1
  const cached = alphaCache.get(style)
  if (cached !== undefined) return cached
  probe ??= newContext(1, 1)
  let alpha = 1
  if (probe) {
    probe.fillStyle = '#000'
    probe.fillStyle = style
    // The canvas normalises every colour to #rrggbb (opaque) or rgba(r, g, b, a).
    const normal = String(probe.fillStyle)
    const match = /^rgba\([^)]*,\s*([\d.]+)\)$/.exec(normal)
    alpha = match ? Number(match[1]) : 1
  }
  alphaCache.set(style, alpha)
  return alpha
}

function newContext(width: number, height: number): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    return canvas.getContext('2d', { willReadFrequently: true })
  }
  return null
}

interface PaintState {
  alpha: number
  fillAlpha: number
  strokeAlpha: number
  width: number
  fillStyle: unknown
  strokeStyle: unknown
}

/**
 * A 2D context that paints every visible mark solid in `colour`, `radius`
 * wider on every side. It answers reads of the styles it was given (a tool
 * may read back its own lineWidth) as they were set.
 */
function pickContext(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, colour: string, radius: number, linesOnly = false): CanvasRenderingContext2D {
  let state: PaintState = { alpha: 1, fillAlpha: 1, strokeAlpha: 1, width: 1, fillStyle: '#000', strokeStyle: '#000' }
  const stack: PaintState[] = []
  const reset = (): void => {
    ctx.fillStyle = colour
    ctx.strokeStyle = colour
    ctx.globalAlpha = 1
    ctx.setLineDash([])
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
  }
  reset()
  const shows = (styleAlphaValue: number): boolean => state.alpha * styleAlphaValue >= VISIBLE_ALPHA
  const ring = (draw: () => void): void => {
    ctx.lineWidth = radius * 2
    draw()
  }
  const textBox = (text: string, x: number, y: number, grow: number): void => {
    const metrics = ctx.measureText(text)
    const left = x - metrics.actualBoundingBoxLeft - grow
    const top = y - metrics.actualBoundingBoxAscent - grow
    const width = metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight + grow * 2
    const height = metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent + grow * 2
    if (width <= 0 || height <= 0) return
    ctx.fillRect(left, top, width, height)
    ring(() => ctx.strokeRect(left, top, width, height))
  }
  const methods: Record<string, (...args: never[]) => unknown> = {
    save: () => {
      stack.push({ ...state })
      ctx.save()
    },
    restore: () => {
      state = stack.pop() ?? state
      ctx.restore()
      reset()
    },
    fill: (...args: unknown[]) => {
      if (!shows(state.fillAlpha)) return
      // Lines only: a fill's edge, not its inside (a band, a box's shading).
      if (!linesOnly) (ctx.fill as (...a: unknown[]) => void)(...args)
      const path = args[0] instanceof Path2D ? args[0] : null
      ring(() => (path ? ctx.stroke(path) : ctx.stroke()))
    },
    stroke: (...args: unknown[]) => {
      if (!shows(state.strokeAlpha) || state.width <= 0) return
      ctx.lineWidth = state.width + radius * 2
      ;(ctx.stroke as (...a: unknown[]) => void)(...args)
    },
    fillRect: (x: number, y: number, width: number, height: number) => {
      if (!shows(state.fillAlpha)) return
      if (!linesOnly) ctx.fillRect(x, y, width, height)
      ring(() => ctx.strokeRect(x, y, width, height))
    },
    strokeRect: (x: number, y: number, width: number, height: number) => {
      if (!shows(state.strokeAlpha) || state.width <= 0) return
      ctx.lineWidth = state.width + radius * 2
      ctx.strokeRect(x, y, width, height)
    },
    // Text is picked over the box its letters fill (stroking every glyph's
    // outline that wide is slow), ringed like any fill.
    fillText: (text: string, x: number, y: number) => {
      if (!shows(state.fillAlpha)) return
      textBox(text, x, y, 0)
    },
    strokeText: (text: string, x: number, y: number) => {
      if (!shows(state.strokeAlpha) || state.width <= 0) return
      textBox(text, x, y, state.width / 2)
    },
    // An image (a logo, an icon) is picked over its whole box.
    drawImage: (...args: unknown[]) => {
      if (state.alpha < VISIBLE_ALPHA) return
      const [image, ...rest] = args as [CanvasImageSource, ...number[]]
      const size = image as { width?: number; height?: number }
      const [x, y, width = Number(size.width ?? 0), height = Number(size.height ?? 0)] = rest.length >= 8 ? rest.slice(4) : rest
      ctx.fillRect(x, y, width, height)
    },
    // Dashed lines pick along their whole length.
    setLineDash: () => undefined,
    getLineDash: () => [],
    putImageData: () => undefined,
  }
  return new Proxy(ctx, {
    get(target, prop) {
      if (typeof prop === 'string' && prop in methods) return methods[prop]
      switch (prop) {
        case 'globalAlpha': return state.alpha
        case 'lineWidth': return state.width
        case 'fillStyle': return state.fillStyle
        case 'strokeStyle': return state.strokeStyle
        default: {
          const value = (target as unknown as Record<string | symbol, unknown>)[prop]
          return typeof value === 'function' ? value.bind(target) : value
        }
      }
    },
    set(target, prop, value) {
      switch (prop) {
        case 'globalAlpha': state.alpha = Number(value); return true
        case 'lineWidth': state.width = Number(value); return true
        case 'fillStyle': state.fillStyle = value; state.fillAlpha = styleAlpha(value); return true
        case 'strokeStyle': state.strokeStyle = value; state.strokeAlpha = styleAlpha(value); return true
        // Round ends and joins: a line is picked a radius past its ends too.
        case 'lineCap': case 'lineJoin': case 'lineDashOffset':
        case 'shadowColor': case 'shadowBlur': case 'shadowOffsetX': case 'shadowOffsetY': case 'filter':
          return true
        default:
          ;(target as unknown as Record<string | symbol, unknown>)[prop] = value
          return true
      }
    },
  }) as unknown as CanvasRenderingContext2D
}

/**
 * The colour of the nth drawing: five bits a channel, in steps of 8. Where a
 * drawing's soft edge lands on its own colour the canvas rounds the blend a
 * unit or two either way; read back to the nearest step, the number holds.
 * (A unit colour like rgb(0, 0, 1) rounds to black there.) 32767 a pane.
 */
function colourOf(n: number): string {
  return `rgb(${((n >> 10) & 31) * 8}, ${((n >> 5) & 31) * 8}, ${(n & 31) * 8})`
}

function numberAt(pixels: Uint8ClampedArray, at: number): number {
  return (Math.round(pixels[at] / 8) << 10) | (Math.round(pixels[at + 1] / 8) << 5) | Math.round(pixels[at + 2] / 8)
}

/** Paints a pane's drawings, each through `paint`, in the chart's order. */
export type PickPainter = (paint: (id: string, draw: (ctx: CanvasRenderingContext2D) => void) => void) => void

/** Tiles painted for picking are this many px square. */
const TILE = 64

/**
 * One pane's drawings, painted for picking. Only the tiles around where a
 * pick is asked are painted, each once until the drawings or the view change
 * (`reset` with a new key): a pane full of drawings costs a little at a time.
 */
export class PickBuffer {
  private ids: string[] = []
  private tiles = new Map<number, Uint8ClampedArray>()
  /** The same, painted with lines only: fills by their edges (see pickContext). */
  private lineTiles = new Map<number, Uint8ClampedArray>()
  private key: string | null = null
  private painter: PickPainter | null = null
  private width = 0
  private height = 0

  private constructor(private readonly ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D) {
    ctx.canvas.width = TILE
    ctx.canvas.height = TILE
  }

  /** Null where there's no canvas (tests run without one): pick by hit test then. */
  static create(): PickBuffer | null {
    const ctx = newContext(TILE, TILE)
    return ctx ? new PickBuffer(ctx) : null
  }

  /** What's on the pane: the same `key` keeps the tiles painted so far, a new one starts over. */
  reset(key: string, width: number, height: number, painter: PickPainter): void {
    this.painter = painter
    if (key === this.key) return
    this.key = key
    this.width = Math.max(1, Math.ceil(width))
    this.height = Math.max(1, Math.ceil(height))
    this.tiles.clear()
    this.lineTiles.clear()
  }

  /** The drawing painted at (x, y), if any. `linesOnly`: by its lines,
   *  labels and fills' edges, not inside a fill. */
  pick(x: number, y: number, linesOnly = false): string | null {
    const px = Math.round(x)
    const py = Math.round(y)
    if (!this.painter || px < 0 || py < 0 || px >= this.width || py >= this.height) return null
    const column = Math.floor(px / TILE)
    const row = Math.floor(py / TILE)
    const tileKey = row * 65536 + column
    const tiles = linesOnly ? this.lineTiles : this.tiles
    let pixels = tiles.get(tileKey)
    if (!pixels) {
      pixels = this.paintTile(column * TILE, row * TILE, linesOnly)
      tiles.set(tileKey, pixels)
    }
    const at = ((py - row * TILE) * TILE + (px - column * TILE)) * 4
    if (pixels[at + 3] < SOLID) return null
    return this.ids[numberAt(pixels, at) - 1] ?? null
  }

  /** Every drawing, painted into the tile whose top left is (left, top). */
  private paintTile(left: number, top: number, linesOnly = false): Uint8ClampedArray {
    const ctx = this.ctx
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, TILE, TILE)
    ctx.save()
    ctx.translate(-left, -top)
    ctx.beginPath()
    ctx.rect(left, top, TILE, TILE)
    ctx.clip()
    const ids: string[] = []
    this.painter?.((id, draw) => {
      ids.push(id)
      ctx.save()
      try {
        draw(pickContext(ctx, colourOf(ids.length), PICK_RADIUS, linesOnly))
      } finally {
        ctx.restore()
      }
    })
    ctx.restore()
    this.ids = ids
    return ctx.getImageData(0, 0, TILE, TILE).data
  }
}
