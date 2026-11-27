import { icon } from '../drawings/drawing-icons'
import { MEASURE_AFTER, TOOLBAR_BLOCKS, TOOLBAR_GROUPS } from '../drawings/toolbar-groups'
import { DRAWING_TOOLS } from '../drawings/tools'
import type { DrawingLayer } from '../drawings/drawing-layer'
import type { DrawingKind, DrawingTool } from '../drawings/types'
import type { ChartColors } from '../chart/themes'
import { words } from '../core/locale'
import { TOOLBAR_WIDTH } from './toolbar-width'
import { ensureStyleElement, escapeHtml } from './html'
import { paint } from './ui-tokens'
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
  /** The magnet's pull: 1 weak (near bars), 3 strong (always snaps). */
  magnetStrength(): number
  setMagnetStrength(strength: number): void
  stats(): { total: number; locked: number; hidden: number }
  lockAll(locked: boolean): void
  hideAll(hidden: boolean): void
  removeAll(): void
  /** The light/dark switch at the sidebar's foot, when it has one. */
  themeButton: boolean
  theme(): 'light' | 'dark'
  setTheme(theme: 'light' | 'dark'): void
}

/** The sidebar's host for a drawing layer: `allowed` says which tools the chart may use, `toolSet` hears of each tool picked; `chart` switches the theme. */
export function sidebarHost(drawings: DrawingLayer, allowed: (kind: DrawingKind) => boolean, toolSet: () => void,
  chart?: { getTheme(): 'light' | 'dark'; setTheme(theme: 'light' | 'dark'): void }, themeButton = true): ToolbarHost {
  return {
    tool: () => drawings.getTool(),
    setTool: (tool) => {
      drawings.setTool(tool)
      toolSet()
    },
    allowed,
    magnet: () => drawings.getMagnet().on,
    setMagnet: (on) => drawings.setMagnet(on, drawings.getMagnet().strength),
    magnetStrength: () => drawings.getMagnet().strength,
    setMagnetStrength: (strength) => drawings.setMagnet(true, strength),
    stats: () => drawings.drawingStats(),
    lockAll: (locked) => drawings.setDrawingsLocked(drawings.drawingIds(), locked),
    hideAll: (hidden) => drawings.setDrawingsHidden(drawings.drawingIds(), hidden),
    removeAll: () => drawings.clearAll(),
    themeButton: themeButton && !!chart,
    theme: () => chart?.getTheme() ?? 'light',
    setTheme: (theme) => chart?.setTheme(theme),
  }
}

const STYLE_ID = 'candl-charts-toolbar'
// The bars' colours (ui-tokens.ts): 40 px cells with a 4 px ring, thin lines between blocks, a mark in the corner of what opens a list.
const STYLE = `
/* It floats over the chart, which draws under it: only the panel takes presses, the strip round it is the chart's. */
.candl-toolbar { position: absolute; z-index: 6; top: 0; bottom: 0; left: 0; width: ${TOOLBAR_WIDTH}px; padding: 4px; pointer-events: none; }
.candl-toolbar-panel { width: 40px; max-height: 100%; display: flex; flex-direction: column; align-items: center; background: var(--cb-bg); box-shadow: var(--cb-bar-shadow); color: var(--cb-muted); border-radius: 4px; overflow-x: hidden; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; pointer-events: auto; }
.candl-toolbar-panel::-webkit-scrollbar { display: none; }
.candl-toolbar-sep { flex: none; width: 16px; height: 1px; margin: 4px auto; background: var(--cb-border); }
.candl-toolbar button { position: relative; flex: none; display: grid; place-items: center; width: 40px; height: 40px; padding: 8px; border: 0; border-radius: 8px; box-shadow: inset 0 0 0 4px var(--cb-bg); background: transparent; color: inherit; cursor: pointer; }
.candl-toolbar button:hover { background: var(--cb-hover); color: var(--cb-fg); }
.candl-toolbar button.is-on { background: var(--cb-accent); color: var(--cb-accent-fg); }
.candl-toolbar button[aria-pressed="true"] { background: color-mix(in srgb, var(--cb-accent) 24%, transparent); color: var(--cb-accent-text); }
.candl-toolbar button.is-on:not([aria-pressed]) > svg g[opacity] { opacity: 0.85; }
.candl-toolbar button:disabled { opacity: 0.4; cursor: default; background: transparent; color: inherit; }
.candl-toolbar button:focus-visible { outline: 2px solid var(--cb-ring); outline-offset: -2px; }
.candl-toolbar svg { width: 24px; height: 24px; }
.candl-toolbar-more { position: absolute; right: 0; bottom: 0; width: 16px; height: 16px; }
.candl-toolbar-more::after { content: ''; position: absolute; right: 6px; bottom: 6px; border-left: 4px solid transparent; border-bottom: 4px solid currentColor; opacity: 0.45; }
.candl-toolbar button:hover .candl-toolbar-more::after, .candl-toolbar button.is-on .candl-toolbar-more::after { opacity: 0.9; }
.candl-tool-menu { position: absolute; z-index: 20; min-width: 178px; max-height: calc(100% - 16px); overflow-y: auto; overscroll-behavior: contain; padding: 4px; background: var(--cb-bg); color: var(--cb-muted); border-radius: 4px; box-shadow: var(--cb-shadow); font-size: 13px; line-height: normal; }
.candl-tool-menu[hidden] { display: none; }
.candl-tool-menu.is-magnet { width: 178px; }
.candl-tool-menu section + section { margin-top: 4px; padding-top: 4px; border-top: 1px solid var(--cb-border); }
.candl-tool-menu h4 { margin: 0; padding: 10px 8px 4px; font-size: 11px; font-weight: 500; letter-spacing: 0.06em; text-transform: uppercase; color: var(--cb-hint); }
.candl-tool-menu button { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 32px; padding: 4px 8px; border: 0; border-radius: 4px; background: transparent; color: var(--cb-muted); font: inherit; font-size: 14px; text-align: left; cursor: pointer; }
.candl-tool-menu button:hover { color: var(--cb-fg); background: var(--cb-hover); }
.candl-tool-menu button.is-on { color: var(--cb-fg); background: var(--cb-active); }
.candl-tool-menu svg { width: 24px; height: 24px; flex: none; }
.candl-tool-menu small { margin-left: auto; color: var(--cb-hint); font-size: 12px; }
`

