import { words as pageWords } from '../core/locale'
import { layoutSpec, layoutWord, type LayoutId } from './layouts'

/**
 * A workspace's words in English: setLocale replaces any of them. The layout
 * menu's start `layout…` (each layout's name is `layoutName` and its id, `-`
 * written `_`: layoutName2h, layoutName2_1); the desktops menu's start
 * `desktop…`. The menu says "workspace" for a desktop, as candl.live does.
 * These are the words the workspace itself writes; the menus' own are in
 * menu-words.ts, with their chunk.
 */
export const ENGLISH = {
  layoutMenu: 'Chart layout',
  layoutChartLabel: 'Chart {n}',
  layoutDivider: 'Resize the charts',
  desktopButton: 'Workspace',
  desktopNew: 'New workspace',
  desktopDefault: 'Default',
  desktopCopy: '{name} copy',
  desktopLocked: 'The {name} workspace can’t be deleted',
  desktopTaken: 'There’s already a workspace called “{name}”.',
  desktopMax: 'You can have at most {count} workspaces.',
  desktopMissing: 'That workspace no longer exists.',
}

export type WorkspaceWords = typeof ENGLISH

/** The words now: the page's over English. */
export const wsWords = (): WorkspaceWords => ({ ...ENGLISH, ...(pageWords() as Partial<WorkspaceWords>) })

/** `text` with `{name}`-style places filled. */
export const fill = (text: string, values: Record<string, string | number>): string =>
  text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole))

/** A layout's name: the page's word for it, else its English. */
export function layoutName(id: LayoutId): string {
  const given = (pageWords() as Record<string, unknown>)[layoutWord(id)]
  return typeof given === 'string' ? given : layoutSpec(id).label
}
