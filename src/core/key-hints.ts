/**
 * Shortcut hints as the keyboard in front of the user writes them: ⌘ on a
 * Mac, Ctrl elsewhere (the handlers accept both). A touch-only device has no
 * keyboard to hint at, so there are none.
 */
export const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform ?? navigator.userAgent)

function touchOnly(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(hover: none) and (pointer: coarse)').matches
}

/** `key` with the command modifier: "⌘D" on a Mac, "Ctrl+D" elsewhere, none on touch. */
export function commandHint(key: string): string | undefined {
  if (touchOnly()) return undefined
  return IS_MAC ? `⌘${key}` : `Ctrl+${key}`
}

/** `key` with Alt (Option): "⌥I" on a Mac, "Alt+I" elsewhere, none on touch. */
export function altHint(key: string): string | undefined {
  if (touchOnly()) return undefined
  return IS_MAC ? `⌥${key}` : `Alt+${key}`
}

/** `key` with Shift: "⇧↓" on a Mac, "Shift+↓" elsewhere, none on touch. */
export function shiftHint(key: string): string | undefined {
  if (touchOnly()) return undefined
  return IS_MAC ? `⇧${key}` : `Shift+${key}`
}

/** Delete's key: "⌫" on a Mac, "Del" elsewhere, none on touch. */
export function deleteHint(): string | undefined {
  if (touchOnly()) return undefined
  return IS_MAC ? '⌫' : 'Del'
}