const ensureStyle = (): void => ensureStyleElement(STYLE_ID, STYLE)

const POINTER_LABELS: Record<string, string> = { crosshair: 'Cross', arrow: 'Arrow', measure: 'Measure' }
const MAGNET_STRENGTHS = [{ value: 1, label: 'Weak', hint: 'Near bars' }, { value: 3, label: 'Strong', hint: 'Always snap' }] as const
const SEPARATOR = '<span class="candl-toolbar-sep" role="separator" aria-orientation="horizontal"></span>'
const MORE = '<span class="candl-toolbar-more" data-more></span>'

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
 * The drawing sidebar: a panel floating 4 px in from the chart's left edge. Top
 * down, in blocks with a thin line between: the pointer; lines, Fibonacci and
 * patterns; positions and measure; shapes and annotations; the smart tools;
 * then the magnet; lock, hide and remove all; and the light/dark switch. A
 * group's button arms the last tool used from it; again, or its corner mark,
 * opens the group's list. The magnet's corner mark opens its strength.
 */
export class DrawingToolbar {
  readonly element: HTMLDivElement
  private readonly panel: HTMLDivElement
  private readonly menu: HTMLDivElement
  private readonly groups: Group[]
  /** Each group's tool on its button: the last one picked from it. */
  private readonly current = new Map<string, DrawingTool>()
  /** The group whose list is open, or 'magnet'. */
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
    this.panel = document.createElement('div')
    this.panel.className = 'candl-toolbar-panel'
    this.panel.setAttribute('role', 'toolbar')
    this.panel.setAttribute('aria-label', 'Drawing tools')
    this.panel.setAttribute('aria-orientation', 'vertical')
    this.element.appendChild(this.panel)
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

  /** The theme, and the chart's ground and accent: the bars' colours. */
  setTheme(theme: 'light' | 'dark', colors?: ChartColors): void {
    for (const element of [this.element, this.menu]) {
      if (colors) paint(element, theme, colors)
      else element.dataset.theme = theme
    }
    if (colors) this.render()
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
    const { host } = this
    const tool = host.tool()
    const stats = host.stats()
    const allLocked = stats.total > 0 && stats.locked === stats.total
    const allHidden = stats.total > 0 && stats.hidden === stats.total
    const groupButton = (group: Group): string => {
      const shown = this.current.get(group.id) as DrawingTool
      const on = group.tools.includes(tool)
      const label = `${labelOf(shown)}; open ${group.noun} tools`
      const more = group.tools.length > 1 ? MORE : ''
      return `<button type="button" data-group="${group.id}" class="${on ? 'is-on' : ''}" aria-label="${escapeHtml(label)}" title="${escapeHtml(labelOf(shown))}">${icon(shown)}${more}</button>`
    }
    const button = (action: string, label: string, name: string, on: boolean, disabled = false, more = ''): string =>
      `<button type="button" data-action="${action}" aria-label="${label}" title="${label}" aria-pressed="${on}"${disabled ? ' disabled' : ''}>${icon(name)}${more}</button>`
    const tools = this.groups.map((group, index) => (index > 0 && TOOLBAR_BLOCKS.has(group.id) ? SEPARATOR : '') + groupButton(group)
      + (group.id === MEASURE_AFTER ? `<button type="button" data-action="measure" class="${tool === 'measure' ? 'is-on' : ''}" aria-label="Measure" title="Measure">${icon('measure')}</button>` : '')).join('')
    const theme = host.theme()
    const themeName = words().darkTheme ?? 'Dark theme'
    this.panel.innerHTML = tools
      + (this.groups.some((group) => group.id === MEASURE_AFTER) ? '' : `<button type="button" data-action="measure" class="${tool === 'measure' ? 'is-on' : ''}" aria-label="Measure" title="Measure">${icon('measure')}</button>`)
      + SEPARATOR + button('magnet', host.magnet() ? 'Magnet: on' : 'Magnet: off', 'magnet', host.magnet(), false, MORE)
      + SEPARATOR
      + button('lock-all', allLocked ? 'Unlock all drawings' : 'Lock all drawings', allLocked ? 'padlock' : 'padlock-open', allLocked, stats.total === 0)
      + button('hide-all', allHidden ? 'Show all drawings' : 'Hide all drawings', allHidden ? 'bar-eye-off' : 'bar-eye', allHidden, stats.total === 0)
      + button('remove-all', 'Remove all drawings', 'bar-trash', false, stats.total === stats.locked)
      + (host.themeButton ? SEPARATOR + `<button type="button" data-action="theme" role="switch" aria-checked="${theme === 'dark'}" aria-label="${escapeHtml(themeName)}" title="${escapeHtml(themeName)}">${icon(`theme-${theme}`)}</button>` : '')
  }

