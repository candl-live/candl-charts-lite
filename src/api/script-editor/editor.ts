// candl.live's script editor, on the indicator popup's Custom tab: the saved scripts down the left (New, and a press to
// edit or add one), and the editor: a name, where it draws, the code with its line numbers and colours, a live preview
// on the chart (the script engine runs the code in its workers as you type), the mistake's line marked and its message
// a press away, and Save, Save & add, Duplicate and Delete. A built-in's code opens read-only, with Edit and Save as
// copy. Its own chunk, fetched when the tab (or a legend row's { }) first opens it.
import type { ChartChrome } from '../chrome'
import { ensureStyleElement, escapeHtml } from '../html'
import { SCRIPT_PREFIX, getScript, getScripts, removeScript, saveScript, watchScripts, type CustomScript } from '../scripts'
import { icon } from '../ui/icons'
import { filled } from '../ui/words-indicators'
import { cutName, highlightScript, indent, lineCountOf, lineNumbersMarkup, lineTop, markedLine, newline, offsetOfPosition, uniqueName, type Edit } from './model'
import { STYLE } from './style'
import { scriptWords as words } from './words'

const DEFAULT_SOURCE = `// Series: open, high, low, close, volume, time, hl2, hlc3, ohlc4
// Math: ta.sma, ta.ema, ta.rma, ta.wma, ta.hma, ta.stdev, ta.rsi, ta.atr,
//       ta.highest, ta.lowest, ta.change, nz, na, math.*
// Inputs: input.int(key, title, default), input.float, input.source…
// Outputs: plot, histogram, fill

const period = input.int("period", "Length", 20, { min: 1, max: 500 });
const average = ta.sma(close, period);

plot(average, {
  name: "Custom MA",
  color: "#f2b84b",
  lineWidth: 2
});`

/** How long typing rests before the preview runs the code. */
const PREVIEW_AFTER = 280

interface Status {
  state: 'idle' | 'running' | 'ready' | 'error'
  message: string
  line?: number
  column?: number
}

interface BuiltinView {
  id: string
  label: string
  short: string
  pane: CustomScript['pane']
  editing: boolean
  /** The code in the editor, and what runs now (the original, or the page's edit of it). */
  draft: string
  saved: string
  modified: boolean
}

/** What the popup hands the editor. */
export interface EditorOwner {
  /** The indicators made with createCustomIndicator on this page, to add from the list (none with `custom: false`). */
  page(): ReadonlyArray<{ name: string; title: string }>
  storage: boolean
}

let editors = 0
const freshId = (): string => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

export class ScriptEditor {
  private readonly id = `candl-se-${++editors}`
  private readonly source: HTMLTextAreaElement
  private readonly name: HTMLInputElement
  private draft: CustomScript
  private builtin: BuiltinView | null = null
  private status: Status
  private confirm: 'delete' | 'revert' | null = null
  private timer = 0
  /** The script the preview runs (its id): the engine's word on it is shown, any other's not. */
  private previewId: string | null = null
  private active = false
  /** Escape was pressed in the code: the next Tab leaves it instead of indenting. */
  private escaped = false
  /** What a button did is being said: the preview's word on the code waits for the next edit, unless it is a mistake. */
  private told = false
  private readonly cleanups: Array<() => void> = []

