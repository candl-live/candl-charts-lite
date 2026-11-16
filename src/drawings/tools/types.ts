import type { Candle } from '../../core/types'
import type { SurfaceFrame } from '../../surface/types'
import type { MenuEntry } from '../menu-types'
import type { Drawing, DrawingKind, DrawingLineStyle, DrawingPoint, DrawingStylePatch, LineEnd, TextHAlign, TextVAlign } from '../types'

/** Which part of a drawing a selection handle moves. */
export type HandleRole =
  | 'a'
  | 'b'
  | 'c'
  | 'target'
  | 'stop'
  | 'top-start'
  | 'top-mid'
  | 'top-end'
  | 'bottom-start'
  | 'bottom-mid'
  | 'bottom-end'
  | 'vertical'
  | 'horizontal'
  /** One handle per Elliott Wave point (ElliottWaveDrawing.points[index]). */
  | `point-${number}`
  // the earlier time, top the higher price), and a rotated rectangle's turn.
  | 'left'
  | 'right'
  | 'top'
  | 'bottom'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'rotate'

export interface ToolHandle {
  x: number
  y: number
  role: HandleRole
}

/** A multi-press placement's progress (parallel channel: baseline → width;
 *  Fibonacci extension: trend → retracement). Null for single-stage tools. */
export type DraftStage = string | null

/** The fields every new drawing starts with, in the order they're written. */
export interface NewDrawingBase {
  id: string
  lineColor: string
  lineOpacity: number
  lineWidth: number
  lineStyle: DrawingLineStyle
  locked: boolean
  pane?: string
}

export interface CreateContext {
  /** The chart interval (ms) at creation — Elliott waves are stamped with it. */
  intervalMs: number
  /** The active pane's frame (one-press tools size themselves from it). */
  frame: SurfaceFrame | null
  /** Canvas x of the press. */
  x: number
}

export interface RenderContext {
  candles: readonly Candle[]
  /** Decimals for the prices a drawing prints. */
  precision: number
  /** Whether the drawing is in the selection. */
  isSelected(): boolean
  /** Whether the pointer is over the drawing. */
  isHovered(): boolean
  /** Where the plot is clear of the drawing toolbar on the left (px); labels pinned to the left edge start past it. */
  leftInset?: number
}

/** The chart data handles and hit-testing can read (tools drawn from candles). */
export interface DataContext {
  candles: readonly Candle[]
}

export interface DraftContext {
  frame: SurfaceFrame | null
  /** The tool's own hasSize against the current frame. */
  hasSize(drawing: Drawing): boolean
}

/** Multi-press placement: what a press or a release does to a draft. */
export interface DraftBehaviour<D extends Drawing> {
  initialStage: DraftStage
  /** A press while the draft exists (after the draft followed the pointer). */
  press(draft: D, stage: DraftStage, context: DraftContext): { stage: DraftStage; commit: boolean }
  /** A release while the draft exists. Returns the next stage. */
  release(draft: D, stage: DraftStage, moved: boolean, context: DraftContext): DraftStage
  /**
   * Open-ended placement (the polyline). A draft that takes
   * any number of points has no last press, so the user ends it: a double-click
   * on the chart or Enter calls this (through DrawingLayer.finishDraft). The
   * tool drops the point that was following the pointer and says whether
   * what's left is a drawing (committed) or not (the draft is dropped).
   * Escape still cancels, as for every draft. Ending it by pressing a
   * particular spot (the polyline's first point) is just `press` committing.
   */
  finish?(draft: D, stage: DraftStage, context: DraftContext): boolean
}

/**
 * Where the inline text editor opens over a drawing, in its pane's canvas
 * coordinates (row 0 is the pane's top), and how it types.
 */
export interface TextEditAnchor {
  /** Left and top of the editing box. */
  x: number
  y: number
  /** CSS font the editor types in (the drawing's own). */
  font: string
  color: string
  align: 'left' | 'center' | 'right'
  /** The narrowest the editor gets, px. */
  minWidth: number
}

/**
 * A tool whose drawings carry text the user types (Text, Note, Callout…).
 * Declaring it is all a tool does to get the inline editor: placing one opens
 * it, double-clicking one reopens it, and its text is committed through `set`.
 */
export interface ToolTextHook<D extends Drawing> {
  get(drawing: D): string
  /** Stores already-capped text (see MAX_ANNOTATION_TEXT). */
  set(drawing: D, text: string): void
  anchor(drawing: D, frame: SurfaceFrame): TextEditAnchor
  /** Text is optional (Signpost, Flag): placing one doesn't open the editor
   *  (a double-click does), and committing none keeps the drawing. */
  optional?: boolean
}

