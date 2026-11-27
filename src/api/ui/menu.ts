/**
 * The right-click menu, candl.live's, behaving like a desktop one: an item with
 * a submenu opens it beside itself on hover (or click, or →) while the menu
 * stays open; a submenu opens on the same side as its parent and flips to the
 * other side when it would run off the screen; Esc or ← closes one level, a
 * click outside closes them all. It goes inside the chart's container, so it
 * shows in full screen too.
 */
import { ensureKitStyle } from './style'
import { ui } from './words'

export type MenuEntry = MenuItem | { separator: true }

export interface MenuItem {
  /** Its id, as the contextMenu option's exclude takes it. */
  id?: string
  /** What the item says. */
  label: string
  /** SVG markup shown before the label. */
  icon?: string
  /** Muted text after the label (a shortcut, or a submenu's current value). */
  hint?: string
  /** A tick before the label; `radio` reads it as one choice among several. */
  checked?: boolean
  radio?: boolean
  disabled?: boolean
  danger?: boolean
  run?: () => void
  /** Opens beside the item. A function is read when the submenu opens. */
  submenu?: MenuEntry[] | (() => MenuEntry[])
  /** A small heading over the items that follow, not an item: just its label. */
  heading?: boolean
}

export interface MenuHandle {
  close(): void
  isOpen(): boolean
}

export interface MenuOptions {
  /** Read by screen readers as the menu's name. */
  label?: string
  /** Gives a menu level the bars' look (its theme and the chart's colours). */
  paint?: (element: HTMLElement) => void
  onClose?: () => void
  /** A selector for the button that toggles this menu: pressing it isn't "outside". */
  trigger?: string
  /** A long list gets a search box at its top: this is what the empty box says. Typing keeps the
   *  items whose words hold what was typed; from an item, any letter goes to the box. */
  search?: string
}

/** Whether an item called `label` stays in a menu being searched for `query`. */
export function menuMatches(label: string, query: string): boolean {
  const words = query.trim().toLowerCase()
  return words === '' || label.toLowerCase().includes(words)
}

export type Side = 'right' | 'left'

interface Rect { left: number; top: number; right: number; bottom: number }
interface Size { width: number; height: number }

const MARGIN = 8
/** A submenu tucks this far back over its parent, as desktop menus do. */
const OVERLAP = 3
const OPEN_DELAY = 120
/** Longer than OPEN_DELAY, so the pointer can cross a sibling on its way into the open submenu. */
const CLOSE_DELAY = 260

/**
 * Where a menu of `size` goes in a `viewport`. At a point (the root menu): to
 * its right and below, or to its left / above when it wouldn't fit. Beside an
 * item (a submenu): on `side`, flipping when it wouldn't fit there, and lined
 * up with the item's top unless that runs off the bottom.
 */
export function placeMenu(anchor: { x: number; y: number } | { item: Rect; side: Side }, size: Size, viewport: Size): { left: number; top: number; side: Side } {
  const maxLeft = viewport.width - MARGIN - size.width
  const maxTop = viewport.height - MARGIN - size.height
  if ('x' in anchor) {
    const side: Side = anchor.x + size.width <= viewport.width - MARGIN ? 'right' : 'left'
    const left = side === 'right' ? anchor.x : anchor.x - size.width
    const top = anchor.y + size.height <= viewport.height - MARGIN ? anchor.y : anchor.y - size.height
    return { left: clamp(left, MARGIN, maxLeft), top: clamp(top, MARGIN, maxTop), side }
  }
  const { item } = anchor
  const rightLeft = item.right - OVERLAP
  const leftLeft = item.left + OVERLAP - size.width
  const fitsRight = rightLeft + size.width <= viewport.width - MARGIN
  const fitsLeft = leftLeft >= MARGIN
  let side = anchor.side
  if (side === 'right' && !fitsRight && fitsLeft) side = 'left'
  else if (side === 'left' && !fitsLeft && fitsRight) side = 'right'
  // Neither fits: whichever side has more room.
  else if (!fitsRight && !fitsLeft) side = viewport.width - item.right >= item.left ? 'right' : 'left'
  const left = side === 'right' ? rightLeft : leftLeft
  // Its first item lines up with the parent item (the menu's padding above it).
  return { left: clamp(left, MARGIN, maxLeft), top: clamp(item.top - 4, MARGIN, maxTop), side }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(Math.max(min, max), value))
}

