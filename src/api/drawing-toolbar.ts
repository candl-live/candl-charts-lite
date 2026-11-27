import { icon } from '../drawings/drawing-icons'
import { TOOLBAR_GROUPS } from '../drawings/toolbar-groups'
import { DRAWING_TOOLS } from '../drawings/tools'
import type { DrawingLayer } from '../drawings/drawing-layer'
import type { DrawingKind, DrawingTool } from '../drawings/types'

/** The sidebar's width (px): the chart draws to its right. */
import { TOOLBAR_WIDTH } from './toolbar-width'
import { ensureStyleElement, escapeHtml } from './html'
export { TOOLBAR_WIDTH }

/** What the sidebar works on. */
export interface ToolbarHost {
  /** The tool in use: a drawing tool, 'crosshair', 'arrow' or 'measure'. */
  tool(): DrawingTool
  setTool(tool: DrawingTool): void
  /** The tools this chart may use. */
  allowed(kind: DrawingKind): boolean
  magnet(): boolean
  setMagnet(on: boolean): void
  stats(): { total: number; locked: number; hidden: number }
  lockAll(locked: boolean): void
  hideAll(hidden: boolean): void
  removeAll(): void
}

/** The sidebar's host for a drawing layer: `allowed` says which tools the chart may use, `toolSet` hears of each tool picked. */
export function sidebarHost(drawings: DrawingLayer, allowed: (kind: DrawingKind) => boolean, toolSet: () => void): ToolbarHost {
  return {
    tool: () => drawings.getTool(),
    setTool: (tool) => {
      drawings.setTool(tool)
      toolSet()
    },
    allowed,
    magnet: () => drawings.getMagnet().on,
    setMagnet: (on) => drawings.setMagnet(on, drawings.getMagnet().strength),
    stats: () => drawings.drawingStats(),
    lockAll: (locked) => drawings.setDrawingsLocked(drawings.drawingIds(), locked),
    hideAll: (hidden) => drawings.setDrawingsHidden(drawings.drawingIds(), hidden),
    removeAll: () => drawings.clearAll(),
  }
}

const STYLE_ID = 'candl-charts-toolbar'
const STYLE = `
.candl-toolbar, .candl-tool-menu { --tb-bg: #ffffff; --tb-fg: #1f2430; --tb-hint: #6b7280; --tb-border: #e3e6ec; --tb-hover: #eef0f4; --tb-active: #e4ebff; --tb-accent: #2962ff; --tb-shadow: 0 8px 24px rgba(20, 24, 36, 0.16); }
.candl-toolbar[data-theme="dark"], .candl-tool-menu[data-theme="dark"] { --tb-bg: #16181d; --tb-fg: #e6e8ee; --tb-hint: #9aa1ad; --tb-border: #2a2e37; --tb-hover: #232730; --tb-active: #23304f; --tb-accent: #7aa2ff; --tb-shadow: 0 8px 24px rgba(0, 0, 0, 0.4); }
.candl-toolbar { position: absolute; z-index: 6; top: 0; bottom: 0; left: 0; width: ${TOOLBAR_WIDTH}px; box-sizing: border-box; display: flex; flex-direction: column; justify-content: space-between; align-items: center; padding: 6px 0; background: var(--tb-bg); border-right: 1px solid var(--tb-border); color: var(--tb-fg); font: 13px/1.3 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; overflow-y: auto; scrollbar-width: none; }
.candl-toolbar::-webkit-scrollbar { display: none; }
.candl-toolbar-block { display: flex; flex-direction: column; align-items: center; gap: 2px; }
.candl-toolbar-sep { width: 24px; height: 1px; margin: 5px 0; background: var(--tb-border); }
.candl-toolbar button { position: relative; display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; padding: 0; border: 0; border-radius: 4px; background: transparent; color: inherit; cursor: pointer; }
.candl-toolbar button:hover { background: var(--tb-hover); }
.candl-toolbar button:focus-visible { outline: 1px solid var(--tb-accent); outline-offset: -1px; }
.candl-toolbar button.is-on { background: var(--tb-active); color: var(--tb-accent); }
.candl-toolbar button:disabled { opacity: 0.35; cursor: default; background: transparent; }
.candl-toolbar svg { width: 24px; height: 24px; }
.candl-toolbar .candl-toolbar-more { position: absolute; right: 2px; bottom: 2px; width: 0; height: 0; border-left: 4px solid transparent; border-bottom: 4px solid currentColor; opacity: 0.55; }
.candl-tool-menu { position: absolute; z-index: 20; min-width: 220px; max-height: calc(100% - 16px); overflow-y: auto; padding: 4px; box-sizing: border-box; background: var(--tb-bg); color: var(--tb-fg); border: 1px solid var(--tb-border); border-radius: 6px; box-shadow: var(--tb-shadow); font: 13px/1.3 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
.candl-tool-menu[hidden] { display: none; }
.candl-tool-menu h4 { margin: 8px 8px 4px; font-size: 11px; font-weight: 600; letter-spacing: 0.06em; color: var(--tb-hint); }
.candl-tool-menu button { display: flex; align-items: center; gap: 10px; width: 100%; padding: 5px 8px; border: 0; border-radius: 4px; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.candl-tool-menu button:hover { background: var(--tb-hover); }
.candl-tool-menu button.is-on { color: var(--tb-accent); }
.candl-tool-menu svg { width: 22px; height: 22px; flex: none; }
`

