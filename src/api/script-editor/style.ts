// candl.live's script editor, its sizes and colours: the list 180 px wide, both sides on a 3.5 % tint, 4 px corners;
// 32 px fields and buttons in 11 and 12 px text; the code 12 px monospace on 18 px lines over the chart's ground made
// darker, in candl.live's code colours (dark and light); the line numbers to the left, a mistake's line in the down colour.
// On a narrow chart (the popup a sheet) it fills the chart, the list over the editor.
export const STYLE = `
.candl-imodal.is-custom .candl-imodal-controls, .candl-imodal.is-custom .candl-imodal-sections { display: none; }
.candl-imodal-editor { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.candl-imodal-editor[hidden] { display: none; }
.candl-se { --cs-text: #d4d4d4; --cs-comment: #6a9955; --cs-keyword: #569cd6; --cs-control: #c586c0; --cs-string: #ce9178; --cs-number: #b5cea8; --cs-function: #dcdcaa; --cs-variable: #9cdcfe; --cs-namespace: #4ec9b0; --cs-down: #ff4d5e;
  flex: 1; min-height: 0; display: grid; grid-template-columns: 180px minmax(0, 1fr); gap: 12px; color: var(--cb-fg); font-size: 12px; }
[data-theme="light"] .candl-se { --cs-text: #1f1f1f; --cs-comment: #006b00; --cs-keyword: #0000ff; --cs-control: #9900c2; --cs-string: #a31515; --cs-number: #076b47; --cs-function: #795e26; --cs-variable: #001080; --cs-namespace: #1c6a80; --cs-down: #db0e1e; }
.candl-se-library, .candl-se-editor { min-width: 0; min-height: 0; border-radius: 4px; background: color-mix(in srgb, var(--cb-fg) 3.5%, transparent); }
.candl-se-library { padding: 8px; display: flex; flex-direction: column; }
.candl-se-library-head { min-height: 32px; padding: 0 3px 7px 7px; display: flex; align-items: center; justify-content: space-between; gap: 8px; color: var(--cb-hint); font-size: 11px; font-weight: 500; }
.candl-se button { font: inherit; cursor: pointer; }
.candl-se .candl-se-library-head button { height: 28px; padding: 0 7px; display: inline-flex; align-items: center; gap: 4px; border: 0; border-radius: 4px; background: transparent; color: var(--cb-fg); font-size: 11px; }
.candl-se-library-head button:hover { background: var(--cb-hover); }
.candl-se-library-head svg, .candl-se-add svg { width: 16px; height: 16px; }
.candl-se-list { flex: 1 1 0; min-height: 72px; display: grid; align-content: start; gap: 3px; overflow: auto; scrollbar-width: thin; }
.candl-se-row { display: grid; grid-template-columns: minmax(0, 1fr) 29px; align-items: center; border-radius: 4px; }
.candl-se-row:hover, .candl-se-row.is-current { background: var(--cb-hover); }
.candl-se .candl-se-edit, .candl-se .candl-se-add { border: 0; background: transparent; color: var(--cb-muted); }
.candl-se-edit { min-width: 0; min-height: 48px; padding: 6px; display: grid; grid-template-columns: 29px minmax(0, 1fr); align-items: center; gap: 7px; text-align: left; }
.candl-se-edit.is-static { cursor: default; }
.candl-se-row:hover .candl-se-edit, .candl-se-row.is-current .candl-se-edit { color: var(--cb-fg); }
.candl-se-mark { width: 29px; height: 29px; display: grid; place-items: center; border-radius: 4px; background: color-mix(in srgb, currentColor 9%, transparent); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11px; font-weight: 600; }
.candl-se-edit > span:last-child { min-width: 0; display: grid; gap: 2px; }
.candl-se-edit strong, .candl-se-edit small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.candl-se-edit strong { font-size: 12px; font-weight: 400; }
.candl-se-edit small { color: var(--cb-hint); font-size: 11px; }
.candl-se .candl-se-add { width: 28px; height: 28px; padding: 0; display: grid; place-items: center; border-radius: 4px; }
.candl-se .candl-se-add:hover { background: color-mix(in srgb, var(--cb-fg) 9%, transparent); color: var(--cb-fg); }
.candl-se-empty { min-height: 92px; padding: 14px 8px; display: grid; place-content: center; gap: 4px; color: var(--cb-muted); font-size: 11px; text-align: center; }
.candl-se-empty strong { color: var(--cb-fg); font-weight: 400; }
.candl-se-heading { padding: 10px 7px 4px; color: var(--cb-hint); font-size: 11px; font-weight: 500; }
.candl-se-editor { padding: 10px; display: flex; flex-direction: column; gap: 9px; overflow-y: auto; }
.candl-se-meta { min-height: 32px; display: grid; grid-template-columns: minmax(150px, 1fr) auto; align-items: end; gap: 10px; }
.candl-se-meta > label { min-width: 0; display: grid; gap: 4px; }
.candl-se-meta > label > span { color: var(--cb-hint); font-size: 11px; font-weight: 500; letter-spacing: .05em; text-transform: uppercase; }
.candl-se-meta input { width: 100%; height: 32px; padding: 0 9px; border: 0; border-radius: 4px; outline: 0; background: color-mix(in srgb, var(--cb-fg) 6%, transparent); color: var(--cb-fg); font: inherit; font-size: 12px; }
.candl-ui .candl-se-meta input:focus-visible { outline: none; }
.candl-se-meta input:focus, .candl-se-shell:focus-within { box-shadow: inset 0 0 0 1.5px var(--cb-ring); }
.candl-se-placement { height: 32px; padding: 3px; display: inline-flex; gap: 2px; border-radius: 4px; background: color-mix(in srgb, var(--cb-fg) 6%, transparent); }
.candl-se .candl-se-placement button { padding: 0 9px; border: 0; border-radius: 4px; background: transparent; color: var(--cb-muted); font-size: 11px; }
.candl-se .candl-se-placement button.is-selected { background: var(--cb-active); color: var(--cb-fg); }
.candl-se .candl-se-placement button:disabled { cursor: default; }
.candl-se-builtin { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.candl-se-builtin[hidden] { display: none; }
.candl-se-badge { padding: 4px 9px; border-radius: 4px; background: color-mix(in srgb, var(--cb-fg) 7%, transparent); color: var(--cb-muted); font-size: 11px; font-weight: 500; }
.candl-se-badge.is-modified { background: color-mix(in srgb, #f2b84b 16%, transparent); color: color-mix(in srgb, #f2b84b 62%, var(--cb-fg)); }
.candl-se-unsaved { color: var(--cb-hint); font-size: 11px; }
.candl-se-shell { min-height: 120px; display: flex; flex: 1; flex-direction: column; overflow: hidden; border-radius: 4px; background: color-mix(in srgb, var(--cb-chart) 90%, #000); }
.candl-se-code-head { min-height: 32px; padding: 0 10px; display: flex; align-items: center; justify-content: space-between; gap: 12px; color: var(--cb-hint); font-size: 11px; }
.candl-se-code-head span:first-child { color: var(--cb-fg); font-weight: 500; white-space: nowrap; }
.candl-se-hint { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.candl-se-area { position: relative; min-height: 0; display: flex; flex: 1; }
.candl-se-body { position: relative; min-width: 0; display: flex; flex: 1; }
.candl-se textarea, .candl-se-highlight, .candl-se-gutter { margin: 0; padding: 9px 11px 12px; border: 0; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; font-style: normal; font-weight: 400; line-height: 18px; letter-spacing: normal; tab-size: 2; white-space: pre; overflow-wrap: normal; scrollbar-gutter: stable; }
.candl-se-gutter { flex: none; min-width: 36px; padding: 9px 8px 40px 14px; overflow: hidden; scrollbar-gutter: auto; text-align: right; color: var(--cb-hint); user-select: none; -webkit-user-select: none; border-right: 1px solid color-mix(in srgb, var(--cb-fg) 8%, transparent); }
.candl-se-gutter .code-line-number { position: relative; display: block; }
.candl-se-gutter .code-line-number.is-error { color: var(--cs-down); font-weight: 600; }
.candl-se-gutter .code-line-number.is-error::before { content: ''; position: absolute; left: -9px; top: 4px; bottom: 4px; width: 3px; border-radius: 2px; background: var(--cs-down); }
.candl-se-errline { position: absolute; left: 0; top: 0; right: 0; height: 18px; background: color-mix(in srgb, var(--cs-down) 18%, transparent); pointer-events: none; }
.candl-se-errline[hidden] { display: none; }
.candl-se-highlight { position: absolute; inset: 0; overflow: hidden; pointer-events: none; color: var(--cs-text); }
.candl-se textarea { position: relative; width: 100%; min-height: 250px; flex: 1; overflow: auto; resize: none; outline: 0; background: transparent; color: transparent; caret-color: var(--cb-fg); }
.candl-ui .candl-se textarea:focus-visible { outline: none; }
.candl-se textarea[readonly] { caret-color: transparent; }
.candl-se textarea::selection { background: rgba(58, 123, 213, 0.42); }
.candl-se-highlight .code-comment { color: var(--cs-comment); }
.candl-se-highlight .code-keyword, .candl-se-highlight .code-constant { color: var(--cs-keyword); }
.candl-se-highlight .code-control { color: var(--cs-control); }
.candl-se-highlight .code-string { color: var(--cs-string); }
.candl-se-highlight .code-number { color: var(--cs-number); }
.candl-se-highlight .code-function { color: var(--cs-function); }
.candl-se-highlight .code-variable { color: var(--cs-variable); }
.candl-se-highlight .code-namespace { color: var(--cs-namespace); }
.candl-se-footer { min-height: 34px; display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.candl-se-status { min-width: 0; display: flex; align-items: center; gap: 7px; color: var(--cb-hint); font-size: 11px; line-height: 1.35; }
.candl-se-status span:last-child { min-width: 0; overflow-wrap: anywhere; }
.candl-se-status [role="button"] { cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }
.candl-se-status [role="button"]:hover { color: var(--cb-fg); }
.candl-se-dot { width: 7px; height: 7px; flex: none; border-radius: 50%; background: var(--cb-muted); }
.candl-se-status[data-state="running"] .candl-se-dot { background: #f2b84b; box-shadow: 0 0 0 3px color-mix(in srgb, #f2b84b 16%, transparent); }
.candl-se-status[data-state="ready"] { color: var(--cb-fg); }
.candl-se-status[data-state="ready"] .candl-se-dot { background: #16c79f; }
.candl-se-status[data-state="error"] { color: #ff6b74; }
.candl-se-status[data-state="error"] .candl-se-dot { background: #ff5261; }
.candl-se-actions { flex: none; display: flex; align-items: center; gap: 5px; }
.candl-se .candl-se-actions button { height: 32px; padding: 0 11px; border: 0; border-radius: 4px; background: var(--cb-hover); color: var(--cb-fg); font-size: 11px; white-space: nowrap; }
.candl-se .candl-se-actions button:hover:not(:disabled) { background: color-mix(in srgb, var(--cb-fg) 13%, var(--cb-bg)); }
.candl-se .candl-se-actions button:disabled { opacity: .38; cursor: default; }
.candl-se .candl-se-actions .candl-se-delete { width: 32px; padding: 0; display: grid; place-items: center; background: transparent; color: var(--cb-muted); }
.candl-se-delete svg { width: 17px; height: 17px; }
.candl-se .candl-se-actions .is-primary { background: var(--cb-fg); color: var(--cb-chart); }
.candl-se .candl-se-actions .is-primary:hover:not(:disabled) { background: color-mix(in srgb, var(--cb-fg) 86%, var(--cb-chart)); }
.candl-se .candl-se-actions .is-danger { background: #e5484d; color: #fff; }
.candl-se-sr { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
.candl-imodal-back.is-sheet .candl-imodal.is-custom { height: 100%; border-radius: 0; }
.is-sheet .candl-se { grid-template-columns: 1fr; grid-template-rows: auto minmax(0, 1fr); overflow: auto; }
.is-sheet .candl-se-library { min-height: 106px; max-height: 142px; }
.is-sheet .candl-se-list { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.is-sheet .candl-se-empty, .is-sheet .candl-se-heading { grid-column: 1 / -1; }
.is-sheet .candl-se-editor { min-height: 410px; }
.is-sheet .candl-se textarea { min-height: 230px; }
.is-sheet.is-narrow .candl-se-list { grid-template-columns: 1fr; }
.is-sheet.is-narrow .candl-se-meta { grid-template-columns: 1fr; }
.is-sheet.is-narrow .candl-se-placement { width: 100%; }
.is-sheet.is-narrow .candl-se-placement button { flex: 1; }
.is-sheet.is-narrow .candl-se-hint { display: none; }
.is-sheet.is-narrow .candl-se-footer { align-items: stretch; flex-direction: column; }
.is-sheet.is-narrow .candl-se-actions { justify-content: flex-end; flex-wrap: wrap; }
`
