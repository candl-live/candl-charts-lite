import { ensureStyleElement } from '../html'
import { ensureKitStyle } from './style'

// The bar over a selection, the drawings' colour palette and the drawing settings window, in
// candl.live's sizes: a 40 px bar 6 px / 7 px in with 28 px buttons; a 220 px palette; a 460 px
// window 16 px in, 32 px fields, rows 40 high with 120 px labels, tabs under a line.
const STYLE = `
.candl-ui { --cb-slider-rest: #626267; }
.candl-ui[data-theme="light"] { --cb-slider-rest: #c7cbd3; }
.candl-selbar { position: absolute; z-index: 30; min-height: 40px; padding: 6px 7px; display: flex; align-items: center; gap: 4px; border-radius: 4px; background: var(--cb-bg); color: var(--cb-muted); box-shadow: var(--cb-shadow); white-space: nowrap; font-size: 14px; line-height: normal; max-width: calc(100% - 16px); overflow-x: auto; scrollbar-width: none; }
.candl-selbar::-webkit-scrollbar { display: none; }
.candl-selbar[hidden] { display: none; }
.candl-selbar button { min-width: 36px; height: 28px; padding: 2px 9px; flex: none; display: inline-flex; align-items: center; justify-content: center; gap: 6px; border: 0; border-radius: 4px; background: transparent; color: var(--cb-muted); font: inherit; font-size: 14px; cursor: pointer; }
.candl-selbar button:hover { background: var(--cb-fill); color: var(--cb-fg); }
.candl-selbar button[aria-pressed="true"] { background: color-mix(in srgb, var(--cb-accent) 16%, transparent); color: var(--cb-accent-text); }
.candl-selbar button[aria-pressed="true"]:hover { background: color-mix(in srgb, var(--cb-accent) 24%, transparent); }
.candl-selbar button:focus-visible { outline: 2px solid var(--cb-ring); outline-offset: -2px; }
.candl-selbar svg { width: 24px; height: 24px; flex: none; }
.candl-selbar .is-icon { min-width: 34px; padding-inline: 8px; }
.candl-selbar .is-grip { min-width: 36px; width: 36px; padding: 8px; cursor: grab; touch-action: none; }
.candl-selbar .is-grip:active { cursor: grabbing; }
.candl-selbar .is-colour { min-width: 32px; width: 32px; padding: 4px; }
.candl-selbar .is-colour span { width: 20px; height: 20px; display: grid; place-items: center; border-radius: 4px; background: var(--pill); color: #ffffff; font-size: 12px; font-weight: 600; }
.candl-dcolour { position: fixed; z-index: 1100; width: 220px; padding: 12px; background: var(--cb-bg); color: var(--cb-fg); border-radius: 4px; box-shadow: var(--cb-shadow); font-size: 14px; line-height: normal; }
.candl-dcolour-head { min-height: 28px; margin-bottom: 10px; display: flex; align-items: center; justify-content: space-between; gap: 12px; font-weight: 500; }
.candl-dcolour-grid { display: grid; grid-template-columns: repeat(8, 19px); justify-content: center; gap: 3px; margin-bottom: 22px; }
.candl-dcolour-grid button { width: 19px; height: 19px; padding: 0; border: 0; border-radius: 4px; background: var(--swatch); cursor: pointer; outline: 0 solid transparent; outline-offset: 2px; }
.candl-dcolour-grid button:hover { transform: scale(1.08); }
.candl-dcolour-grid button[aria-selected="true"] { outline-width: 2px; outline-color: var(--cb-fg); }
.candl-dcolour-opacity input { width: 100%; margin: 0; accent-color: var(--cb-accent); }
.candl-dcolour-opacity div { margin-top: 10px; display: flex; justify-content: space-between; gap: 12px; }
.candl-dcolour-done { margin-top: 18px; display: flex; justify-content: flex-end; }
.candl-dset { position: absolute; z-index: 55; width: min(460px, calc(100% - 24px)); max-height: calc(100% - 16px); padding: 16px; display: flex; flex-direction: column; overflow: auto; background: var(--cb-bg); color: var(--cb-muted); border-radius: 4px; box-shadow: var(--cb-shadow); font-size: 16px; line-height: normal; }
.candl-dset-head { margin-bottom: 12px; display: flex; align-items: center; gap: 8px; cursor: grab; user-select: none; -webkit-user-select: none; }
.candl-dset-head:active { cursor: grabbing; }
.candl-dset-head strong { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--cb-fg); font-size: 16px; font-weight: 500; }
.candl-dset-head .candl-icon-button:last-child { margin-left: auto; }
.candl-dset-tabs { flex: none; margin-bottom: 12px; display: flex; align-items: center; gap: 16px; border-bottom: 1px solid var(--cb-border); }
.candl-dset-tabs button { height: 32px; margin-bottom: -1px; padding: 0 2px; border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--cb-muted); font: inherit; font-size: 13px; cursor: pointer; }
.candl-dset-tabs button:hover { color: var(--cb-fg); }
.candl-dset-tabs button[aria-selected="true"] { border-bottom-color: var(--cb-fg); color: var(--cb-fg); font-weight: 500; }
.candl-dset-body { min-height: 0; max-height: min(56vh, 520px); overflow-y: auto; }
.candl-dset-row { min-height: 40px; margin-bottom: 8px; display: grid; grid-template-columns: 120px 1fr; align-items: center; gap: 12px; }
.candl-dset-row.is-wide { grid-template-columns: 1fr; }
.candl-dset-label { color: var(--cb-fg); font-size: 14px; }
.candl-dset-group { margin: 4px 0 8px; color: var(--cb-hint); font-size: 12px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; }
.candl-dset-controls { min-width: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.candl-dset-swatch { width: 32px; height: 32px; padding: 0; flex: none; border: 0; border-radius: 4px; background: var(--pill); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--cb-fg) 18%, transparent); cursor: pointer; }
.candl-dset-swatch:focus-visible { outline: 2px solid var(--cb-ring); outline-offset: 2px; }
.candl-dset-select { position: relative; min-width: 72px; height: 32px; display: flex; align-items: center; border-radius: 4px; background: var(--cb-fill); }
.candl-dset-controls .candl-dset-select { flex: 1 1 72px; }
.candl-dset-select select { width: 100%; height: 100%; padding: 0 30px 0 10px; appearance: none; -webkit-appearance: none; border: 0; outline: 0; border-radius: inherit; background: transparent; color: var(--cb-fg); font: inherit; font-size: 14px; cursor: pointer; }
.candl-dset-select select:focus-visible { box-shadow: inset 0 0 0 2px var(--cb-ring); }
.candl-dset-select option { background: var(--cb-bg); color: var(--cb-fg); }
.candl-dset-select svg { position: absolute; right: 9px; width: 16px; height: 16px; color: var(--cb-muted); pointer-events: none; }
.candl-dset :is(.candl-dset-number, textarea, .candl-dset-coord input) { height: 32px; padding: 0 8px; border: 1px solid color-mix(in srgb, var(--cb-fg) 16%, transparent); border-radius: 4px; background: var(--cb-fill); color: var(--cb-fg); font: inherit; font-size: 13px; }
.candl-dset .candl-dset-number { width: 84px; }
.candl-dset .candl-dset-number.is-price { width: 120px; font-variant-numeric: tabular-nums; }
.candl-dset textarea { width: 100%; height: auto; min-height: 72px; padding: 8px; resize: vertical; }
.candl-dset :is(input, textarea, select):focus-visible { outline: 2px solid var(--cb-ring); outline-offset: 1px; }
.candl-dset-unit { color: var(--cb-muted); font-size: 13px; }
.candl-dset-toggle { width: 32px; height: 32px; padding: 0; display: grid; place-items: center; border: 0; border-radius: 4px; background: transparent; color: var(--cb-muted); font: inherit; cursor: pointer; }
.candl-dset-toggle:hover { background: var(--cb-fill); color: var(--cb-fg); }
.candl-dset-toggle[aria-pressed="true"] { background: color-mix(in srgb, var(--cb-accent) 16%, transparent); color: var(--cb-accent-text); }
.candl-dset-checklist { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 12px; }
.candl-dset-levels { margin-bottom: 12px; display: flex; flex-direction: column; gap: 6px; }
.candl-dset-level { display: flex; align-items: center; gap: 6px; }
.candl-dset-level > span { width: 84px; color: var(--cb-fg); font-size: 13px; }
.candl-dset .candl-check input { border: 1px solid color-mix(in srgb, var(--cb-fg) 36%, transparent); border-radius: 4px; background: transparent; }
.candl-dset .candl-check input:checked { border-color: var(--cb-accent); background: var(--cb-accent); }
.candl-dset .candl-check input:checked::after { left: 4px; top: 1px; width: 4px; height: 8px; border: solid #ffffff; border-width: 0 1px 1px 0; }
.candl-dset-coords { display: flex; flex-direction: column; gap: 10px; }
.candl-dset-coord { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); align-items: center; gap: 4px 8px; }
.candl-dset-coord.is-single { grid-template-columns: minmax(0, 1fr); }
.candl-dset-coord > span { grid-column: 1 / -1; color: var(--cb-muted); font-size: 13px; }
.candl-dset-coord input { width: 100%; }
.candl-dset-coord input[aria-invalid="true"] { border-color: var(--cb-down); }
.candl-dset-error { margin: 8px 0 0; color: var(--cb-down); font-size: 12px; }
.candl-dset-error[hidden] { display: none; }
.candl-dset-vis { min-height: 32px; margin-bottom: 10px; display: flex; align-items: center; }
.candl-dset-band { display: grid; grid-template-columns: 100px 46px 1fr 46px; gap: 10px; }
.candl-dset-band.is-current .candl-check { color: var(--cb-accent-text); }
.candl-dset-band input[type="number"] { width: 100%; min-width: 0; height: 28px; padding: 0 4px; appearance: textfield; -moz-appearance: textfield; border: 1px solid color-mix(in srgb, var(--cb-fg) 16%, transparent); border-radius: 4px; background: var(--cb-fill); color: var(--cb-fg); font: inherit; font-size: 12px; font-variant-numeric: tabular-nums; text-align: center; }
.candl-dset-band input[type="number"]::-webkit-inner-spin-button, .candl-dset-band input[type="number"]::-webkit-outer-spin-button { margin: 0; -webkit-appearance: none; }
.candl-dset-band input:disabled, .candl-dset-band [role="slider"]:disabled { opacity: 0.4; }
.candl-dset-slider { position: relative; height: 20px; }
.candl-dset-slider i { position: absolute; top: 50%; left: 0; right: 0; height: 4px; transform: translateY(-50%); border-radius: 4px; background: var(--cb-slider-rest); }
.candl-dset-slider b { position: absolute; top: 50%; height: 4px; transform: translateY(-50%); border-radius: 4px; background: var(--cb-accent); }
.candl-dset-slider [role="slider"] { position: absolute; top: 50%; width: 16px; height: 16px; margin: 0; padding: 0; border: 0; border-radius: 50%; background: var(--cb-accent); cursor: pointer; touch-action: none; transform: translate(-50%, -50%); }
.candl-dset-slider [role="slider"]:focus-visible { outline: 2px solid var(--cb-ring); outline-offset: 2px; }
.candl-dset-foot { flex: none; margin-top: 16px; padding-top: 14px; display: flex; align-items: center; justify-content: flex-end; gap: 8px; border-top: 1px solid var(--cb-border); }
@media (max-width: 720px) { .candl-dset { left: 50% !important; top: 50% !important; transform: translate(-50%, -50%); } }
`

export function ensureDrawingStyle(): void {
  ensureKitStyle()
  ensureStyleElement('candl-charts-selection', STYLE)
}
