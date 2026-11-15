import type { IntervalVisibility } from '../../chart/interval-visibility'
import type { ResolutionVisibility } from '../../chart/resolution-visibility'
import type { DrawingPoint } from './common'
import type { DrawingBase } from './drawing-base'

/**
 * The 15 Elliott wave degrees (R.N. Elliott's standard scale, largest to
 * smallest), each with its own numbering alphabet + label decoration. Three
 * repeating "families" of 3 (circled / parenthesized / plain) share the same
 * numeral alphabet — e.g. Supermillennium/Primary/Micro all render impulse
 * points as circled 1-5 — so degree groups are visually distinguished mainly
 * by which family a chart is using at a given zoom, same as the usual layout
 * table (Prechter & Frost, "Elliott Wave Principle").
 */
export type WaveDegree =
  | 'supermillennium' | 'millennium' | 'submillennium'
  | 'grand-supercycle' | 'supercycle' | 'cycle'
  | 'primary' | 'intermediate' | 'minor'
  | 'minute' | 'minuette' | 'subminuette'
  | 'micro' | 'submicro' | 'miniscule'

/** Impulse numerals 1-5 / I-V / i-v; corrective letters follow: arabic -> A-C, either roman style -> a-c. */
export type WaveNumeralStyle = 'arabic' | 'roman-upper' | 'roman-lower'
/** How a label is decorated: a filled badge, "(x)", or bare "x". */
export type WaveBadgeStyle = 'circled' | 'parenthesized' | 'plain'

export interface WaveDegreeDef {
  id: WaveDegree
  name: string
  numeralStyle: WaveNumeralStyle
  badgeStyle: WaveBadgeStyle
  /** Label font size in px. Steps down by 2px with each numeral-alphabet
   * family (see class doc above) so a smaller/finer degree renders a
   * smaller label, matching the default 'minor' degree to the historical
   * fixed 14px size (bumped +2px from the original 12px across every
   * degree on 2026-09-08 for readability). */
  fontSizePx: number
}

/** Largest to smallest, exactly matching the standard reference table. */
export const WAVE_DEGREES: readonly WaveDegreeDef[] = [
  { id: 'supermillennium', name: 'Supermillennium', numeralStyle: 'arabic', badgeStyle: 'circled', fontSizePx: 18 },
  { id: 'millennium', name: 'Millennium', numeralStyle: 'arabic', badgeStyle: 'parenthesized', fontSizePx: 18 },
  { id: 'submillennium', name: 'Submillennium', numeralStyle: 'arabic', badgeStyle: 'plain', fontSizePx: 18 },
  { id: 'grand-supercycle', name: 'Grand Supercycle', numeralStyle: 'roman-upper', badgeStyle: 'circled', fontSizePx: 16 },
  { id: 'supercycle', name: 'Supercycle', numeralStyle: 'roman-upper', badgeStyle: 'parenthesized', fontSizePx: 16 },
  { id: 'cycle', name: 'Cycle', numeralStyle: 'roman-upper', badgeStyle: 'plain', fontSizePx: 16 },
  { id: 'primary', name: 'Primary', numeralStyle: 'arabic', badgeStyle: 'circled', fontSizePx: 14 },
  { id: 'intermediate', name: 'Intermediate', numeralStyle: 'arabic', badgeStyle: 'parenthesized', fontSizePx: 14 },
  { id: 'minor', name: 'Minor', numeralStyle: 'arabic', badgeStyle: 'plain', fontSizePx: 14 },
  { id: 'minute', name: 'Minute', numeralStyle: 'roman-lower', badgeStyle: 'circled', fontSizePx: 12 },
  { id: 'minuette', name: 'Minuette', numeralStyle: 'roman-lower', badgeStyle: 'parenthesized', fontSizePx: 12 },
  { id: 'subminuette', name: 'Subminuette', numeralStyle: 'roman-lower', badgeStyle: 'plain', fontSizePx: 12 },
  { id: 'micro', name: 'Micro', numeralStyle: 'arabic', badgeStyle: 'circled', fontSizePx: 10 },
  { id: 'submicro', name: 'Submicro', numeralStyle: 'arabic', badgeStyle: 'parenthesized', fontSizePx: 10 },
  { id: 'miniscule', name: 'Miniscule', numeralStyle: 'arabic', badgeStyle: 'plain', fontSizePx: 10 },
]

export const WAVE_DEGREE_BY_ID: Record<WaveDegree, WaveDegreeDef> = Object.fromEntries(
  WAVE_DEGREES.map((degree) => [degree.id, degree]),
) as Record<WaveDegree, WaveDegreeDef>