/**
 * Everything specific to one drawing tool. The layer keeps the shared
 * machinery (panes, selection, dragging, snapping, history, persistence) and
 * asks the tool's module for the rest.
 */
export interface DrawingToolModule<D extends Drawing = Drawing> {
  kind: D['kind']
  /** Its name in the toolbar, menus and the Layers panel. */
  label: string
  /** Its icon's SVG body (24×24 grid). */
  icon: string
  /**
   * 'press': placed whole by one press. 'draft': follows the pointer until placed.
   * 'stroke' (the brush): drawn while the pointer is held.
   * The press creates the draft; every move while held passes `updateDraft`
   * the pointer's point, unsnapped (no magnet, time not rounded to a candle),
   * once it has travelled STROKE_MIN_STEP px on screen since the last one the
   * layer passed (the layer thins the stroke; the tool appends and may cap);
   * the release passes the last point and commits the draft if `hasSize`,
   * otherwise drops it. Hover never moves a stroke, and it has no `draft`.
   */
  placement: 'press' | 'draft' | 'stroke'
  create(base: NewDrawingBase, point: DrawingPoint, context: CreateContext): D
  /** Multi-press placement; absent: a drag, or two presses, from a to b. */
  draft?: DraftBehaviour<D>
  /** The draft follows the pointer to `point`. */
  updateDraft(drawing: D, point: DrawingPoint, stage: DraftStage): void
  /** Draws only part of a draft at some stages; true when it drew it. */
  renderDraft?(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, drawing: D, stage: DraftStage): boolean
  /** Big enough on screen to place. */
  hasSize(drawing: D, frame: SurfaceFrame): boolean
  /** Paints it; ctx arrives styled with the drawing's line colour, width, opacity and dash. */
  render(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, drawing: D, context: RenderContext): void
  /** The times it marks on the time axis while selected: the usual
   *  blue band between them, with a tag at each end. */
  axisTimes?(drawing: D): readonly number[]
  /**
   * The two times all its paint lies between, give or take its labels (see
   * OFFSCREEN_MARGIN): a chart scrolled far from both leaves it unpainted.
   * Null (or no hook) when it can reach further: a line extended to the
   * plot's edge, long text, anything drawn from the candles.
   */
  timeSpan?(drawing: D): readonly [number, number] | null
  handles(drawing: D, frame: SurfaceFrame, data?: DataContext): ToolHandle[]
  /** Moves the handle `role` to `point` (`start`: where the drag began;
   *  `frame`: the pane's, for handles whose geometry is on screen, e.g. a
   *  rotated rectangle's width and turn). */
  dragHandle(drawing: D, original: D, role: HandleRole, point: DrawingPoint, start: DrawingPoint, frame?: SurfaceFrame): void
  /** Translates the whole drawing from `original`. */
  move(drawing: D, original: D, deltaTime: number, deltaPrice: number): void
  hitTest(drawing: D, frame: SurfaceFrame, x: number, y: number, data?: DataContext): boolean
  /** The tool's own fields of a style patch (the shared ones are already applied). */
  applyStylePatch?(drawing: D, patch: DrawingStylePatch): void
  /** Whether a stored value (its base fields already checked) is a valid one of these. */
  isPersisted(value: Record<string, unknown>): boolean
  /** Backfills fields older saves lack. */
  normalize?(drawing: D): D
  /** Its drawings carry typed text: see ToolTextHook. */
  text?: ToolTextHook<D>
  /**
   * What its settings dialog shows, and what its editor toolbar and templates
   * are made of: see ToolSettings. Absent: a stand-in built from the drawing's
   * fields (line, fill, text), until its family declares its own.
   */
  settings?: ToolSettings<D>
  /** Its own items in the drawing's right-click menu (and the toolbar's More
   *  menu), after the shared ones: e.g. a Fibonacci tool's Reverse. */
  menuEntries?(drawing: D, context: ToolMenuContext<D>): MenuEntry[]
}

/** What a tool's menu items can do. */
export interface ToolMenuContext<D extends Drawing> {
  /** Changes the drawing (the menu's subject, selected) as one undo step. */
  edit(change: (drawing: D) => void): void
}

