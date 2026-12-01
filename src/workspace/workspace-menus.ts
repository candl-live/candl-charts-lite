/**
 * The layout menu and the desktops menu, as candl.live has them: its own chunk,
 * fetched when one first opens. Up and down move through a menu, Enter or Space
 * picks, Escape closes it and puts focus back on its button (the top bar's
 * DropMenu); below 600 px a menu is a sheet across the bottom.
 */
import { ensureStyleElement, escapeHtml } from '../api/html'
import { DropMenu } from '../api/top-bar/drop-menu'
import { chartCount, layoutIcon, PHONE_LAYOUTS, type LayoutId } from './layouts'
import { layoutFits, layoutRoom, layoutsByCount } from './room'
import { SYNC_KEYS } from './sync'
import { fill, layoutName } from './words'
import { checkMenuWords, menuWords as wsWords } from './menu-words'
import type { Workspace } from './workspace'

// As candl.live draws them: the layouts in rows by how many charts, six tiles to a line, each tile framed, the one in use
// in the accent; the switches with an info mark; the desktops' actions with their icons.
const STYLE = `
.candl-pop-layouts { width: 292px; padding: 8px; }
.candl-pop-desks { width: 260px; }
.candl-ws-rows { display: grid; gap: 6px; }
.candl-ws-row { display: grid; grid-template-columns: 14px minmax(0, 1fr); gap: 8px; align-items: start; }
.candl-ws-count { padding-top: 9px; color: var(--cb-hint); font-size: 11px; text-align: center; font-variant-numeric: tabular-nums; }
.candl-ws-tiles { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 4px; }
.candl-pop .candl-ws-tile { width: 100%; min-height: 32px; height: 32px; padding: 0; justify-content: center; border: 1px solid var(--cb-border); color: var(--cb-muted); }
.candl-pop .candl-ws-tile:hover { color: var(--cb-fg); background: var(--cb-hover); }
.candl-pop .candl-ws-tile[aria-checked="true"] { color: var(--cb-accent-text); border-color: var(--cb-accent); background: transparent; }
.candl-pop .candl-ws-tile[aria-disabled="true"] { opacity: 0.45; }
.candl-ws-help { display: inline-flex; margin-left: 4px; color: var(--cb-hint); }
.candl-pop .candl-ws-help svg { width: 16px; height: 16px; }
.candl-ws-sync > span:first-child { display: inline-flex; align-items: center; }
.candl-ws-note { margin: 2px 8px 4px; color: var(--cb-hint); font-size: 12px; line-height: 1.4; }
.candl-ws-note[hidden] { display: none; }
.candl-pop .candl-ws-switch { justify-content: space-between; }
.candl-ws-switch i { position: relative; flex: none; width: 28px; height: 16px; border-radius: 8px; background: var(--cb-border); }
.candl-ws-switch i::after { content: ''; position: absolute; top: 2px; left: 2px; width: 12px; height: 12px; border-radius: 50%; background: var(--cb-fg); transition: transform 0.12s; }
.candl-ws-switch[aria-checked="true"] i { background: var(--cb-accent); }
.candl-ws-switch[aria-checked="true"] i::after { transform: translateX(12px); background: #ffffff; }
.candl-ws-rule { height: 1px; margin: 4px 0; background: var(--cb-border); }
.candl-pop .candl-pop-choice[aria-disabled="true"] { opacity: 0.45; cursor: default; }
.candl-ws-form { display: grid; gap: 8px; padding: 6px 8px 8px; }
.candl-ws-form label { display: grid; gap: 4px; color: var(--cb-hint); font-size: 12px; }
.candl-ws-form input { height: 32px; padding: 0 8px; border: 0; outline: 0; border-radius: 4px; background: var(--cb-field); color: var(--cb-fg); font: inherit; font-size: 14px; }
.candl-ws-form p { margin: 0; color: var(--cb-hint); font-size: 12px; line-height: 1.4; }
.candl-ws-form p[role="alert"] { color: #ff4d5e; }
.candl-ws-actions { display: flex; justify-content: flex-end; gap: 6px; }
.candl-pop .candl-ws-actions button { height: 32px; padding: 0 12px; color: var(--cb-fg); background: var(--cb-active); }
.candl-pop .candl-ws-actions button.is-primary { color: #ffffff; background: var(--cb-accent); }
.candl-pop .candl-ws-actions button.is-danger { color: #ffffff; background: #e5484d; }
`

