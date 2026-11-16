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
 * Where on its pane a drawing paints: the box around every point its paths,
 * rectangles, text and images were given, in the pane's own pixels whatever
 * transform they were drawn under. Tiles the box doesn't reach need not paint
 * the drawing at all. `everywhere`: it painted in a way this can't follow, so
 * it counts for every tile.
 */
export class PaintBounds {
  left = Number.POSITIVE_INFINITY
  top = Number.POSITIVE_INFINITY
  right = Number.NEGATIVE_INFINITY
  bottom = Number.NEGATIVE_INFINITY
  everywhere = false
  /** The widest line it stroked. */
  lineWidth = 0
  private a = 1
  private b = 0
  private c = 0
  private d = 1
  private e = 0
  private f = 0

  /** The transform points are given under from now on (canvas order: a, b, c, d, e, f). */
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void {
    this.a = a
    this.b = b
    this.c = c
    this.d = d
    this.e = e
    this.f = f
  }

  point(x: number, y: number): void {
    // A canvas ignores a point that isn't finite, and so does this.
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    const px = this.a * x + this.c * y + this.e
    const py = this.b * x + this.d * y + this.f
    if (px < this.left) this.left = px
    if (px > this.right) this.right = px
    if (py < this.top) this.top = py
    if (py > this.bottom) this.bottom = py
  }

  rect(x: number, y: number, width: number, height: number): void {
    this.point(x, y)
    this.point(x + width, y)
    this.point(x, y + height)
    this.point(x + width, y + height)
  }

  /** A circle, arc or ellipse about (x, y): the square around its widest reach. */
  circle(x: number, y: number, radius: number): void {
    if (!Number.isFinite(radius)) return
    const r = Math.abs(radius)
    this.rect(x - r, y - r, r * 2, r * 2)
  }

  stroked(width: number): void {
    if (Number.isFinite(width) && width > this.lineWidth) this.lineWidth = width
  }

  /** Whether anything it painted comes within `margin` px of the rectangle. */
  touches(left: number, top: number, right: number, bottom: number, margin: number): boolean {
    if (this.everywhere) return true
    const reach = margin + this.lineWidth
    return this.right + reach >= left && this.left - reach <= right && this.bottom + reach >= top && this.top - reach <= bottom
  }
}

/** Context methods that neither paint nor add to a path: a drawing calling them is still followed. */
const PASSIVE_METHODS = new Set([
  'beginPath', 'closePath', 'clip', 'measureText', 'getTransform', 'getLineDash', 'isPointInPath', 'isPointInStroke',
  'createLinearGradient', 'createRadialGradient', 'createConicGradient', 'createPattern', 'getImageData', 'clearRect',
  'getContextAttributes',
])
/** Context methods that change the transform. */
const TRANSFORM_METHODS = new Set(['translate', 'rotate', 'scale', 'transform', 'setTransform', 'resetTransform'])

interface PickContext {
  /** The stand-in context drawings paint through. */
  ctx: CanvasRenderingContext2D
  /** Starts the next drawing: painted in `colour`, its reach noted in `bounds` (null: not noted). */
  begin(colour: string, bounds: PaintBounds | null): void
}

/**
 * A 2D context that paints every visible mark solid in one colour, `radius`
 * wider on every side. It answers reads of the styles it was given (a tool
 * may read back its own lineWidth) as they were set. One serves a whole tile:
 * `begin` moves it on to the next drawing.
 */