// ----- settings ------------------------------------------------------------
//
// A tool declares its settings dialog as data: the rows of its Style tab (and
// of a Text tab, if it has one), each bound to fields of its drawing. The one
// generic settings dialog draws them, previews every change
// live, and puts everything back on Cancel or commits it as one undo step on
// Ok. Calculated tools add an Inputs tab the same way. The Coordinates tab
// lists the drawing's points and the Visibility tab its per-interval
// visibility; both come for free. The same rows drive the floating editor
// toolbar (see ToolbarSpec in ./settings-kit: the first own-line row gives its
// colour, width and style buttons; a fill row its fill colour; a text-style
// row its text colour; checkbox rows marked `toolbar` become toggle buttons)
// and the tool's templates (every row but `text` and `group` is saved and
// applied by its id).
//
// Example, a channel with a middle line of its own:
//
//   settings: {
//     style: [
//       { type: 'line', id: 'line', label: 'Line' },
//       { type: 'line', id: 'middle', label: 'Middle line', toggle: 'midline',
//         fields: { color: 'midColor', width: 'midWidth', style: 'midStyle' } },
//       { type: 'fill', id: 'background', label: 'Background' },
//       { type: 'select', id: 'extend', label: 'Extend', value: extendField(), options: EXTEND_OPTIONS },
//     ],
//     text: TEXT_TAB_ROWS,
//   }
//
// Row ids are what templates are keyed by. Templates saved before a family
// declared its spec carry the stand-in's ids (fallbackSettings: 'line', 'fill'
// or 'background', 'midline', 'text-style', 'text'), so reuse those ids for
// the same settings or saved templates stop applying to them.
//
// Fields a row binds are written straight onto the drawing (values clamped to
// the row's bounds), so a new setting is: an optional field on the drawing's
// type (absent on a new drawing, so saved drawings and the golden traces keep
// rendering as before), a row here, and the render reading it.

/** The keys of D whose values are V (optional ones included). */
export type FieldOf<D, V> = { [K in keyof D]-?: NonNullable<D[K]> extends V ? K : never }[keyof D] & string

/**
 * One value a row reads and writes: a field's key, or get/set for a value
 * stored some other way (spread over two fields, inverted, defaulted from
 * another field). `get` may return undefined: the row's default stands in.
 */
export type SettingsField<D, V> = FieldOf<D, V> | { get(drawing: D): V | undefined; set(drawing: D, value: V): void }

export interface SettingsOption<V extends string | number = string | number> {
  value: V
  label: string
}

interface SettingsRowBase {
  /** Unique within the tool: names the row's value in templates and the DOM. */
  id: string
  label: string
  /** False: left out of templates (a position's entry, target and stop
   *  prices: per drawing, like its points). */
  template?: false
}

/** A section heading. */
export interface GroupRow {
  type: 'group'
  label: string
}

/** Colour (with opacity), width and line style in one control. */
export interface LineRow<D> extends SettingsRowBase {
  type: 'line'
  /** Absent: the drawing's own line (lineColor, lineWidth, lineStyle, lineOpacity). */
  fields?: {
    color: SettingsField<D, string>
    width: SettingsField<D, number>
    style: SettingsField<D, DrawingLineStyle>
    /** Absent: no opacity slider. */
    opacity?: SettingsField<D, number>
  }
  /** A checkbox before the label that turns this line on and off. */
  toggle?: SettingsField<D, boolean>
  /** Arrow or plain at each end (the "line ends" selects). */
  ends?: { left: SettingsField<D, LineEnd>; right: SettingsField<D, LineEnd> }
  /** Which of its parts the editor toolbar shows. Default: all three for the
   *  first row bound to the drawing's own line, none for any other; false: none. */
  toolbar?: false | ReadonlyArray<'color' | 'width' | 'style'>
}

/** A fill: colour and opacity, optionally with an on/off checkbox. */
export interface FillRow<D> extends SettingsRowBase {
  type: 'fill'
  /** Absent: the drawing's fillColor and fillOpacity. */
  fields?: { color: SettingsField<D, string>; opacity: SettingsField<D, number> }
  /** Absent: always on. */
  toggle?: SettingsField<D, boolean>
  /** Its colour in the editor toolbar (default true for the first fill row). */
  toolbar?: boolean
  /** Its toggle as a button in the editor toolbar too, named after the row. */
  toolbarToggle?: boolean
}

/** A lone colour (labels, a marker), optionally with opacity and a checkbox. */
export interface ColorRow<D> extends SettingsRowBase {
  type: 'color'
  color: SettingsField<D, string>
  opacity?: SettingsField<D, number>
  toggle?: SettingsField<D, boolean>
  /** Its colour as the editor toolbar's line colour (a marker's colour, where
   *  the tool has no line row): used when no line row claims the toolbar. */
  toolbar?: boolean
}

export interface CheckboxRow<D> extends SettingsRowBase {
  type: 'checkbox'
  value: SettingsField<D, boolean>
  /** Also a toggle button in the editor toolbar. */
  toolbar?: boolean
}

export interface SelectRow<D> extends SettingsRowBase {
  type: 'select'
  value: SettingsField<D, string | number>
  options: readonly SettingsOption[]
  /** What an unset value reads as (absent: the first option). */
  default?: string | number
}

