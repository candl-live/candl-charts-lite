/**
 * Drawing template shapes. A drawing template carries settings only, never
 * geometry (points, anchors, createdIntervalMs) or per-drawing identity
 * (id, name, locked); applying one restyles an existing drawing in place.
 */
import type {
  DrawingKind,
  DrawingLineStyle,
  FibonacciLevel,
  IntervalVisibility,
  ResolutionVisibility,
  WaveDegree,
} from '../drawings/types'

export type FibonacciTemplateKind =
  | 'fibonacci-retracement' | 'fibonacci-extension' | 'fibonacci-time-zones'
  | 'fibonacci-speed-fan' | 'fibonacci-channel' | 'fibonacci-circle' | 'fibonacci-time-extension' | 'fibonacci-wedge'

/** Elliott settings are kind-agnostic, so one template fits all five wave kinds. */
export interface ElliottTemplateSettings {
  lineColor: string
  lineOpacity: number
  lineWidth: number
  lineStyle: DrawingLineStyle
  degree: WaveDegree
  linesHidden: boolean
  intervalVisibility: IntervalVisibility
  /** Absent: intervalVisibility governs (see DrawingLayer.isVisibleNow). */
  resolutionVisibility?: ResolutionVisibility
}

export interface FibonacciTemplateSettings {
  lineColor: string
  lineOpacity: number
  lineWidth: number
  lineStyle: DrawingLineStyle
  levels: FibonacciLevel[]
  multicolor: boolean
  fillColor?: string
  fillOpacity?: number
  fillsHidden: boolean
  linesHidden: boolean
  /** Retracement, extension and channel only — the other Fibonacci tools have no extend. */
  extendLeft?: boolean
  extendRight?: boolean
}

/**
 * Every other tool's settings: its settings rows' values by row id (see
 * ToolSettings in drawings/tools/types and templateValues in settings-kit).
 * Rows the tool no longer has are ignored on apply, and rows the template
 * lacks keep the drawing's value, so a tool can gain settings without
 * breaking the templates saved before.
 */
export type ToolTemplateSettings = Record<string, unknown>

export type DrawingTemplatePayload =
  | { family: 'elliott'; settings: ElliottTemplateSettings }
  | { family: 'fibonacci'; drawingKind: FibonacciTemplateKind; settings: FibonacciTemplateSettings }
  /** One kind's template fits only that kind. */
  | { family: 'tool'; drawingKind: DrawingKind; settings: ToolTemplateSettings }

export type DrawingTemplateFamily = DrawingTemplatePayload['family']

export type TemplateErrorCode =
  | 'not-json'
  | 'not-a-template'
  | 'unsupported-version'
  | 'wrong-type'
  | 'invalid-payload'
  | 'wrong-drawing-kind'

export interface TemplateError {
  code: TemplateErrorCode
  message: string
}

export type TemplateResult<T> = { ok: true; value: T } | { ok: false; error: TemplateError }

export function templateError<T>(code: TemplateErrorCode, message: string): TemplateResult<T> {
  return { ok: false, error: { code, message } }
}