let current: MenuHandle | null = null

/** Closes whichever menu is open. */
export function closeContextMenu(): void {
  current?.close()
}

/** Opens a menu in `container` at a point (a right-click) or under an element (a button). */
export function openContextMenu(container: HTMLElement, entries: MenuEntry[], at: { x: number; y: number } | HTMLElement, options: MenuOptions = {}): MenuHandle {
  current?.close()
  ensureKitStyle()
  const abort = new AbortController()
  const { signal } = abort
  /** The open menus, root first. */
  const levels: Array<{ element: HTMLElement; items: Array<MenuItem | null>; side: Side; openIndex: number | null }> = []
  let openTimer = 0
  let closeTimer = 0
  let open = true
  /** The search box of a long list, and the line that says nothing matches. */
  let searchBox: HTMLInputElement | null = null
  let noMatch: HTMLElement | null = null

  /** Keeps the root's items that match what was typed; while searching, dividers and headings go. */
  function search(query: string): void {
    const level = levels[0]
    if (!level) return
    closeFrom(1)
    const searching = query.trim() !== ''
    let shown = 0
    for (const child of level.element.children) {
      if (!(child instanceof HTMLElement)) continue
      if (child.matches('.candl-cmenu-item')) {
        const hit = menuMatches(level.items[Number(child.dataset.menuIndex)]?.label ?? '', query)
        child.hidden = !hit
        if (hit) shown += 1
      } else if (child.matches('.candl-cmenu-divider, .candl-cmenu-heading')) child.hidden = searching
    }
    if (noMatch) noMatch.hidden = shown > 0
    level.element.scrollTop = 0
    placeRoot()
  }

  function buildLevel(list: MenuEntry[], depth: number): HTMLElement {
    const element = document.createElement('div')
    element.className = 'candl-cmenu'
    options.paint?.(element)
    element.setAttribute('role', 'menu')
    element.dataset.menuDepth = String(depth)
    if (depth === 0 && options.label) element.setAttribute('aria-label', options.label)
    const items: Array<MenuItem | null> = []
    if (depth === 0 && options.search) {
      const box = document.createElement('div')
      box.className = 'candl-cmenu-search'
      const input = document.createElement('input')
      input.type = 'search'
      input.placeholder = options.search
      input.setAttribute('aria-label', options.search)
      input.autocomplete = 'off'
      input.spellcheck = false
      input.addEventListener('input', () => search(input.value), { signal })
      box.appendChild(input)
      element.appendChild(box)
      searchBox = input
    }
    list.forEach((entry) => {
      if ('separator' in entry) {
        const divider = document.createElement('div')
        divider.className = 'candl-cmenu-divider'
        divider.setAttribute('role', 'separator')
        element.appendChild(divider)
        return
      }
      if (entry.heading) {
        const heading = document.createElement('div')
        heading.className = 'candl-cmenu-heading'
        heading.setAttribute('role', 'presentation')
        heading.textContent = entry.label
        element.appendChild(heading)
        return
      }
      const button = document.createElement('button')
      button.type = 'button'
      button.className = `candl-cmenu-item${entry.danger ? ' is-danger' : ''}`
      button.setAttribute('role', entry.checked !== undefined ? (entry.radio ? 'menuitemradio' : 'menuitemcheckbox') : 'menuitem')
      if (entry.checked !== undefined) button.setAttribute('aria-checked', String(entry.checked))
      if (entry.submenu) {
        button.setAttribute('aria-haspopup', 'menu')
        button.setAttribute('aria-expanded', 'false')
      }
      button.disabled = entry.disabled === true
      button.tabIndex = -1
      button.dataset.menuIndex = String(items.length)
      if (entry.id) button.dataset.menuItem = entry.id
      const check = entry.checked !== undefined ? `<span class="candl-cmenu-check" aria-hidden="true">${entry.checked ? '✓' : ''}</span>` : ''
      button.innerHTML = `${check}${entry.icon ?? ''}<span class="candl-cmenu-label"></span>${entry.hint ? '<span class="candl-cmenu-kbd"></span>' : ''}${entry.submenu ? '<span class="candl-cmenu-arrow" aria-hidden="true">›</span>' : ''}`
      ;(button.querySelector('.candl-cmenu-label') as HTMLElement).textContent = entry.label
      if (entry.hint) {
        const hint = button.querySelector('.candl-cmenu-kbd') as HTMLElement
        hint.textContent = entry.hint
      }
      items.push(entry)
      element.appendChild(button)
    })
    if (depth === 0 && options.search) {
      noMatch = document.createElement('div')
      noMatch.className = 'candl-cmenu-empty'
      noMatch.textContent = ui().menuNothing
      noMatch.hidden = true
      element.appendChild(noMatch)
    }
    levels[depth] = { element, items, side: levels[depth - 1]?.side ?? 'right', openIndex: null }
    element.addEventListener('pointerover', (event) => onHover(depth, event), { signal })
    element.addEventListener('pointerenter', () => window.clearTimeout(closeTimer), { signal })
    element.addEventListener('click', (event) => onClick(depth, event), { signal })
    element.addEventListener('keydown', (event) => onKey(depth, event), { signal })
    return element
  }

  function buttons(depth: number): HTMLButtonElement[] {
    return [...(levels[depth]?.element.querySelectorAll<HTMLButtonElement>(':scope > .candl-cmenu-item') ?? [])]
  }

  /** What Up and Down step through: each item shown. */
  function stops(depth: number): HTMLButtonElement[] {
    const found: HTMLButtonElement[] = []
    for (const child of levels[depth]?.element.children ?? []) {
      // What a search has put away is not a stop.
      if ((child as HTMLElement).hidden) continue
      if (child.matches('.candl-cmenu-item')) found.push(child as HTMLButtonElement)
    }
    return found
  }

  function closeFrom(depth: number): void {
    while (levels.length > depth) levels.pop()?.element.remove()
    const parent = levels[depth - 1]
    if (parent && parent.openIndex !== null) {
      buttons(depth - 1)[parent.openIndex]?.setAttribute('aria-expanded', 'false')
      buttons(depth - 1)[parent.openIndex]?.classList.remove('is-open')
      parent.openIndex = null
    }
  }

  function openSubmenu(depth: number, index: number, focusFirst: boolean): void {
    const level = levels[depth]
    const item = level?.items[index]
    if (!level || !item?.submenu) return
    if (level.openIndex === index) {
      if (focusFirst) focusItem(depth + 1, 0)
      return
    }
    closeFrom(depth + 1)
    const list = typeof item.submenu === 'function' ? item.submenu() : item.submenu
    const element = buildLevel(list, depth + 1)
    container.appendChild(element)
    const button = buttons(depth)[index]
    const rect = button.getBoundingClientRect()
    const place = placeMenu({ item: rect, side: level.side }, { width: element.offsetWidth, height: element.offsetHeight }, { width: window.innerWidth, height: window.innerHeight })
    element.style.left = `${place.left}px`
    element.style.top = `${place.top}px`
    levels[depth + 1].side = place.side
    element.dataset.side = place.side
    level.openIndex = index
    button.setAttribute('aria-expanded', 'true')
    button.classList.add('is-open')
    if (focusFirst) focusItem(depth + 1, 0)
  }

  function focusItem(depth: number, index: number): void {
    const list = stops(depth).filter((button) => !button.disabled)
    if (list.length === 0) return
    list[(index + list.length) % list.length].focus()
  }

  function onHover(depth: number, event: PointerEvent): void {
    if (event.pointerType === 'touch') return
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('.candl-cmenu-item') : null
    if (!button || button.disabled) return
    const index = Number(button.dataset.menuIndex)
    const level = levels[depth]
    window.clearTimeout(openTimer)
    if (level.items[index]?.submenu) {
      window.clearTimeout(closeTimer)
      if (level.openIndex !== index) openTimer = window.setTimeout(() => openSubmenu(depth, index, false), OPEN_DELAY)
    } else if (level.openIndex !== null) {
      // A sibling: the open submenu goes, unless the pointer is on its way into it.
      window.clearTimeout(closeTimer)
      closeTimer = window.setTimeout(() => closeFrom(depth + 1), CLOSE_DELAY)
    }
  }

  function onClick(depth: number, event: MouseEvent): void {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('.candl-cmenu-item') : null
    if (!button || button.disabled) return
    const item = levels[depth].items[Number(button.dataset.menuIndex)]
    if (!item) return
    if (item.submenu) {
      window.clearTimeout(openTimer)
      openSubmenu(depth, Number(button.dataset.menuIndex), event.detail === 0)
      return
    }
    handle.close()
    item.run?.()
  }

  function onKey(depth: number, event: KeyboardEvent): void {
    const active = document.activeElement
    if (searchBox && depth === 0) {
      if (active === searchBox) {
        // In the box: Down and Up step into the list, Enter takes the first match, the rest is typing.
        if (event.key === 'ArrowDown') focusItem(0, 0)
        else if (event.key === 'ArrowUp') focusItem(0, -1)
        else if (event.key === 'Enter') stops(0).find((button) => !button.disabled)?.click()
        else if (event.key === 'Escape' || event.key === 'Tab') handle.close()
        else return
        event.preventDefault()
        event.stopPropagation()
        return
      }
      // On an item: a letter, a digit or Backspace goes to the box, so typing searches from anywhere.
      if ((event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey) || event.key === 'Backspace') {
        // The letter is the box's now: the page's own type-to-search does not see it.
        searchBox.focus({ preventScroll: true })
        event.stopPropagation()
        return
      }
    }
    const list = stops(depth).filter((button) => !button.disabled)
    const at = list.findIndex((stop) => stop === active)
    // As desktop menus: → opens a submenu and ← closes it, whichever side it opened on.
    const into = 'ArrowRight'
    const back = 'ArrowLeft'
    if (event.key === 'ArrowDown') focusItem(depth, at + 1)
    else if (event.key === 'ArrowUp') focusItem(depth, at < 0 ? -1 : at - 1)
    else if (event.key === 'Home') focusItem(depth, 0)
    else if (event.key === 'End') focusItem(depth, -1)
    else if (event.key === into && at >= 0 && levels[depth].items[Number(list[at].dataset.menuIndex)]?.submenu) openSubmenu(depth, Number(list[at].dataset.menuIndex), true)
    else if ((event.key === back || event.key === 'Escape') && depth > 0) {
      const parentIndex = levels[depth - 1].openIndex
      closeFrom(depth)
      if (parentIndex !== null) buttons(depth - 1)[parentIndex]?.focus()
    } else if (event.key === 'Escape') handle.close()
    else if (event.key === 'Tab') handle.close()
    else return
    event.preventDefault()
    event.stopPropagation()
  }

  const handle: MenuHandle = {
    close(): void {
      if (!open) return
      open = false
      window.clearTimeout(openTimer)
      window.clearTimeout(closeTimer)
      abort.abort()
      closeFrom(0)
      if (current === handle) current = null
      options.onClose?.()
    },
    isOpen: () => open,
  }

  const root = buildLevel(entries, 0)
  container.appendChild(root)
  const point = at instanceof HTMLElement
    ? (() => {
      const rect = at.getBoundingClientRect()
      return { x: rect.left, y: rect.bottom + 6 }
    })()
    : at
  /** Puts the menu at its point, inside the window. Again after a search: a shorter list stays by what opened it. */
  function placeRoot(): void {
    const place = placeMenu(point, { width: root.offsetWidth, height: root.offsetHeight }, { width: window.innerWidth, height: window.innerHeight })
    root.style.left = `${place.left}px`
    root.style.top = `${place.top}px`
    levels[0].side = place.side
    root.dataset.side = place.side
  }
  placeRoot()
  // Focus lands on the menu, so the keyboard drives it from the start.
  root.tabIndex = -1
  root.focus({ preventScroll: true })

  const outside = (event: Event): void => {
    const target = event.target
    if (target instanceof Node && levels.some((level) => level.element.contains(target))) return
    if (at instanceof HTMLElement && target instanceof Node && at.contains(target)) return
    if (options.trigger && target instanceof Element && target.closest(options.trigger)) return
    handle.close()
  }
  document.addEventListener('pointerdown', outside, { capture: true, signal })
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !levels.some((level) => level.element.contains(document.activeElement))) {
      event.stopPropagation()
      handle.close()
    }
  }, { capture: true, signal })
  window.addEventListener('resize', () => handle.close(), { signal })
  window.addEventListener('blur', () => handle.close(), { signal })
  // Presses and the wheel in a menu are the menu's, not the chart's.
  for (const type of ['pointerdown', 'wheel'] as const) container.addEventListener(type, (event) => {
    if (levels.some((level) => level.element.contains(event.target as Node))) event.stopPropagation()
  }, { capture: true, signal })
  current = handle
  return handle
}