function pickContext(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, radius: number, linesOnly: boolean, offsetX: number, offsetY: number): PickContext {
  let colour = '#000'
  let bounds: PaintBounds | null = null
  let matrixStale = true
  let state: PaintState = { alpha: 1, fillAlpha: 1, strokeAlpha: 1, width: 1, fillStyle: '#000', strokeStyle: '#000' }
  let stack: PaintState[] = []
  const reset = (): void => {
    ctx.fillStyle = colour
    ctx.strokeStyle = colour
    ctx.globalAlpha = 1
    ctx.setLineDash([])
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
  }
  /** The drawing's reach, ready for points given under the transform now in force (null: not noted). */
  const reach = (): PaintBounds | null => {
    if (!bounds || bounds.everywhere) return null
    if (matrixStale) {
      if (typeof ctx.getTransform !== 'function') {
        bounds.everywhere = true
        return null
      }
      const m = ctx.getTransform()
      // The tile is drawn shifted to the canvas's corner: the pane's pixels are that much further on.
      bounds.setTransform(m.a, m.b, m.c, m.d, m.e + offsetX, m.f + offsetY)
      matrixStale = false
    }
    return bounds
  }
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
    reach()?.rect(left, top, width, height)
    ctx.fillRect(left, top, width, height)
    ring(() => ctx.strokeRect(left, top, width, height))
  }
  /** A path given as an object can't be followed. */
  const unfollowed = (args: readonly unknown[]): void => {
    if (bounds && typeof Path2D !== 'undefined' && args[0] instanceof Path2D) bounds.everywhere = true
  }
  const methods: Record<string, (...args: never[]) => unknown> = {
    save: () => {
      stack.push({ ...state })
      ctx.save()
    },
    restore: () => {
      state = stack.pop() ?? state
      ctx.restore()
      matrixStale = true
      reset()
    },
    fill: (...args: unknown[]) => {
      if (!shows(state.fillAlpha)) return
      unfollowed(args)
      // Lines only: a fill's edge, not its inside (a band, a box's shading).
      if (!linesOnly) (ctx.fill as (...a: unknown[]) => void)(...args)
      const path = typeof Path2D !== 'undefined' && args[0] instanceof Path2D ? args[0] : null
      ring(() => (path ? ctx.stroke(path) : ctx.stroke()))
    },
    stroke: (...args: unknown[]) => {
      if (!shows(state.strokeAlpha) || state.width <= 0) return
      unfollowed(args)
      bounds?.stroked(state.width)
      ctx.lineWidth = state.width + radius * 2
      ;(ctx.stroke as (...a: unknown[]) => void)(...args)
    },
    fillRect: (x: number, y: number, width: number, height: number) => {
      if (!shows(state.fillAlpha)) return
      reach()?.rect(x, y, width, height)
      if (!linesOnly) ctx.fillRect(x, y, width, height)
      ring(() => ctx.strokeRect(x, y, width, height))
    },
    strokeRect: (x: number, y: number, width: number, height: number) => {
      if (!shows(state.strokeAlpha) || state.width <= 0) return
      reach()?.rect(x, y, width, height)
      bounds?.stroked(state.width)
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
      reach()?.rect(x, y, width, height)
      ctx.fillRect(x, y, width, height)
    },
    // Dashed lines pick along their whole length.
    setLineDash: () => undefined,
    getLineDash: () => [],
    putImageData: () => undefined,
    // The path, a point at a time: where it goes is where the drawing reaches.
    moveTo: (x: number, y: number) => {
      reach()?.point(x, y)
      ctx.moveTo(x, y)
    },
    lineTo: (x: number, y: number) => {
      reach()?.point(x, y)
      ctx.lineTo(x, y)
    },
    rect: (x: number, y: number, width: number, height: number) => {
      reach()?.rect(x, y, width, height)
      ctx.rect(x, y, width, height)
    },
    roundRect: (...args: unknown[]) => {
      const [x, y, width, height] = args as number[]
      reach()?.rect(x, y, width, height)
      ;(ctx.roundRect as (...a: unknown[]) => void)(...args)
    },
    arc: (...args: unknown[]) => {
      const [x, y, radiusOf] = args as number[]
      reach()?.circle(x, y, radiusOf)
      ;(ctx.arc as (...a: unknown[]) => void)(...args)
    },
    ellipse: (...args: unknown[]) => {
      const [x, y, radiusX, radiusY] = args as number[]
      reach()?.circle(x, y, Math.max(Math.abs(radiusX), Math.abs(radiusY)))
      ;(ctx.ellipse as (...a: unknown[]) => void)(...args)
    },
    // A curve stays within the corners that shape it.
    arcTo: (...args: unknown[]) => {
      const [x1, y1, x2, y2] = args as number[]
      const noted = reach()
      noted?.point(x1, y1)
      noted?.point(x2, y2)
      ;(ctx.arcTo as (...a: unknown[]) => void)(...args)
    },
    quadraticCurveTo: (cpx: number, cpy: number, x: number, y: number) => {
      const noted = reach()
      noted?.point(cpx, cpy)
      noted?.point(x, y)
      ctx.quadraticCurveTo(cpx, cpy, x, y)
    },
    bezierCurveTo: (cp1x: number, cp1y: number, cp2x: number, cp2y: number, x: number, y: number) => {
      const noted = reach()
      noted?.point(cp1x, cp1y)
      noted?.point(cp2x, cp2y)
      noted?.point(x, y)
      ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y)
    },
  }
  for (const name of TRANSFORM_METHODS) {
    methods[name] = (...args: unknown[]) => {
      matrixStale = true
      return ((ctx as unknown as Record<string, (...a: unknown[]) => unknown>)[name])(...args)
    }
  }
  const bound = new Map<string | symbol, unknown>()
  const proxy = new Proxy(ctx, {
    get(target, prop) {
      if (typeof prop === 'string' && Object.hasOwn(methods, prop)) return methods[prop]
      switch (prop) {
        case 'globalAlpha': return state.alpha
        case 'lineWidth': return state.width
        case 'fillStyle': return state.fillStyle
        case 'strokeStyle': return state.strokeStyle
        default: {
          const value = (target as unknown as Record<string | symbol, unknown>)[prop]
          if (typeof value !== 'function') return value
          let method = bound.get(prop)
          if (!method) {
            const passive = typeof prop === 'string' && PASSIVE_METHODS.has(prop)
            const call = value as (...a: unknown[]) => unknown
            method = (...args: unknown[]) => {
              // A way of painting this doesn't know: the drawing counts for every tile.
              if (!passive && bounds) bounds.everywhere = true
              return call.apply(target, args)
            }
            bound.set(prop, method)
          }
          return method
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
  return {
    ctx: proxy,
    begin(nextColour, nextBounds) {
      colour = nextColour
      bounds = nextBounds
      matrixStale = true
      state = { alpha: 1, fillAlpha: 1, strokeAlpha: 1, width: 1, fillStyle: '#000', strokeStyle: '#000' }
      stack = []
      reset()
    },
  }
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

/**
 * Paints a pane's drawings, each through `paint`, in the chart's order. A
 * drawing that can't show now is still named (its place is its colour), with
 * no `draw`. Returns whether any of them read the candles.
 */
export type PickPainter = (paint: (id: string, draw: ((ctx: CanvasRenderingContext2D) => void) | null) => void) => boolean

/** Tiles painted for picking are this many px square. */
const TILE = 64

/**
 * One pane's drawings, painted for picking. Only the tiles around where a
 * pick is asked are painted, each once until the drawings or the view change
 * (`reset` with a new key): a pane full of drawings costs a little at a time.
 * The first tile painted after a change notes where each drawing reaches; the
 * tiles after it paint only the drawings that come near them.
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
  /** Where each drawing reaches, in the painter's order; null until a tile has been painted for this key. */
  private bounds: Array<PaintBounds | null> | null = null
  /** Whether a drawing on the pane read the candles when they were last all painted. */
  readsCandles = false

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
    this.bounds = null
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

  /** The drawings that reach the tile whose top left is (left, top), painted into it. */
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
    const known = this.bounds
    const noted: Array<PaintBounds | null> = []
    const pick = pickContext(ctx, PICK_RADIUS, linesOnly, left, top)
    const readCandles = this.painter?.((id, draw) => {
      ids.push(id)
      const index = ids.length - 1
      if (!draw) {
        noted.push(null)
        return
      }
      // Its reach is known from the first tile: one that comes nowhere near this tile isn't painted.
      const reachOf = known ? known[index] ?? null : new PaintBounds()
      if (known && reachOf && !reachOf.touches(left, top, left + TILE, top + TILE, PICK_RADIUS + 2)) return
      noted.push(reachOf)
      ctx.save()
      try {
        pick.begin(colourOf(ids.length), known ? null : reachOf)
        draw(pick.ctx)
      } finally {
        ctx.restore()
      }
    })
    ctx.restore()
    this.ids = ids
    if (!known) {
      this.bounds = noted
      this.readsCandles = readCandles === true
    }
    return ctx.getImageData(0, 0, TILE, TILE).data
  }
}
