import { DEFAULT_CHART_SETTINGS } from '../../chart/themes'
import { TimeScale, DEFAULT_TIME_STYLE } from '../../chart/scales'
import type { Candle } from '../../core/types'
import type { SurfaceFrame } from '../../surface/types'
import { DrawingLayer } from '../drawing-layer'
import type { DrawingPoint } from '../types'
import type { NewDrawingBase, RenderContext } from './types'

// Shared fixtures for the drawing tools' tests: fixed mock candles, a fixed
// mock viewport, and a canvas context that records what a render does.

export const HOUR = 3_600_000
export const T0 = Date.UTC(2026, 8, 30)
export const times = Array.from({ length: 40 }, (_, index) => T0 + index * HOUR)
export const candles: Candle[] = times.map((time, index) => {
  const open = 300 + ((index * 37) % 23) - 11
  const close = open + ((index % 3) - 1) * 6
  return { time, open, high: Math.max(open, close) + 7, low: Math.min(open, close) - 5, close, volume: 10 + index }
})

export const COLORS = {
  bg: '#101014', text: '#e8e8ea', mutedText: '#8a8a90', grid: '#222226', separator: '#333338', axisLine: '#444448',
  up: '#26a69a', down: '#ef5350', accent: '#2962ff', accentText: '#ffffff', crosshair: '#9598a1',
  crosshairTagBg: '#363a45', crosshairTagText: '#ffffff', guide: '#555555', overlayTag: '#1e222d',
  overlayText: '#ffffff', overlayMuted: '#9598a1',
}

/** 1000px plot of 50 bar slots (20px each); prices 0–600 top to bottom. */
export function frame(): SurfaceFrame {
  const ts = new TimeScale()
  ts.setTimes(times)
  ts.plotWidth = 1000
  ts.view = { start: 0, end: 50 }
  return {
    width: 1064, height: 622, plotWidth: 1000, plotTop: 0, plotHeight: 600, contentHeight: 600,
    priceToY: (price: number) => 600 - price,
    yToPrice: (y: number) => 600 - y,
    timeToX: (time: number) => ts.timeToX(time),
    xToTime: (x: number) => ts.xToTime(x),
    ts,
    priceScale: {} as SurfaceFrame['priceScale'],
    settings: DEFAULT_CHART_SETTINGS, time: DEFAULT_TIME_STYLE,
    colors: COLORS as SurfaceFrame['colors'],
  } as SurfaceFrame
}

/** The chart point at canvas (x, y) in `surface`. */
export function pointAt(surface: SurfaceFrame, x: number, y: number): DrawingPoint {
  return { time: surface.xToTime(x), price: surface.yToPrice(y) }
}

export type Trace = unknown[][]

/** A 2D context that records every call and property write. */
export function recordingContext(trace: Trace): CanvasRenderingContext2D {
  const state: Record<string | symbol, unknown> = {
    globalAlpha: 1, lineWidth: 1, font: '10px sans-serif', strokeStyle: '#000', fillStyle: '#000',
    textAlign: 'start', textBaseline: 'alphabetic', lineCap: 'butt', lineJoin: 'miter',
  }
  return new Proxy({}, {
    get(_target, prop) {
      if (prop === 'measureText') return (text: string) => ({ width: text.length * 7 })
      if (prop in state) return state[prop]
      return (...args: unknown[]) => {
        trace.push([String(prop), ...args])
      }
    },
    set(_target, prop, value) {
      state[prop] = value
      trace.push(['=', String(prop), value])
      return true
    },
  }) as CanvasRenderingContext2D
}

/** The fields a new drawing starts with, as the layer passes them to `create`. */
export function newBase(overrides: Partial<NewDrawingBase> = {}): NewDrawingBase {
  return { id: 'd1', lineColor: '#2962ff', lineOpacity: 1, lineWidth: 2, lineStyle: 'solid', locked: false, ...overrides }
}

/** A render context over the mock candles. */
export function renderContext(overrides: Partial<RenderContext> = {}): RenderContext {
  return { candles, precision: 2, isSelected: () => false, isHovered: () => false, ...overrides } as RenderContext
}

/** A drawing layer on the mock candles and viewport, magnet and crosshair off. */
export function newLayer(): { layer: DrawingLayer; frame: SurfaceFrame } {
  const surface = frame()
  const layer = new DrawingLayer({ getCandles: () => candles, intervalMs: HOUR })
  ;(layer as unknown as { baseFrame: SurfaceFrame }).baseFrame = surface
  layer.setMagnet(false)
  // No crosshair or time tags: they print local times.
  layer.setCrosshairSuppressed(true)
  return { layer, frame: surface }
}
