import { ensureStyleElement } from '../html'
import { ensureTokens } from '../ui-tokens'

// The right-click menus, the dialogs and their controls, in candl.live's sizes and the bars'
// colours (ui-tokens.ts): menus 4 px in with 32 px rows and 14 px text; windows 16 px in with a
// 16 px medium title, 32 px fields and buttons, the accent for the main one; corners 4 px.
const STYLE = `
.candl-ui { --cb-fill: color-mix(in srgb, var(--cb-fg) 7%, transparent); --cb-fill-strong: color-mix(in srgb, var(--cb-fg) 13%, transparent); --cb-surface: #262626; --cb-down: #ff4d5e; }
.candl-ui[data-theme="light"] { --cb-surface: #ffffff; --cb-down: #db0e1e; }
.candl-cmenu { position: fixed; z-index: 1200; min-width: 260px; max-height: calc(100vh - 16px); padding: 4px; overflow-y: auto; outline: none; background: var(--cb-bg); color: var(--cb-muted); border-radius: 4px; box-shadow: var(--cb-shadow); font-size: 16px; line-height: normal; }
.candl-cmenu-item { width: 100%; min-height: 32px; padding: 4px 8px; display: flex; align-items: center; gap: 8px; border: 0; border-radius: 4px; background: transparent; color: var(--cb-muted); font-size: 14px; text-align: left; white-space: nowrap; cursor: pointer; }
.candl-cmenu-item:hover:not(:disabled), .candl-cmenu-item.is-open, .candl-cmenu-item:focus-visible { color: var(--cb-fg); background: var(--cb-hover); outline: none; }
.candl-cmenu-item:disabled { color: var(--cb-hint); cursor: default; }
.candl-cmenu-item.is-danger { color: var(--cb-down); }
.candl-cmenu-item svg { width: 24px; height: 24px; flex: none; }
.candl-cmenu:has(.candl-cmenu-item > svg, .candl-cmenu-item > .candl-cmenu-check) .candl-cmenu-item:not(:has(> svg, > .candl-cmenu-check)) { padding-left: 40px; }
.candl-cmenu-label { flex: 1; min-width: 0; }
.candl-cmenu-check { width: 24px; flex: none; text-align: center; color: var(--cb-fg); font-size: 13px; font-weight: 500; }
.candl-cmenu-kbd { margin-left: 18px; padding-left: 14px; color: var(--cb-hint); font-size: 12px; }
.candl-cmenu-arrow { margin-left: 8px; margin-right: -2px; color: var(--cb-muted); font-size: 14px; line-height: 1; }
.candl-cmenu-divider { height: 1px; margin: 6px -4px; background: var(--cb-border); }
.candl-cmenu-heading { padding: 10px 8px 4px; color: var(--cb-hint); font-size: 11px; font-weight: 500; letter-spacing: 0.06em; text-transform: uppercase; }
.candl-cmenu-search { position: sticky; top: -4px; z-index: 1; margin: -4px -4px 4px; padding: 8px; border-bottom: 1px solid var(--cb-border); background: var(--cb-bg); }
.candl-cmenu-search input { width: 100%; height: 32px; padding: 0 10px; border: 1px solid var(--cb-border); border-radius: 4px; background: var(--cb-field); color: var(--cb-fg); font: inherit; font-size: 14px; outline: 0; }
.candl-cmenu-search input:focus { border-color: var(--cb-ring); }
.candl-cmenu-empty { padding: 8px 12px; color: var(--cb-hint); font-size: 13px; }
.candl-cmenu [hidden] { display: none; }
.candl-modal { position: absolute; z-index: 60; inset: 0; padding: 18px; display: grid; grid-template-rows: minmax(0, 1fr); place-items: center; background: color-mix(in srgb, var(--cb-chart) 74%, transparent); backdrop-filter: blur(2px); font-size: 14px; line-height: normal; }
.candl-window { position: relative; max-width: 100%; max-height: 100%; padding: 16px; display: flex; flex-direction: column; background: var(--cb-bg); color: var(--cb-fg); border-radius: 4px; box-shadow: 0 24px 70px rgba(0, 0, 0, 0.32), var(--cb-shadow); }
.candl-window-head { flex: none; min-height: 28px; margin-bottom: 12px; display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.candl-window-head strong { font-size: 16px; font-weight: 500; }
.candl-window-head.is-draggable { cursor: grab; user-select: none; -webkit-user-select: none; }
.candl-icon-button { width: 28px; height: 28px; padding: 2px; flex: none; display: grid; place-items: center; border: 0; border-radius: 4px; background: transparent; color: var(--cb-muted); cursor: pointer; }
.candl-icon-button:hover { color: var(--cb-fg); background: var(--cb-hover); }
.candl-icon-button svg { width: 24px; height: 24px; }
.candl-button { height: 32px; min-height: 32px; padding: 0 12px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; border: 0; border-radius: 4px; background: var(--cb-fill); color: var(--cb-fg); font: inherit; font-size: 14px; white-space: nowrap; cursor: pointer; }
.candl-button:hover { background: var(--cb-fill-strong); }
.candl-button.is-primary { min-width: 64px; padding: 0 14px; background: var(--cb-accent); color: var(--cb-accent-fg); font-weight: 500; }
.candl-button.is-primary:hover { background: color-mix(in srgb, var(--cb-accent) 86%, #000); }
.candl-check { display: inline-flex; align-items: center; gap: 8px; min-width: 0; color: var(--cb-fg); font-size: 14px; cursor: pointer; }
.candl-check input { appearance: none; -webkit-appearance: none; position: relative; flex: none; width: 16px; height: 16px; margin: 0; border: 1px solid color-mix(in srgb, var(--cb-fg) 36%, transparent); border-radius: 4px; background: transparent; cursor: pointer; }
.candl-check input:checked { background: var(--cb-accent); border-color: var(--cb-accent); }
.candl-check input:checked::after { content: ''; position: absolute; left: 4.5px; top: 1.5px; width: 4px; height: 8px; border: solid #ffffff; border-width: 0 2px 2px 0; transform: rotate(45deg); }
.candl-check input:focus-visible { outline: 2px solid var(--cb-ring); outline-offset: 2px; }
.candl-dropdown { width: 210px; max-width: 100%; height: 32px; padding: 0 8px 0 10px; display: flex; align-items: center; justify-content: space-between; gap: 6px; border: 1px solid var(--cb-border); border-radius: 4px; background: transparent; color: var(--cb-fg); font: inherit; font-size: 13px; text-align: left; cursor: pointer; }
.candl-dropdown > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.candl-dropdown svg { width: 16px; height: 16px; flex: none; }
.candl-dropdown:focus-visible { outline: 0; box-shadow: inset 0 0 0 2px var(--cb-ring); }
.candl-field { height: 32px; padding: 0 9px; border: 1px solid var(--cb-border); border-radius: 4px; background: transparent; color: var(--cb-fg); font: inherit; font-size: 13px; }
.candl-field:focus-visible { outline: none; border-color: var(--cb-ring); }
.candl-swatch { width: 34px; height: 32px; padding: 0; flex: none; display: grid; place-items: center; border: 1px solid var(--cb-border); border-radius: 4px; background: linear-gradient(var(--swatch), var(--swatch)), repeating-conic-gradient(rgba(136, 136, 136, 0.27) 0 25%, transparent 0 50%) 0 0 / 8px 8px; cursor: pointer; }
.candl-swatch.has-line { width: 46px; background: color-mix(in srgb, var(--cb-fg) 6%, var(--cb-surface)); }
.candl-swatch-line { width: 70%; height: 0; border-top: 1px solid; }
.candl-swatch:focus-visible { outline: 2px solid var(--cb-ring); outline-offset: 2px; }
.candl-range { display: inline-flex; align-items: center; gap: 8px; }
.candl-range input { width: 96px; accent-color: var(--cb-accent); }
.candl-range output { min-width: 34px; text-align: right; color: var(--cb-muted); font-variant-numeric: tabular-nums; font-size: 12px; }
.candl-colour { position: fixed; z-index: 1100; width: 220px; padding: 12px; background: var(--cb-bg); color: var(--cb-fg); border-radius: 4px; box-shadow: var(--cb-shadow); }
.candl-colour-head { min-height: 28px; margin-bottom: 10px; display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 14px; font-weight: 500; }
.candl-colour-grid { display: grid; grid-template-columns: repeat(8, 19px); justify-content: center; gap: 3px; margin-bottom: 10px; }
.candl-colour-grid button { width: 19px; height: 19px; padding: 0; border: 0; border-radius: 4px; background: var(--swatch); cursor: pointer; outline: 0 solid transparent; outline-offset: 2px; }
.candl-colour-grid button:hover { transform: scale(1.08); }
.candl-colour-grid button.is-current { outline-width: 2px; outline-color: var(--cb-fg); }
.candl-colour-opacity input { width: 100%; margin: 0; accent-color: var(--cb-accent); }
.candl-colour-opacity div { margin-top: 10px; display: flex; justify-content: space-between; gap: 12px; color: var(--cb-fg); font-size: 14px; }
.candl-colour-choices { margin-top: 8px; display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; }
.candl-colour-choices:has(> :nth-child(3):last-child) { grid-template-columns: repeat(3, 1fr); }
.candl-colour-choices button { height: 28px; display: grid; place-items: center; border: 1px solid var(--cb-border); border-radius: 4px; background: none; cursor: pointer; }
.candl-colour-choices button span { width: 70%; height: 0; border-top: 2px solid var(--cb-fg); }
.candl-colour-choices button.is-on { border-color: var(--cb-fg); background: var(--cb-hover); }
.candl-colour-row { margin-top: 10px; display: flex; gap: 6px; }
.candl-colour-row input { min-width: 0; flex: 1; height: 28px; padding: 0 8px; border: 1px solid var(--cb-border); border-radius: 4px; background: transparent; color: var(--cb-fg); font: inherit; font-size: 13px; text-transform: uppercase; }
.candl-colour-row input[aria-invalid="true"] { border-color: var(--cb-down); }
.candl-colour-row button { height: 28px; padding: 0 10px; border: 1px solid var(--cb-border); border-radius: 4px; background: transparent; color: var(--cb-fg); font: inherit; font-size: 13px; cursor: pointer; }
.candl-colour-row button:hover { background: var(--cb-hover); }
.candl-colour-done { margin-top: 18px; display: flex; justify-content: flex-end; }
@media (max-width: 600px) { .candl-modal { padding: 64px 8px 8px; } }
`

export function ensureKitStyle(): void {
  ensureTokens()
  ensureStyleElement('candl-charts-ui-kit', STYLE)
}