  private onBarClick(event: MouseEvent): void {
    const target = event.target as Element
    const button = target.closest<HTMLButtonElement>('button')
    if (!button || button.disabled) return
    const onMore = target.closest('[data-more]') !== null
    const groupId = button.dataset.group
    if (groupId) {
      const shown = this.current.get(groupId) as DrawingTool
      const group = this.groups.find((entry) => entry.id === groupId)
      if ((onMore || this.host.tool() === shown) && group && group.tools.length > 1) {
        if (this.openGroup === groupId) this.closeMenu()
        else this.openMenu(group.id, this.toolsMenu(group), button)
        return
      }
      this.closeMenu()
      this.host.setTool(shown)
      this.sync()
      return
    }
    const action = button.dataset.action
    if (action === 'magnet' && onMore) {
      if (this.openGroup === 'magnet') this.closeMenu()
      else this.openMenu('magnet', this.magnetMenu(), button)
      return
    }
    this.closeMenu()
    const stats = this.host.stats()
    switch (action) {
      case 'measure': this.host.setTool(this.host.tool() === 'measure' ? 'crosshair' : 'measure'); break
      case 'magnet': this.host.setMagnet(!this.host.magnet()); break
      case 'lock-all': this.host.lockAll(!(stats.total > 0 && stats.locked === stats.total)); break
      case 'hide-all': this.host.hideAll(!(stats.total > 0 && stats.hidden === stats.total)); break
      case 'remove-all': this.host.removeAll(); break
      case 'theme':
        this.host.setTheme(this.host.theme() === 'dark' ? 'light' : 'dark')
        this.render()
        this.panel.querySelector<HTMLElement>('[data-action="theme"]')?.focus()
        return
    }
    this.sync()
  }

  private toolsMenu(group: Group): string {
    const tool = this.host.tool()
    const sections = group.sections.length > 0 ? group.sections : [{ title: '', tools: group.tools }]
    return sections.map((section) => '<section>' + (section.title ? `<h4>${escapeHtml(section.title)}</h4>` : '')
      + section.tools.map((entry) => `<button type="button" role="menuitem" data-tool="${entry}" class="${entry === tool ? 'is-on' : ''}">${icon(entry)}<span>${escapeHtml(labelOf(entry))}</span></button>`).join('')
      + '</section>').join('')
  }

  private magnetMenu(): string {
    const strength = this.host.magnetStrength()
    return MAGNET_STRENGTHS.map((option) => `<button type="button" role="menuitemradio" aria-checked="${strength === option.value}" class="${strength === option.value ? 'is-on' : ''}" data-strength="${option.value}"><span>${option.label}</span><small>${option.hint}</small></button>`).join('')
  }

  /** A list 8 px right of its button, kept inside the chart. */
  private openMenu(id: string, markup: string, button: HTMLElement): void {
    this.openGroup = id
    this.menu.innerHTML = markup
    this.menu.classList.toggle('is-magnet', id === 'magnet')
    this.menu.hidden = false
    const box = this.container.getBoundingClientRect()
    const at = button.getBoundingClientRect()
    this.menu.style.left = `${at.right - box.left + 8}px`
    const height = this.menu.getBoundingClientRect().height
    this.menu.style.top = `${Math.max(8, Math.min(at.top - box.top, box.height - height - 8))}px`
  }

  private closeMenu(): void {
    this.openGroup = null
    this.menu.hidden = true
  }

  private onMenuClick(event: MouseEvent): void {
    const item = (event.target as Element).closest<HTMLElement>('[data-tool], [data-strength]')
    const open = this.openGroup
    if (!item || !open) return
    this.closeMenu()
    if (item.dataset.strength) this.host.setMagnetStrength(Number(item.dataset.strength))
    else {
      const tool = item.dataset.tool as DrawingTool
      this.current.set(open, tool)
      this.host.setTool(tool)
    }
    this.sync()
  }
}