const ensureStyle = (): void => ensureStyleElement(STYLE_ID, STYLE)

const POINTER_LABELS: Record<string, string> = { crosshair: 'Cross', arrow: 'Arrow', measure: 'Measure' }

function labelOf(tool: DrawingTool): string {
  return POINTER_LABELS[tool] ?? DRAWING_TOOLS[tool as DrawingKind]?.label ?? tool
}

interface Group {
  id: string
  noun: string
  tools: DrawingTool[]
  sections: Array<{ title: string; tools: DrawingTool[] }>
}

/**
 * The drawing sidebar down the chart's left edge: the pointer, a button for each
 * group of tools (the last one used from it; again, or its corner, opens the
 * group's list), measure, then the magnet and lock, hide and remove all.
 */
export class DrawingToolbar {
  readonly element: HTMLDivElement
  private readonly menu: HTMLDivElement
  private readonly groups: Group[]
  /** Each group's tool on its button: the last one picked from it. */
  private readonly current = new Map<string, DrawingTool>()
  private openGroup: string | null = null
  private readonly cleanups: Array<() => void> = []

  constructor(private readonly container: HTMLElement, private readonly host: ToolbarHost, theme: 'light' | 'dark') {
    ensureStyle()
    const usable = (tool: DrawingTool): boolean =>
      tool === 'crosshair' || tool === 'arrow' || (tool in DRAWING_TOOLS && DRAWING_TOOLS[tool as DrawingKind].text === undefined && host.allowed(tool as DrawingKind))
    this.groups = TOOLBAR_GROUPS.map((group) => ({
      id: group.id,
      noun: group.noun,
      tools: group.tools.filter(usable),
      sections: group.sections.map((section) => ({ title: section.title, tools: section.tools.filter(usable) })).filter((section) => section.tools.length > 0),
    })).filter((group) => group.tools.length > 0)
    for (const group of this.groups) this.current.set(group.id, group.tools[0])

    this.element = document.createElement('div')
    this.element.className = 'candl-toolbar'
    this.element.setAttribute('role', 'toolbar')
    this.element.setAttribute('aria-label', 'Drawing tools')
    this.element.setAttribute('aria-orientation', 'vertical')
    this.menu = document.createElement('div')
    this.menu.className = 'candl-tool-menu'
    this.menu.setAttribute('role', 'menu')
    this.menu.hidden = true
    container.append(this.element, this.menu)
    this.setTheme(theme)
    this.render()

    const listen = <K extends keyof HTMLElementEventMap>(target: HTMLElement | Document, type: K, handler: (event: HTMLElementEventMap[K]) => void): void => {
      target.addEventListener(type, handler as EventListener)
      this.cleanups.push(() => target.removeEventListener(type, handler as EventListener))
    }
    // The bar's presses are its own, not the start of a chart drag.
    listen(this.element, 'pointerdown', (event) => event.stopPropagation())
    listen(this.menu, 'pointerdown', (event) => event.stopPropagation())
    listen(this.element, 'click', (event) => this.onBarClick(event))
    listen(this.menu, 'click', (event) => this.onMenuClick(event))
    // A press anywhere else closes the list.
    listen(document, 'pointerdown', (event) => {
      if (this.openGroup && !this.menu.contains(event.target as Node) && !this.element.contains(event.target as Node)) this.closeMenu()
    })
    listen(container, 'keydown', (event) => {
      if (event.key === 'Escape' && this.openGroup) {
        event.stopPropagation()
        this.closeMenu()
      }
    })
  }

  setTheme(theme: 'light' | 'dark'): void {
    this.element.dataset.theme = theme
    this.menu.dataset.theme = theme
  }

  /** The tool, the magnet or the drawings changed: light the right buttons. */
  sync(): void {
    const tool = this.host.tool()
    for (const group of this.groups) {
      if (group.tools.includes(tool)) this.current.set(group.id, tool)
    }
    this.render()
  }

  destroy(): void {
    for (const cleanup of this.cleanups.splice(0)) cleanup()
    this.element.remove()
    this.menu.remove()
  }