/** An icon on the 24 px grid in the bars' one-pixel lines. */
const icon = (paths: string): string => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`

/** The desktops menu's actions' icons, candl.live's. */
const ACTION_ICONS: Record<string, string> = {
  new: '<path d="M12.5 6.5V18.5M6.5 12.5H18.5"/>',
  duplicate: '<g opacity="0.6"><path d="M5.5 15.5H5A1.5 1.5 0 0 1 3.5 14V5A1.5 1.5 0 0 1 5 3.5H14A1.5 1.5 0 0 1 15.5 5V5.5"/></g><rect x="8.5" y="8.5" width="11" height="11" rx="1.5"/>',
  rename: '<path d="m15 5 4 4L8 20H4v-4L15 5Z"/>',
  delete: '<path d="M4.5 6.5H19.5M10.5 10.5V16.5M13.5 10.5V16.5"/><path d="M9.5 6.5V5A1.5 1.5 0 0 1 11 3.5h2A1.5 1.5 0 0 1 14.5 5v1.5"/><path d="M6.5 6.5V18.5a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2V6.5"/>',
}

type DeskView = { mode: 'list'; error?: string } | { mode: 'new' | 'duplicate' | 'rename'; name: string; error?: string } | { mode: 'delete'; error?: string }

export class WorkspaceMenus {
  private layoutMenu: DropMenu | null = null
  private deskMenu: DropMenu | null = null
  private desk: DeskView = { mode: 'list' }
  private anchor: HTMLElement | null = null
  /** The note under the layouts: why a layout can't be picked here. */
  private roomNote = ''

  constructor(private readonly workspace: Workspace) {
    ensureStyleElement('candl-charts-workspace-menus', STYLE)
    checkMenuWords()
  }

  isOpen(name: 'layout' | 'desktops'): boolean {
    return (name === 'layout' ? this.layoutMenu : this.deskMenu)?.isOpen() ?? false
  }

  toggle(name: 'layout' | 'desktops', button: HTMLElement): void {
    this.anchor = button
    const menu = name === 'layout' ? (this.layoutMenu ??= this.make('candl-pop-layouts', () => this.layoutMarkup(), (target) => this.layoutPress(target)))
      : (this.deskMenu ??= this.make('candl-pop-desks', () => this.deskMarkup(), (target) => this.deskPress(target), (input) => this.submit(input)))
    const other = name === 'layout' ? this.deskMenu : this.layoutMenu
    other?.close(false)
    if (!menu.isOpen()) {
      this.desk = { mode: 'list' }
      this.roomNote = ''
      const look = this.workspace.look()
      if (look) menu.setTheme(look.theme, look.colors)
    }
    menu.toggle()
  }

  /** The layout, the active chart or the desktops changed: an open menu says so. */
  refresh(): void {
    for (const menu of [this.layoutMenu, this.deskMenu]) if (menu?.isOpen()) menu.render()
  }

  destroy(): void {
    this.layoutMenu?.destroy()
    this.deskMenu?.destroy()
    this.layoutMenu = this.deskMenu = null
  }

  private make(className: string, render: () => string, press: (button: HTMLButtonElement) => boolean, enter?: (input: HTMLInputElement) => void): DropMenu {
    const look = this.workspace.look()
    return new DropMenu(this.workspace.root, className, () => (this.anchor?.isConnected ? this.anchor : null), () => 48, {
      render,
      press,
      enter: enter as ((input: HTMLInputElement | HTMLSelectElement) => void) | undefined,
      openChange: () => this.workspace.refreshBars(),
    }, look?.theme ?? 'light', look?.colors ?? { bg: '#ffffff', accent: '#7c3aed' } as never)
  }

  // ----- the layout menu ------------------------------------------------------------

  private layoutMarkup(): string {
    const w = wsWords()
    const current = this.workspace.getLayout()
    const { width, height, phone } = this.workspace.box()
    const ids = phone ? PHONE_LAYOUTS : undefined
    const rows = layoutsByCount(ids).map(({ count, layouts }) => {
      const tiles = layouts.map(({ id }) => {
        const name = layoutName(id)
        const on = phone ? Math.min(3, chartCount(current)) === chartCount(id) : id === current
        const tight = !phone && !layoutFits(id, width, height)
        const title = tight ? fill(w.layoutTight, { name }) : name
        return `<button type="button" class="candl-pop-choice candl-ws-tile" role="menuitemradio" tabindex="-1" aria-checked="${on}" data-layout="${id}" data-key="l-${id}" aria-label="${escapeHtml(name)}" title="${escapeHtml(title)}"${tight ? ' aria-disabled="true"' : ''}>${layoutIcon(id)}</button>`
      }).join('')
      const group = `${count} ${count === 1 ? w.layoutChart : w.layoutCharts}`
      return `<div class="candl-ws-row" role="group" aria-label="${escapeHtml(group)}"><span class="candl-ws-count" aria-hidden="true">${count}</span><div class="candl-ws-tiles">${tiles}</div></div>`
    }).join('')
    const info = icon('<path d="M12.5 11.5V16.5"/><circle cx="12.5" cy="12.5" r="8"/><path d="M11.6 8.5a0.9 0.9 0 1 0 1.8 0a0.9 0.9 0 1 0 -1.8 0Z" fill="currentColor" stroke="none"/>')
    const sync = this.workspace.getSync()
    const single = this.workspace.charts().length < 2
    const names: Record<string, [string, string]> = {
      symbol: [w.layoutSyncSymbol, w.layoutSyncSymbolHelp], interval: [w.layoutSyncInterval, w.layoutSyncIntervalHelp], crosshair: [w.layoutSyncCrosshair, w.layoutSyncCrosshairHelp],
      time: [w.layoutSyncTime, w.layoutSyncTimeHelp], dateRange: [w.layoutSyncDateRange, w.layoutSyncDateRangeHelp],
    }
    const switches = SYNC_KEYS.map((key) => {
      const [name, help] = names[key]!
      return `<button type="button" class="candl-pop-choice candl-ws-switch candl-ws-sync" role="menuitemcheckbox" tabindex="-1" aria-checked="${sync[key]}" data-sync="${key}" data-key="s-${key}" aria-description="${escapeHtml(help)}" title="${escapeHtml(help)}"><span>${escapeHtml(name)}<span class="candl-ws-help" aria-hidden="true">${info}</span></span><i aria-hidden="true"></i></button>`
    }).join('')
    const maximize = `<button type="button" class="candl-pop-choice candl-ws-switch" role="menuitemcheckbox" tabindex="-1" aria-checked="${this.workspace.isMaximized()}" data-maximize data-key="max"${single ? ' aria-disabled="true"' : ''}><span>${escapeHtml(w.layoutMaximize)}</span><i aria-hidden="true"></i></button>`
    return `<div role="menu" aria-label="${escapeHtml(w.layoutMenu)}"><div class="candl-ws-rows">${rows}</div>`
      + `<p class="candl-ws-note" role="status"${this.roomNote ? '' : ' hidden'}>${escapeHtml(this.roomNote)}</p>`
      + `<div class="candl-pop-heading" role="presentation">${escapeHtml(w.layoutSync)}</div>`
      + `${single ? `<p class="candl-ws-note">${escapeHtml(w.layoutSyncNote)}</p>` : ''}${switches}`
      + `<div class="candl-ws-rule" role="separator"></div>${maximize}</div>`
  }

  private layoutPress(button: HTMLButtonElement): boolean {
    const workspace = this.workspace
    const id = button.dataset.layout as LayoutId | undefined
    if (id) {
      if (button.getAttribute('aria-disabled') === 'true') {
        // A layout this box has no room for says what it needs, and stays unpicked.
        const room = layoutRoom(id)!
        this.roomNote = fill(wsWords().layoutRoom, { name: layoutName(id), count: chartCount(id), size: `${room.width.toLocaleString()} × ${room.height.toLocaleString()} px` })
        this.layoutMenu?.render()
        return false
      }
      workspace.setLayout(id)
      return true
    }
    const key = button.dataset.sync as (typeof SYNC_KEYS)[number] | undefined
    if (key) {
      workspace.setSync({ [key]: !workspace.getSync()[key] })
      this.layoutMenu?.render()
      return false
    }
    if (button.dataset.maximize !== undefined && button.getAttribute('aria-disabled') !== 'true') {
      workspace.setMaximized(!workspace.isMaximized())
      return true
    }
    return false
  }

  // ----- the desktops menu ----------------------------------------------------------

  private deskMarkup(): string {
    const w = wsWords()
    const view = this.desk
    const desktops = this.workspace.getDesktops()
    const current = desktops.find((desktop) => desktop.active) ?? desktops[0]!
    const error = view.error ? `<p role="alert">${escapeHtml(view.error)}</p>` : ''
    const head = `<div class="candl-pop-heading" role="presentation">${escapeHtml(w.desktopMenu)}</div>`
    if (view.mode === 'delete') {
      return `${head}<div class="candl-ws-form" role="group" aria-label="${escapeHtml(w.desktopDelete)}"><p>${escapeHtml(fill(w.desktopDeleteText, { name: current.name }))}</p>${error}`
        + `<div class="candl-ws-actions" role="menu"><button type="button" role="menuitem" tabindex="-1" data-desk="cancel" data-key="cancel">${escapeHtml(w.desktopCancel)}</button>`
        + `<button type="button" role="menuitem" tabindex="-1" class="is-danger" data-desk="confirm" data-key="confirm">${escapeHtml(w.desktopDeleteDo)}</button></div></div>`
    }
    if (view.mode !== 'list') {
      const submit = view.mode === 'rename' ? w.desktopRenameDo : view.mode === 'duplicate' ? w.desktopDuplicateDo : w.desktopCreate
      const hint = view.mode === 'new' ? w.desktopNewHint : view.mode === 'duplicate' ? fill(w.desktopDuplicateHint, { name: current.name }) : ''
      return `${head}<div class="candl-ws-form" role="group" aria-label="${escapeHtml(submit)}"><label>${escapeHtml(view.mode === 'rename' ? w.desktopNameRename : w.desktopName)}`
        + `<input type="text" maxlength="80" autocomplete="off" spellcheck="false" data-desk-name data-key="name" value="${escapeHtml(view.name)}"></label>`
        + `${hint ? `<p>${escapeHtml(hint)}</p>` : ''}${error}`
        + `<div class="candl-ws-actions" role="menu"><button type="button" role="menuitem" tabindex="-1" data-desk="cancel" data-key="cancel">${escapeHtml(w.desktopCancel)}</button>`
        + `<button type="button" role="menuitem" tabindex="-1" class="is-primary" data-desk="save" data-key="save">${escapeHtml(submit)}</button></div></div>`
    }
    const tick = icon('<path d="M5.5 12.5L10 17 18.5 7.5"/>')
    const blank = icon('')
    const list = desktops.map((desktop) => `<button type="button" class="candl-pop-choice" role="menuitemradio" tabindex="-1" aria-checked="${desktop.active}" data-open="${escapeHtml(desktop.id)}" data-key="d-${escapeHtml(desktop.id)}" title="${escapeHtml(desktop.name)}">${desktop.active ? tick : blank}<span>${escapeHtml(desktop.name)}</span></button>`).join('')
    const locked = !this.workspace.canRemoveDesktop(current.id)
    const action = (key: string, label: string, extra = ''): string => `<button type="button" class="candl-pop-choice" role="menuitem" tabindex="-1" data-desk="${key}" data-key="a-${key}"${extra}>${icon(ACTION_ICONS[key]!)}<span>${escapeHtml(label)}</span></button>`
    const lockedTitle = fill(w.desktopLocked, { name: current.name })
    return `${head}<div role="menu" aria-label="${escapeHtml(w.desktopMenu)}">${list}${error}<div class="candl-ws-rule" role="separator"></div>`
      + action('new', w.desktopNew) + action('duplicate', w.desktopDuplicate) + action('rename', w.desktopRename)
      + action('delete', w.desktopDelete, locked ? ` aria-disabled="true" title="${escapeHtml(lockedTitle)}"` : '') + '</div>'
  }

  private deskPress(button: HTMLButtonElement): boolean {
    const w = wsWords()
    const open = button.dataset.open
    if (open !== undefined) {
      this.attempt(() => this.workspace.switchDesktop(open))
      return this.desk.mode === 'list' && !this.desk.error
    }
    const current = this.workspace.getDesktops().find((desktop) => desktop.active)!
    switch (button.dataset.desk) {
      case 'new': return this.view({ mode: 'new', name: this.free(w.desktopNew) })
      case 'duplicate': return this.view({ mode: 'duplicate', name: this.free(fill(w.desktopCopy, { name: current.name })) })
      case 'rename': return this.view({ mode: 'rename', name: current.name })
      case 'delete': return button.getAttribute('aria-disabled') === 'true' ? false : this.view({ mode: 'delete' })
      case 'cancel': return this.view({ mode: 'list' })
      case 'confirm':
        if (!this.attempt(() => this.workspace.removeDesktop(current.id))) return false
        return true
      case 'save': {
        const input = this.deskMenu?.element.querySelector<HTMLInputElement>('[data-desk-name]')
        return input ? this.submit(input) : false
      }
    }
    return false
  }

  /** The name form's Create, Duplicate or Rename (its button, or Enter in its field). True closes the menu. */
  private submit(input: HTMLInputElement): boolean {
    const view = this.desk
    if (view.mode !== 'new' && view.mode !== 'duplicate' && view.mode !== 'rename') return false
    const name = input.value
    const current = this.workspace.getDesktops().find((desktop) => desktop.active)!
    const done = this.attempt(() => {
      if (view.mode === 'rename') this.workspace.renameDesktop(current.id, name)
      else if (view.mode === 'duplicate') this.workspace.duplicateDesktop(current.id, name)
      else this.workspace.createDesktop(name)
    }, { ...view, name })
    if (done) this.deskMenu?.close()
    return done
  }

  /** Run a desktop change; a refusal is shown in the menu (in `view`, else the list) and returns false. */
  private attempt(change: () => void, view: DeskView = { mode: 'list' }): boolean {
    try {
      change()
      this.desk = { mode: 'list' }
      return true
    } catch (error) {
      this.view({ ...view, error: error instanceof Error ? error.message : String(error) })
      return false
    }
  }

  /** Show a view of the desktops menu; a name form's field takes focus. Always false: the menu stays open. */
  private view(next: DeskView): false {
    this.desk = next
    const menu = this.deskMenu
    if (!menu) return false
    menu.render()
    const input = menu.element.querySelector<HTMLInputElement>('[data-desk-name]')
    if (input) {
      input.focus({ preventScroll: true })
      if (!next.error) input.select()
    } else menu.element.querySelector<HTMLElement>('[role="menuitem"], [role="menuitemradio"]')?.focus({ preventScroll: true })
    return false
  }

  /** `base`, or "base 2"… where a desktop has that name already. */
  private free(base: string): string {
    const taken = new Set(this.workspace.getDesktops().map((desktop) => desktop.name.toLocaleLowerCase()))
    if (!taken.has(base.toLocaleLowerCase())) return base
    for (let n = 2; ; n += 1) if (!taken.has(`${base} ${n}`.toLocaleLowerCase())) return `${base} ${n}`
  }
}
