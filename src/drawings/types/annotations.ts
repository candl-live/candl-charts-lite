import type { DrawingPoint } from './common'
import type { DrawingBase } from './drawing-base'

/** The text an annotation carries and how it's typed. */
export interface AnnotationTextStyle {
  /** What the user typed: newlines are kept, length is capped (MAX_ANNOTATION_TEXT). */
  text: string
  textColor: string
  /** Font size in px. */
  fontSize: number
  bold: boolean
  italic: boolean
}

/** Longest text an annotation keeps. */
export const MAX_ANNOTATION_TEXT = 2000

// The settings dialogs' extras (see the annotation tools' `settings`): all
// optional and absent on a new drawing, so older saves render as before.

/** Text wrapped to a set width (Text, Callout). */
export interface AnnotationWrapSettings {
  /** Wrap at `wrapWidth`; absent or false: the tool's own maximum width. */
  wrap?: boolean
  /** px; absent: DEFAULT_WRAP_WIDTH. */
  wrapWidth?: number
}

/** Where a drawing pinned to the screen sits: fractions (0–1) of its pane's
 *  plot width and height. Absent: it's anchored to its price and time. */
export interface ScreenPin {
  x: number
  y: number
}

/** Plain text at a point: its top-left. Background and border optional. */
export interface TextDrawing extends DrawingBase, AnnotationTextStyle, AnnotationWrapSettings {
  kind: 'text'
  point: DrawingPoint
  /** Background (fill) and border (line colour) on. */
  boxed: boolean
  fillColor: string
  fillOpacity: number
  /** Background on; absent: `boxed`. */
  background?: boolean
  /** Border (in the line colour) on; absent: `boxed`. */
  border?: boolean
  /** Pinned to the screen (the usual toggle-anchor). */
  pinned?: ScreenPin
}

/** A pin at a point; its text shows as a card on hover or selection. */
export interface NoteDrawing extends DrawingBase, AnnotationTextStyle {
  kind: 'note'
  point: DrawingPoint
  fillColor: string
  fillOpacity: number
  /** The card's background tint on; absent: on. */
  background?: boolean
  /** The card's border on; absent: on. */
  border?: boolean
  /** The card's border colour; absent: the marker's (line) colour. */
  borderColor?: string
  /** Pinned to the screen (the usual toggle-anchor). */
  pinned?: ScreenPin
}

/** A text bubble at b with a leader arrow pointing at a. */
export interface CalloutDrawing extends DrawingBase, AnnotationTextStyle, AnnotationWrapSettings {
  kind: 'callout'
  a: DrawingPoint
  b: DrawingPoint
  fillColor: string
  fillOpacity: number
}

/** A speech bubble whose tail points at a point; collapsed to one line until hovered or selected. */
export interface CommentDrawing extends DrawingBase, AnnotationTextStyle {
  kind: 'comment'
  point: DrawingPoint
  fillColor: string
  fillOpacity: number
}

/** A tag printing the price at its point; its background is the line colour. */
export interface PriceLabelDrawing extends DrawingBase {
  kind: 'price-label'
  point: DrawingPoint
  /** Absent: readable on the background. */
  textColor?: string
  /** px; absent: 12. */
  fontSize?: number
  bold?: boolean
  italic?: boolean
  /** The background's opacity; absent: 1. */
  fillOpacity?: number
  /** Absent: no border. */
  borderColor?: string
}

/** A pole up to a point topped by a sign: its optional text and the point's date. */
export interface SignpostDrawing extends DrawingBase, AnnotationTextStyle {
  kind: 'signpost'
  point: DrawingPoint
  fillColor: string
  fillOpacity: number
  /** Its height as a % of its pane (0 the bottom, 100 the top), as
   *  the usual layout places signposts; absent: at its point's price. */
  position?: number
  /** Shown on the sign before its text; absent or '': none. */
  emoji?: string
}

/** A bullish or bearish arrow marker with its tip at a point. */
export interface ArrowMarkerDrawing extends DrawingBase {
  kind: 'arrow-marker-up' | 'arrow-marker-down'
  point: DrawingPoint
  /** Its label, past the arrow's tail while showLabel. */
  text?: string
  showLabel?: boolean
  /** Absent: the arrow's colour. */
  textColor?: string
  /** px; absent: 14. */
  fontSize?: number
  bold?: boolean
  italic?: boolean
}

/** A flag on a pole standing on a point, with optional text beside it. */
export interface FlagDrawing extends DrawingBase, AnnotationTextStyle {
  kind: 'flag'
  point: DrawingPoint
}

export type AnnotationDrawing =
  | TextDrawing
  | NoteDrawing
  | CalloutDrawing
  | CommentDrawing
  | PriceLabelDrawing
  | SignpostDrawing
  | ArrowMarkerDrawing
  | FlagDrawing
