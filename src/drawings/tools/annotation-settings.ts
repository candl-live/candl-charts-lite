import type { AnnotationWrapSettings, DrawingPoint, ScreenPin } from '../types'
import { isScreenPin, setPinned } from './annotation-shared'
import type { CheckboxRow, TextRow, TextStyleRow } from './types'

// The settings rows the annotation tools share (see each tool's `settings`).
// Apart from annotation-shared because settings-kit imports that one.
//
// Row ids follow the stand-in spec annotations had before they declared
// their own ('text-style', 'text', 'background', 'line'), so templates saved
// then still apply.

type TextToolbar = TextStyleRow<unknown>['toolbar']

/** The text's colour, size, bold and italic (the drawing's own textColor,
 *  fontSize, bold, italic), with text wrap when `wrap`. */
export function annotationTextStyleRow<D>(toolbar: TextToolbar, wrap = false): TextStyleRow<D> {
  const row: TextStyleRow<D> = { type: 'textStyle', id: 'text-style', label: 'Text', toolbar }
  if (wrap) {
    // Text and Callout (AnnotationWrapSettings).
    const fields = (drawing: D) => drawing as unknown as AnnotationWrapSettings
    row.wrap = { get: (drawing) => fields(drawing).wrap, set: (drawing, value) => { fields(drawing).wrap = value } }
    row.wrapWidth = { get: (drawing) => fields(drawing).wrapWidth, set: (drawing, value) => { fields(drawing).wrapWidth = value } }
  }
  return row
}

/** The text itself. */
export function annotationTextRow<D>(): TextRow<D> {
  return { type: 'text', id: 'text', label: 'Text', placeholder: 'Add text' }
}

/** The usual toggle-anchor: pinned to the screen, or to its price and
 *  time. A toolbar button too. */
export function pinRow<D extends { id: string; point: DrawingPoint; pinned?: ScreenPin }>(): CheckboxRow<D> {
  return {
    type: 'checkbox',
    id: 'pinned',
    label: 'Pin to screen',
    toolbar: true,
    value: { get: (drawing) => isScreenPin(drawing.pinned), set: (drawing, on) => setPinned(drawing, on) },
  }
}