interface ElliottWaveBase extends DrawingBase {
  /** Grows by one on each click until it reaches the tool's required count
   *  (see ELLIOTT_POINT_COUNT), then the drawing commits. points[0] is the
   *  wave origin (labelled "0", shown only on hover); points[1..] carry the
   *  degree's impulse numerals or corrective letters. */
  points: DrawingPoint[]
  degree: WaveDegree
  intervalVisibility: IntervalVisibility
  /** The chart interval (ms) this wave was drawn on — the reference point intervalVisibility compares the current chart interval against. */
  createdIntervalMs: number
  /** Per-resolution-band visibility, set once the settings dialog's
   *  Visibility tab is touched. Takes over from intervalVisibility when
   *  present; absent means intervalVisibility still governs (see isVisibleNow). */
  resolutionVisibility?: ResolutionVisibility
  /** Connecting line off; wave-point labels keep painting. Absent means on,
   *  so persisted drawings keep their line. */
  linesHidden?: boolean
}

export interface ElliottImpulseDrawing extends ElliottWaveBase {
  kind: 'elliott-impulse'
}

export interface ElliottCorrectiveDrawing extends ElliottWaveBase {
  kind: 'elliott-corrective'
}

/** 5-point corrective structure (contracting/expanding/running triangle), A-B-C-D-E. */
export interface ElliottTriangleDrawing extends ElliottWaveBase {
  kind: 'elliott-triangle'
}

/** Two corrective legs joined by one X wave: W-X-Y. */
export interface ElliottDoubleComboDrawing extends ElliottWaveBase {
  kind: 'elliott-double-combo'
}

/** Three corrective legs joined by two X waves: W-X-Y-X-Z (the connector
 *  label "X" is conventionally reused for both joins, per Elliott notation). */
export interface ElliottTripleComboDrawing extends ElliottWaveBase {
  kind: 'elliott-triple-combo'
}

export type ElliottWaveDrawing =
  | ElliottImpulseDrawing
  | ElliottCorrectiveDrawing
  | ElliottTriangleDrawing
  | ElliottDoubleComboDrawing
  | ElliottTripleComboDrawing

/** Origin point + this many labelled points (impulse: 1-2-3-4-5, corrective:
 *  A-B-C, triangle: A-B-C-D-E, double combo: W-X-Y, triple combo: W-X-Y-X-Z). */
export const ELLIOTT_POINT_COUNT: Record<ElliottWaveDrawing['kind'], number> = {
  'elliott-impulse': 6,
  'elliott-corrective': 4,
  'elliott-triangle': 6,
  'elliott-double-combo': 4,
  'elliott-triple-combo': 6,
}

const ARABIC_IMPULSE = ['1', '2', '3', '4', '5']
const ROMAN_UPPER_IMPULSE = ['I', 'II', 'III', 'IV', 'V']
const ROMAN_LOWER_IMPULSE = ['i', 'ii', 'iii', 'iv', 'v']
const UPPER_CORRECTIVE = ['A', 'B', 'C']
const LOWER_CORRECTIVE = ['a', 'b', 'c']
const UPPER_TRIANGLE = ['A', 'B', 'C', 'D', 'E']
const LOWER_TRIANGLE = ['a', 'b', 'c', 'd', 'e']
const UPPER_DOUBLE_COMBO = ['W', 'X', 'Y']
const LOWER_DOUBLE_COMBO = ['w', 'x', 'y']
const UPPER_TRIPLE_COMBO = ['W', 'X', 'Y', 'X', 'Z']
const LOWER_TRIPLE_COMBO = ['w', 'x', 'y', 'x', 'z']

/** The label set for points[1..], per the wave's kind + degree numeral style.
 *  Every non-impulse kind is letter-based (like the usual layout table's "3's
 *  against the trend" column) — arabic-family degrees uppercase, either
 *  roman family lowercase — just extended/renamed per pattern. */
export function waveLabelsFor(kind: ElliottWaveDrawing['kind'], numeralStyle: WaveNumeralStyle): readonly string[] {
  const upper = numeralStyle === 'arabic'
  if (kind === 'elliott-impulse') {
    return upper ? ARABIC_IMPULSE : numeralStyle === 'roman-upper' ? ROMAN_UPPER_IMPULSE : ROMAN_LOWER_IMPULSE
  }
  if (kind === 'elliott-triangle') return upper ? UPPER_TRIANGLE : LOWER_TRIANGLE
  if (kind === 'elliott-double-combo') return upper ? UPPER_DOUBLE_COMBO : LOWER_DOUBLE_COMBO
  if (kind === 'elliott-triple-combo') return upper ? UPPER_TRIPLE_COMBO : LOWER_TRIPLE_COMBO
  return upper ? UPPER_CORRECTIVE : LOWER_CORRECTIVE
}