  private render(): void {
    const tool = this.host.tool()
    const stats = this.host.stats()
    const allLocked = stats.total > 0 && stats.locked === stats.total
    const allHidden = stats.total > 0 && stats.hidden === stats.total
    const groupButton = (group: Group): string => {
      const shown = this.current.get(group.id) as DrawingTool
      const on = group.tools.includes(tool)
      const label = `${labelOf(shown)}; open ${group.noun} tools`
      const more = group.tools.length > 1 ? '<span class="candl-toolbar-more" data-more></span>' : ''
      return `<button type="button" data-group="${group.id}" class="${on ? 'is-on' : ''}" aria-label="${escapeHtml(label)}" title="${escapeHtml(labelOf(shown))}">${icon(shown)}${more}</button>`
    }
    const [pointer, ...rest] = this.groups[0]?.id === 'pointer' ? this.groups : [undefined, ...this.groups]
    const button = (action: string, label: string, name: string, on: boolean, disabled = false): string =>
      `<button type="button" data-action="${action}" class="${on ? 'is-on' : ''}" aria-label="${label}" title="${label}" aria-pressed="${on}"${disabled ? ' disabled' : ''}>${icon(name)}</button>`
    this.element.innerHTML = `
      <div class="candl-toolbar-block">
        ${pointer ? groupButton(pointer) + '<span class="candl-toolbar-sep"></span>' : ''}
        ${rest.map((group) => groupButton(group as Group)).join('')}
        <button type="button" data-action="measure" class="${tool === 'measure' ? 'is-on' : ''}" aria-label="Measure" title="Measure">${icon('measure')}</button>
      </div>
      <div class="candl-toolbar-block">
        ${button('magnet', this.host.magnet() ? 'Magnet: on' : 'Magnet: off', 'magnet', this.host.magnet())}
        <span class="candl-toolbar-sep"></span>
        ${button('lock-all', allLocked ? 'Unlock all drawings' : 'Lock all drawings', allLocked ? 'padlock' : 'padlock-open', allLocked, stats.total === 0)}
        ${button('hide-all', allHidden ? 'Show all drawings' : 'Hide all drawings', allHidden ? 'bar-eye-off' : 'bar-eye', allHidden, stats.total === 0)}
        ${button('remove-all', 'Remove all drawings', 'bar-trash', false, stats.total === stats.locked)}
      </div>`
  }

  private onBarClick(event: MouseEvent): void {
    const target = event.target as Element
    const button = target.closest<HTMLButtonElement>('button')
    if (!button || button.disabled) return
    const groupId = button.dataset.group
    if (groupId) {
      const shown = this.current.get(groupId) as DrawingTool
      const group = this.groups.find((entry) => entry.id === groupId)
      const onMore = target.closest('[data-more]') !== null
      if ((onMore || this.host.tool() === shown) && group && group.tools.length > 1) {
        if (this.openGroup === groupId) this.closeMenu()
        else this.openMenu(group, button)
        return
      }
      this.closeMenu()
      this.host.setTool(shown)
      this.sync()
      return
    }
    this.closeMenu()
    const stats = this.host.stats()
    switch (button.dataset.action) {
      case 'measure': this.host.setTool(this.host.tool() === 'measure' ? 'crosshair' : 'measure'); break
      case 'magnet': this.host.setMagnet(!this.host.magnet()); break
      case 'lock-all': this.host.lockAll(!(stats.total > 0 && stats.locked === stats.total)); break
      case 'hide-all': this.host.hideAll(!(stats.total > 0 && stats.hidden === stats.total)); break
      case 'remove-all': this.host.removeAll(); break
    }
    this.sync()
  }

  private openMenu(group: Group, button: HTMLElement): void {
    this.openGroup = group.id
    const tool = this.host.tool()
    const sections = group.sections.length > 0 ? group.sections : [{ title: '', tools: group.tools }]
    this.menu.innerHTML = sections.map((section) =>
      (section.title ? `<h4>${escapeHtml(section.title)}</h4>` : '')
      + section.tools.map((entry) => `<button type="button" role="menuitem" data-tool="${entry}" class="${entry === tool ? 'is-on' : ''}">${icon(entry)}<span>${escapeHtml(labelOf(entry))}</span></button>`).join(''),
    ).join('')
    this.menu.hidden = false
    // Beside the button, kept inside the chart.
    const box = this.container.getBoundingClientRect()
    const at = button.getBoundingClientRect()
    this.menu.style.left = `${at.right - box.left + 6}px`
    const height = this.menu.getBoundingClientRect().height
    this.menu.style.top = `${Math.max(8, Math.min(at.top - box.top, box.height - height - 8))}px`
  }

  private closeMenu(): void {
    this.openGroup = null
    this.menu.hidden = true
  }

  private onMenuClick(event: MouseEvent): void {
    const item = (event.target as Element).closest<HTMLElement>('[data-tool]')
    if (!item || !this.openGroup) return
    const tool = item.dataset.tool as DrawingTool
    this.current.set(this.openGroup, tool)
    this.closeMenu()
    this.host.setTool(tool)
    this.sync()
  }
}