  constructor(private readonly chrome: ChartChrome, private readonly root: HTMLElement, private readonly owner: EditorOwner) {
    ensureStyleElement('candl-charts-script-editor', STYLE)
    const w = words()
    this.draft = this.newDraft()
    this.status = { state: 'idle', message: w.popupScriptStart }
    const id = this.id
    root.innerHTML = '<div class="candl-se">'
      + `<aside class="candl-se-library" aria-labelledby="${id}-mine"><div class="candl-se-library-head"><span id="${id}-mine"></span><button type="button" data-se-new>${icon('plus')}<span></span></button></div><div class="candl-se-list" data-se-list></div></aside>`
      + '<div class="candl-se-editor"><div class="candl-se-meta">'
      + `<label><span data-se-name-label></span><input type="text" maxlength="80" autocomplete="off" spellcheck="false" data-se-name></label>`
      + '<div class="candl-se-placement" role="group" data-se-placement><button type="button" data-se-pane="main"></button><button type="button" data-se-pane="separate"></button></div></div>'
      + '<div class="candl-se-builtin" data-se-builtin hidden></div>'
      + `<div class="candl-se-shell"><div class="candl-se-code-head"><span data-se-lang></span><span class="candl-se-hint"></span></div>`
      + '<div class="candl-se-area"><div class="candl-se-gutter" aria-hidden="true" data-se-gutter></div><div class="candl-se-body">'
      + '<div class="candl-se-errline" aria-hidden="true" hidden></div><pre class="candl-se-highlight" aria-hidden="true"></pre>'
      + `<textarea data-se-source autocomplete="off" autocapitalize="off" spellcheck="false" wrap="off" aria-describedby="${id}-keys"></textarea></div></div></div>`
      + '<div class="candl-se-footer"><div class="candl-se-status" role="status" aria-live="polite" data-se-status><span class="candl-se-dot" aria-hidden="true"></span><span data-se-status-label></span></div>'
      + `<div class="candl-se-actions" data-se-actions></div></div><p class="candl-se-sr" id="${id}-keys"></p></div></div>`
    this.source = root.querySelector('[data-se-source]') as HTMLTextAreaElement
    this.name = root.querySelector('[data-se-name]') as HTMLInputElement
    const listen = <K extends keyof HTMLElementEventMap>(target: HTMLElement, type: K, handler: (event: HTMLElementEventMap[K]) => void): void => {
      target.addEventListener(type, handler)
      this.cleanups.push(() => target.removeEventListener(type, handler))
    }
    listen(root, 'click', (event) => this.onClick(event))
    listen(this.source, 'input', () => this.edited())
    listen(this.source, 'scroll', () => this.syncScroll())
    listen(this.source, 'keydown', (event) => this.onCodeKey(event))
    listen(this.source, 'focus', () => {
      this.escaped = false
    })
    listen(this.name, 'input', () => {
      if (this.builtin) return
      this.draft = { ...this.draft, name: this.name.value }
      this.schedule()
    })
    listen(this.name, 'keydown', (event) => {
      if (event.key === 'Enter' || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's')) {
        event.preventDefault()
        this.save()
      }
    })
    const label = root.querySelector('[data-se-status-label]') as HTMLElement
    listen(label, 'keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      this.goToError()
    })
    chrome.host.indicators.onCustomIndicatorStatus((status) => this.engineSaid(status))
    this.cleanups.push(watchScripts(() => this.refresh()), chrome.host.chart.on('indicatorChange', () => this.renderList()))
    this.words()
  }

  /** The tab is shown: the preview runs again, on `uid`'s code when a legend row's { } asked for it. */
  show(uid?: string): void {
    this.active = true
    if (uid) this.load(uid)
    else this.render()
    // The engine runs the preview (and holds the built-ins' code): fetched now if no chart has yet.
    void this.chrome.host.runtime().then(() => {
      if (this.active && !uid) this.schedule()
    })
  }

  /** The tab is hidden or the popup closed: the preview leaves the chart. */
  hide(): void {
    this.active = false
    this.stopPreview()
  }

  /** The language changed. */
  words(): void {
    const w = words()
    const text = (selector: string, value: string): void => {
      ;(this.root.querySelector(selector) as HTMLElement).textContent = value
    }
    text(`#${this.id}-mine`, w.popupScriptMine)
    text('[data-se-new] span', w.popupScriptNew)
    text('[data-se-name-label]', w.popupScriptName)
    text('[data-se-pane="main"]', w.popupScriptOnChart)
    text('[data-se-pane="separate"]', w.popupScriptNewPane)
    text('.candl-se-hint', w.popupScriptHint)
    text(`#${this.id}-keys`, w.popupScriptKeys)
    ;(this.root.querySelector('[data-se-new]') as HTMLElement).setAttribute('aria-label', w.popupScriptNewName)
    this.render()
  }

  destroy(): void {
    this.hide()
    this.chrome.host.indicators.onCustomIndicatorStatus(() => {})
    for (const cleanup of this.cleanups.splice(0)) cleanup()
    this.root.innerHTML = ''
  }

  /** The saved scripts changed (here, by a call, on another chart): the list again, and a new draft if its script went. */
  private refresh(): void {
    if (!this.builtin && this.wasSaved && !getScript(this.draft.id)) {
      this.wasSaved = false
      this.draft = this.newDraft()
      this.render()
      return
    }
    this.renderList()
    this.renderActions()
  }

  private wasSaved = false

  private newDraft(): CustomScript {
    return { id: freshId(), name: 'Custom Moving Average', pane: 'main', source: DEFAULT_SOURCE, updatedAt: Date.now() }
  }

  /** Indicator `uid`'s code: a saved script's, editable; a built-in's, read-only until Edit. */
  private load(uid: string): void {
    const instance = this.chrome.host.indicators.instances.find((entry) => entry.uid === uid)
    if (!instance) return this.render()
    if (instance.id.startsWith(SCRIPT_PREFIX)) {
      const script = getScript(instance.id.slice(SCRIPT_PREFIX.length))
      if (script) this.edit(script)
      this.focusCode()
      return
    }
    this.builtin = null
    this.say('running', words().popupScriptLoading)
    void this.chrome.host.runtime().then((ok) => {
      const runtime = this.chrome.host.indicators.runtime
      const definition = runtime?.getIndicator(instance.id)
      const source = runtime?.registry.source(instance.id)
      if (!ok || !runtime || !definition || source === undefined) return this.say('error', words().popupScriptLoading)
      this.stopPreview()
      this.confirm = null
      this.builtin = {
        id: instance.id, label: definition.label, short: definition.shortLabel, pane: definition.placement === 'overlay' ? 'main' : 'separate',
        editing: false, draft: source, saved: source, modified: runtime.registry.status(instance.id)?.state === 'modified',
      }
      this.status = { state: 'idle', message: filled(words().popupScriptBuiltinRead, { name: definition.shortLabel }) }
      this.render()
      this.focusCode()
    })
  }

  private edit(script: CustomScript, message = words().popupScriptLoaded): void {
    this.builtin = null
    this.confirm = null
    this.draft = { ...script }
    this.wasSaved = getScript(script.id) !== null
    this.status = { state: 'idle', message }
    this.told = message !== words().popupScriptLoaded
    this.render()
    this.schedule()
  }

  private focusCode(): void {
    requestAnimationFrame(() => this.source.focus({ preventScroll: true }))
  }

  // Drawing.

  private render(): void {
    const w = words()
    const view = this.builtin
    this.root.querySelector('.candl-se')!.classList.toggle('is-builtin', view !== null)
    this.name.value = view ? view.label : this.draft.name
    this.name.readOnly = view !== null
    this.name.setAttribute('aria-label', view ? w.popupScriptBuiltinName : w.popupScriptNameLabel)
    const pane = view ? view.pane : this.draft.pane
    const placement = this.root.querySelector('[data-se-placement]') as HTMLElement
    placement.setAttribute('aria-label', w.popupScriptPlacement)
    for (const button of placement.querySelectorAll<HTMLButtonElement>('button')) {
      const on = button.dataset.sePane === pane
      button.classList.toggle('is-selected', on)
      button.setAttribute('aria-pressed', String(on))
      button.disabled = view !== null
    }
    const locked = view !== null && !view.editing
    ;(this.root.querySelector('[data-se-lang]') as HTMLElement).textContent = locked ? `${w.popupScriptLanguage} · ${w.popupScriptReadOnly}` : w.popupScriptLanguage
    const code = view ? view.draft : this.draft.source
    if (this.source.value !== code) this.source.value = code
    this.source.readOnly = locked
    this.source.setAttribute('aria-label', `${view ? view.label : this.draft.name} · ${w.popupScriptCode}`)
    this.renderBuiltin()
    this.renderList()
    this.renderActions()
    this.renderStatus()
    this.paint()
  }

  private renderBuiltin(): void {
    const bar = this.root.querySelector('[data-se-builtin]') as HTMLElement
    const view = this.builtin
    bar.hidden = view === null
    if (!view) return
    const w = words()
    bar.innerHTML = `<span class="candl-se-badge${view.modified ? ' is-modified' : ''}">${escapeHtml(view.modified ? w.popupScriptModified : w.popupScriptOriginal)}</span>`
      + (view.editing && view.draft !== view.saved ? `<span class="candl-se-unsaved">${escapeHtml(w.popupScriptUnsaved)}</span>` : '')
  }

  private renderList(): void {
    const w = words()
    const list = this.root.querySelector('[data-se-list]') as HTMLElement
    const counts = new Map<string, number>()
    for (const indicator of this.chrome.host.chart.getIndicators()) counts.set(indicator.name, (counts.get(indicator.name) ?? 0) + 1)
    const scripts = getScripts()
    const current = this.builtin ? '' : this.draft.id
    const rows = scripts.map((script) => {
      const name = escapeHtml(script.name)
      const count = counts.get(SCRIPT_PREFIX + script.id) ?? 0
      const detail = (script.pane === 'main' ? w.popupScriptChart : w.popupScriptPane) + (count > 0 ? ` · ${filled(w.popupScriptActive, { count })}` : '')
      return `<div class="candl-se-row${script.id === current ? ' is-current' : ''}"><button type="button" class="candl-se-edit" data-se-edit="${escapeHtml(script.id)}" data-focus="edit:${escapeHtml(script.id)}"${script.id === current ? ' aria-current="true"' : ''} aria-label="${escapeHtml(filled(w.popupScriptEditName, { name: script.name }))}">`
        + `<span class="candl-se-mark" aria-hidden="true">JS</span><span><strong>${name}</strong><small>${escapeHtml(detail)}</small></span></button>`
        + `<button type="button" class="candl-se-add" data-se-add="${escapeHtml(script.id)}" data-focus="add:${escapeHtml(script.id)}" aria-label="${escapeHtml(filled(w.popupScriptAdd, { name: script.name }))}" title="${escapeHtml(w.popupScriptAddTitle)}">${icon('plus')}</button></div>`
    }).join('')
    const page = this.owner.page()
    const pageRows = page.map((entry) => `<div class="candl-se-row"><span class="candl-se-edit is-static"><span class="candl-se-mark" aria-hidden="true">fn</span><span><strong>${escapeHtml(entry.title)}</strong><small>${escapeHtml(w.popupScriptPage)}</small></span></span>`
      + `<button type="button" class="candl-se-add" data-se-page="${escapeHtml(entry.name)}" data-focus="page:${escapeHtml(entry.name)}" aria-label="${escapeHtml(filled(w.popupScriptAdd, { name: entry.title }))}" title="${escapeHtml(w.popupScriptAddTitle)}">${icon('plus')}</button></div>`).join('')
    const empty = scripts.length === 0 ? `<div class="candl-se-empty"><strong>${escapeHtml(w.popupScriptNone)}</strong><span>${escapeHtml(this.owner.storage ? w.popupScriptNoneKept : w.popupScriptNoneHost)}</span></div>` : ''
    const focused = (document.activeElement as HTMLElement | null)?.dataset?.focus
    list.innerHTML = empty + rows + (page.length > 0 ? `<div class="candl-se-heading">${escapeHtml(w.popupScriptPage)}</div>${pageRows}` : '')
    if (focused && this.root.contains(list)) [...list.querySelectorAll<HTMLElement>('[data-focus]')].find((element) => element.dataset.focus === focused)?.focus({ preventScroll: true })
  }

  private renderActions(): void {
    const w = words()
    const actions = this.root.querySelector('[data-se-actions]') as HTMLElement
    const button = (action: string, label: string, extra = ''): string => `<button type="button" data-se-action="${action}"${extra}>${label}</button>`
    const view = this.builtin
    const focused = (document.activeElement as HTMLElement | null)?.dataset?.seAction
    if (!view) {
      const saved = getScript(this.draft.id) !== null
      const remove = this.confirm === 'delete'
        ? button('delete', escapeHtml(w.popupScriptDeleteConfirm), ' class="is-danger"')
        : button('delete', `${icon('trash')}<span class="candl-se-sr">${escapeHtml(w.popupScriptDelete)}</span>`, ` class="candl-se-delete" title="${escapeHtml(w.popupScriptDelete)}"${saved ? '' : ' disabled'}`)
      actions.innerHTML = remove + button('duplicate', escapeHtml(w.popupScriptDuplicate)) + button('save', escapeHtml(w.popupScriptSave)) + button('save-add', escapeHtml(w.popupScriptSaveAdd), ' class="is-primary"')
    } else {
      const revert = view.modified ? button('revert', escapeHtml(this.confirm === 'revert' ? w.popupScriptRevertConfirm : w.popupScriptRevert), this.confirm === 'revert' ? ' class="is-danger"' : '') : ''
      actions.innerHTML = revert + button('copy', escapeHtml(w.popupScriptCopy))
        + (view.editing ? button('save', escapeHtml(w.popupScriptSave), ` class="is-primary"${view.draft === view.saved ? ' disabled' : ''}`) : button('edit', escapeHtml(w.popupScriptEdit), ' class="is-primary"'))
    }
    if (focused) actions.querySelector<HTMLElement>(`[data-se-action="${focused}"]:not(:disabled)`)?.focus({ preventScroll: true })
  }

  private renderStatus(): void {
    const w = words()
    const status = this.root.querySelector('[data-se-status]') as HTMLElement
    const label = status.querySelector('[data-se-status-label]') as HTMLElement
    status.dataset.state = this.status.state
    label.textContent = this.status.message
    status.title = this.status.message
    const line = markedLine(this.status, this.source.value)
    if (line !== null) {
      label.setAttribute('role', 'button')
      label.tabIndex = 0
      label.title = filled(w.popupScriptGoTo, { line })
    } else {
      label.removeAttribute('role')
      label.removeAttribute('tabindex')
      label.removeAttribute('title')
    }
    this.paintGutter()
    this.syncScroll()
  }

  /** The coloured copy under the text, and the line numbers. */
  private paint(): void {
    ;(this.root.querySelector('.candl-se-highlight') as HTMLElement).innerHTML = highlightScript(this.source.value)
    this.paintGutter()
    this.syncScroll()
  }

  private paintGutter(): void {
    const gutter = this.root.querySelector('[data-se-gutter]') as HTMLElement
    const count = lineCountOf(this.source.value)
    const marked = markedLine(this.status, this.source.value)
    const key = `${count}|${marked ?? ''}`
    if (gutter.dataset.key === key) return
    gutter.dataset.key = key
    gutter.innerHTML = lineNumbersMarkup(count, marked)
  }

  /** The coloured copy, the line numbers and the tint on a mistake's line move with the text. */
  private syncScroll(): void {
    const { source } = this
    const layer = this.root.querySelector('.candl-se-highlight') as HTMLElement
    layer.scrollTop = source.scrollTop
    layer.scrollLeft = source.scrollLeft
    ;(this.root.querySelector('[data-se-gutter]') as HTMLElement).scrollTop = source.scrollTop
    const tint = this.root.querySelector('.candl-se-errline') as HTMLElement
    const marked = markedLine(this.status, source.value)
    tint.hidden = marked === null
    if (marked === null) return
    const style = getComputedStyle(source)
    tint.style.transform = `translateY(${lineTop(marked, parseFloat(style.lineHeight) || 18, parseFloat(style.paddingTop) || 0, source.scrollTop)}px)`
  }

  private say(state: Status['state'], message: string, place: { line?: number; column?: number } = {}): void {
    this.told = false
    this.status = { state, message, ...place }
    this.renderStatus()
  }

  // The preview.

  /** What the preview runs: the draft, or a built-in's unsaved edit (nothing when that's what already runs). */
  private previewScript(): { id: string; name: string; placement: 'overlay' | 'pane'; source: string; updatedAt: number } | null {
    const view = this.builtin
    if (view) return view.editing && view.draft !== view.saved ? { id: `builtin-preview-${view.id}`, name: view.label, placement: view.pane === 'main' ? 'overlay' : 'pane', source: view.draft, updatedAt: Date.now() } : null
    const { id, name, pane, source } = this.draft
    return source.trim() ? { id, name: name || words().popupScriptUntitled, placement: pane === 'main' ? 'overlay' : 'pane', source, updatedAt: Date.now() } : null
  }

  private schedule(): void {
    clearTimeout(this.timer)
    if (!this.active) return
    const preview = this.previewScript()
    if (!preview) return this.stopPreview()
    if (!this.told) this.say('running', words().popupScriptUpdating)
    this.timer = window.setTimeout(() => {
      if (!this.active) return
      this.previewId = preview.id
      this.chrome.host.indicators.setCustomPreview(preview)
    }, PREVIEW_AFTER)
  }

  private stopPreview(): void {
    clearTimeout(this.timer)
    if (this.previewId === null) return
    this.previewId = null
    this.chrome.host.indicators.setCustomPreview(null)
  }

  /** The engine's word on the preview: running, drawn (with how many lines), or the mistake and where it is. */
  private engineSaid(status: { scriptId: string; state: Status['state']; message: string; outputCount?: number; line?: number; column?: number }): void {
    if (!this.active || status.scriptId !== this.previewId || (this.told && status.state !== 'error')) return
    const w = words()
    if (status.state === 'running') return this.say('running', w.popupScriptUpdating)
    if (status.state === 'ready') return this.say('ready', status.outputCount === 1 ? w.popupScriptReadyOne : filled(w.popupScriptReady, { count: status.outputCount ?? 0 }))
    this.say(status.state, status.message, { line: status.line, column: status.column })
  }

  // What the editor does.

  private edited(): void {
    this.escaped = false
    this.told = false
    if (this.builtin) {
      this.builtin.draft = this.source.value
      this.renderBuiltin()
      this.renderActions()
    } else this.draft = { ...this.draft, source: this.source.value }
    this.paint()
    this.schedule()
  }

  /** Tab and Shift+Tab indent, Enter keeps the indent, Escape lets the next Tab leave, Ctrl+S (Cmd+S) saves. */
  private onCodeKey(event: KeyboardEvent): void {
    const { source } = this
    if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 's') {
      event.preventDefault()
      this.save()
      return
    }
    if (event.key === 'Escape' && !this.escaped && !source.readOnly) {
      // The first Escape frees Tab; a second closes the popup.
      event.preventDefault()
      event.stopPropagation()
      this.escaped = true
      return
    }
    if (source.readOnly || event.altKey || event.ctrlKey || event.metaKey) return
    let edit: Edit | null = null
    if (event.key === 'Tab' && !this.escaped) edit = indent(source.value, source.selectionStart, source.selectionEnd, event.shiftKey)
    else if (event.key === 'Enter' && !event.shiftKey) edit = newline(source.value, source.selectionStart, source.selectionEnd)
    else if (event.key !== 'Shift') this.escaped = false
    if (!edit) return
    event.preventDefault()
    event.stopPropagation()
    this.apply(edit)
  }

  /** The changed part of the text replaced, as typing it would (so the browser's undo has it), and the selection set. */
  private apply(edit: Edit): void {
    const { source } = this
    const before = source.value
    let head = 0
    while (head < before.length && head < edit.text.length && before[head] === edit.text[head]) head += 1
    let tail = 0
    while (tail < before.length - head && tail < edit.text.length - head && before[before.length - 1 - tail] === edit.text[edit.text.length - 1 - tail]) tail += 1
    source.setSelectionRange(head, before.length - tail)
    const middle = edit.text.slice(head, edit.text.length - tail)
    // insertText keeps the browser's undo (and says input); where it isn't taken, the text is set.
    const typed = document.execCommand('insertText', false, middle) && source.value === edit.text
    if (!typed) source.value = edit.text
    source.setSelectionRange(edit.start, edit.end)
    if (!typed) source.dispatchEvent(new Event('input'))
    // Setting the selection doesn't scroll: keep the caret's line in view, as typing does.
    const style = getComputedStyle(source)
    const height = parseFloat(style.lineHeight) || 18
    const top = lineTop(source.value.slice(0, edit.end).split('\n').length, height, parseFloat(style.paddingTop) || 0)
    if (top < source.scrollTop) source.scrollTop = top
    else if (top + height > source.scrollTop + source.clientHeight) source.scrollTop = top + height - source.clientHeight + (parseFloat(style.paddingBottom) || 0)
    this.syncScroll()
  }

  private onClick(event: MouseEvent): void {
    const target = event.target as Element
    const button = target.closest<HTMLButtonElement>('button')
    if (target.closest('[data-se-status-label][role="button"]')) return this.goToError()
    if (!button || button.disabled) return
    const action = button.dataset.seAction
    if (action !== 'delete' && action !== 'revert') this.confirm = null
    if (button.matches('[data-se-new]')) return this.edit(this.newDraft(), words().popupScriptFresh)
    const pane = button.dataset.sePane
    if ((pane === 'main' || pane === 'separate') && !this.builtin) {
      this.draft = { ...this.draft, pane }
      this.render()
      this.schedule()
      return
    }
    const editId = button.dataset.seEdit
    if (editId) {
      const script = getScript(editId)
      if (script) this.edit(script)
      return
    }
    const addId = button.dataset.seAdd
    if (addId) {
      this.chrome.host.chart.createIndicator(SCRIPT_PREFIX + addId)
      this.renderList()
      return
    }
    if (button.dataset.sePage) {
      this.chrome.host.chart.createIndicator(button.dataset.sePage)
      return
    }
    switch (action) {
      case 'save': return void this.save()
      case 'save-add': return this.saveAndAdd()
      case 'duplicate': return this.duplicate()
      case 'delete': return this.remove()
      case 'edit': return this.startEditing()
      case 'copy': return this.saveCopy()
      case 'revert': return this.revert()
    }
  }

  /** Save: the draft into the list (a built-in's edit, for every one of it on the page's charts). */
  private save(): CustomScript | null {
    const w = words()
    const view = this.builtin
    if (view) {
      if (!view.editing) return null
      const runtime = this.chrome.host.indicators.runtime
      if (!runtime) return null
      if (!view.draft.trim()) {
        this.say('error', w.popupScriptBuiltinBlank)
        return null
      }
      const result = runtime.registry.saveEdit(view.id, view.draft)
      this.stopPreview()
      view.saved = view.draft
      view.modified = result === 'modified'
      this.status = { state: 'ready', message: result === 'original' ? w.popupScriptBuiltinSame : filled(w.popupScriptBuiltinSaved, { name: view.short }) }
      this.render()
      return null
    }
    if (!this.draft.source.trim()) {
      this.say('error', w.popupScriptEmpty)
      return null
    }
    const script = saveScript({ ...this.draft, name: cutName(this.draft.name, w.popupScriptUntitled) })
    this.draft = { ...script }
    this.wasSaved = true
    // The engine's word on the code stays (a mistake is still there); only a clean status says Saved.
    if (this.status.state !== 'error') {
      this.status = { state: 'ready', message: w.popupScriptSaved }
      this.told = true
    }
    this.render()
    return script
  }

  /** Save & add: saved, then on the chart, unless the preview says it fails (it would only fail there too). */
  private saveAndAdd(): void {
    const failing = this.status.state === 'error' && this.previewId === this.draft.id ? this.status.message : null
    const script = this.save()
    if (!script) return
    this.stopPreview()
    if (failing) return this.say('error', filled(words().popupScriptNotAdded, { error: failing }), { line: this.status.line, column: this.status.column })
    this.chrome.host.chart.createIndicator(SCRIPT_PREFIX + script.id)
    this.say('ready', words().popupScriptAdded)
    this.renderList()
  }

  private duplicate(): void {
    const w = words()
    const name = uniqueName(filled(w.popupScriptCopyName, { name: cutName(this.draft.name, w.popupScriptUntitled) }), getScripts().map((script) => script.name))
    const copy = saveScript({ name: cutName(name, w.popupScriptUntitled), pane: this.draft.pane, source: this.draft.source })
    this.edit(copy, filled(w.popupScriptDuplicated, { name: copy.name }))
  }

  /** Delete: a second press says yes. Its indicators leave the charts with it. */
  private remove(): void {
    if (!getScript(this.draft.id)) return
    if (this.confirm !== 'delete') {
      this.confirm = 'delete'
      this.renderActions()
      return
    }
    this.confirm = null
    removeScript(this.draft.id)
    this.stopPreview()
    this.edit(this.newDraft(), words().popupScriptDeleted)
    ;(this.root.querySelector('[data-se-new]') as HTMLElement).focus({ preventScroll: true })
  }

  private startEditing(): void {
    const view = this.builtin
    if (!view) return
    view.editing = true
    this.status = { state: 'idle', message: filled(words().popupScriptBuiltinEditing, { name: view.short }) }
    this.render()
    this.source.focus({ preventScroll: true })
  }

  /** Save as copy: the built-in's code (as edited) as a script of the list's own; the built-in stays as it is. */
  private saveCopy(): void {
    const view = this.builtin
    if (!view) return
    const w = words()
    const copy = saveScript({ name: cutName(filled(w.popupScriptCopyName, { name: view.label }), w.popupScriptUntitled), pane: view.pane, source: view.draft })
    this.stopPreview()
    this.edit(copy, filled(w.popupScriptCopied, { name: copy.name, short: view.short }))
    this.status.state = 'ready'
    this.renderStatus()
  }

  /** Revert to original: a second press says yes; every one of it on the page's charts runs the original again. */
  private revert(): void {
    const view = this.builtin
    const runtime = this.chrome.host.indicators.runtime
    if (!view || !runtime) return
    if (this.confirm !== 'revert') {
      this.confirm = 'revert'
      this.renderActions()
      return
    }
    this.confirm = null
    runtime.registry.revert(view.id)
    this.stopPreview()
    const source = runtime.registry.source(view.id) ?? view.draft
    this.builtin = { ...view, editing: false, draft: source, saved: source, modified: false }
    this.status = { state: 'ready', message: filled(words().popupScriptReverted, { name: view.short }) }
    this.render()
  }

  /** The mistake's message puts the caret where the mistake is, and its line in view. */
  private goToError(): void {
    const { source } = this
    const line = markedLine(this.status, source.value)
    if (line === null) return
    const offset = offsetOfPosition(source.value, line, this.status.column ?? 1)
    source.focus({ preventScroll: true })
    source.setSelectionRange(offset, offset)
    const style = getComputedStyle(source)
    const height = parseFloat(style.lineHeight) || 18
    const top = lineTop(line, height, parseFloat(style.paddingTop) || 0)
    if (top < source.scrollTop || top + height > source.scrollTop + source.clientHeight) source.scrollTop = Math.max(0, top - source.clientHeight / 3)
    this.syncScroll()
  }
}