export interface NumberRow<D> extends SettingsRowBase {
  type: 'number'
  value: SettingsField<D, number>
  min?: number
  max?: number
  step?: number
  /** Shown after the input ("px", "%", "bars"). */
  unit?: string
  /** Absent: `min`, else 0. */
  default?: number
  /** A price: shown at the market's price precision, stepping by its tick. */
  price?: boolean
}

/** The text itself (a textarea). Never part of a template. */
export interface TextRow<D> extends SettingsRowBase {
  type: 'text'
  /** Absent: the drawing's `text`. */
  value?: SettingsField<D, string>
  placeholder?: string
}

/** Text colour, size, bold, italic and (when bound) alignment. */
export interface TextStyleRow<D> extends SettingsRowBase {
  type: 'textStyle'
  /** Absent: the drawing's textColor, fontSize, bold and italic. */
  fields?: {
    color: SettingsField<D, string>
    size: SettingsField<D, number>
    bold: SettingsField<D, boolean>
    italic: SettingsField<D, boolean>
  }
  /** Text alignment selects, shown only for what's bound. */
  vertical?: SettingsField<D, TextVAlign>
  horizontal?: SettingsField<D, TextHAlign>
  /** What an unset alignment reads as (default top / center: the renderer's too). */
  defaults?: { vertical?: TextVAlign; horizontal?: TextHAlign }
  /** Text wrap on/off and its width in px (boxed text tools), shown when bound. */
  wrap?: SettingsField<D, boolean>
  wrapWidth?: SettingsField<D, number>
  /** Which of its parts the editor toolbar shows (default: the colour).
   *  Bold and italic show only for tools typed in place (the host's text editor). */
  toolbar?: false | ReadonlyArray<'color' | 'size' | 'bold' | 'italic'>
}

/** One row of a levels table. */
export interface LevelSetting {
  on: boolean
  /** The coefficient (0.618), or an index for levels named by `label`. */
  value: number
  color: string
  width?: number
  style?: DrawingLineStyle
  /** Shown instead of the value, read-only (a Gann angle's "1×2"). */
  label?: string
}

/** A table of levels (pitchforks, Gann, Fibonacci): per level a checkbox, its
 *  coefficient, colour, and optionally width and style. */
export interface LevelsRow<D> extends SettingsRowBase {
  type: 'levels'
  value: SettingsField<D, LevelSetting[]>
  /** Coefficients typed in (default) or shown read-only. */
  editableValues?: boolean
  /** Per-level width and style columns. */
  width?: boolean
  style?: boolean
}

/** Several on/off choices in one row (a line's Stats: price range, bars…). */
export interface ChecklistRow<D> extends SettingsRowBase {
  type: 'checklist'
  /** The chosen options' values, in the options' order. */
  value: SettingsField<D, string[]>
  options: readonly SettingsOption<string>[]
}

export type SettingsRow<D> =
  | GroupRow
  | LineRow<D>
  | FillRow<D>
  | ColorRow<D>
  | CheckboxRow<D>
  | SelectRow<D>
  | NumberRow<D>
  | TextRow<D>
  | TextStyleRow<D>
  | LevelsRow<D>
  | ChecklistRow<D>

/** One row of the Coordinates tab. Without `time` it edits a price only (a
 *  horizontal line); without `price`, a time only (`#n (bar)`). */
export interface CoordinatePoint {
  time?: number
  price?: number
}

/** The drawing's points as the Coordinates tab lists them (#1, #2…). */
export interface SettingsCoordinates<D> {
  get(drawing: D): CoordinatePoint[]
  /** Moves point `index`; only the parts in `point` change. */
  set(drawing: D, index: number, point: CoordinatePoint): void
  /** What the rows call their parts (absent: "price" and "bar"), e.g. a
   *  Signpost's `#1 (vertical position %, time)`. */
  labels?: { price?: string; time?: string }
}

export interface ToolSettings<D> {
  /** The Inputs tab (calculated tools: regression, VWAP, volume profile…),
   *  shown first; absent: none. */
  inputs?: ReadonlyArray<SettingsRow<D>>
  /** The Style tab, top to bottom (empty: no Style tab, e.g. the Text tool). */
  style: ReadonlyArray<SettingsRow<D>>
  /** The Text tab; absent: none. */
  text?: ReadonlyArray<SettingsRow<D>>
  /** Absent: found on the drawing (a, b, c, d, point, anchor, points[],
   *  a lone price or time). False: no Coordinates tab. */
  coordinates?: SettingsCoordinates<D> | false
}

/** The drawing type for a kind (positions share one type for two kinds). */
export type DrawingOf<K extends DrawingKind> = Drawing extends infer D
  ? D extends Drawing ? (K extends D['kind'] ? D : never) : never
  : never
