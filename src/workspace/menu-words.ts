import { words as pageWords } from '../core/locale'
import { LAYOUT_IDS } from './layouts'
import { ENGLISH as WORKSPACE } from './words'

/** The layout menu's and the desktops menu's words in English (their chunk's): setLocale replaces any of them. */
export const ENGLISH = {
  layoutChart: 'chart',
  layoutCharts: 'charts',
  layoutSync: 'Sync in layout',
  layoutSyncNote: 'Takes effect with two or more charts.',
  layoutSyncSymbol: 'Symbol',
  layoutSyncSymbolHelp: 'Changing the symbol on one chart changes it on all charts. Turning it on puts this chart’s symbol on every chart.',
  layoutSyncInterval: 'Interval',
  layoutSyncIntervalHelp: 'Changing the interval on one chart changes it on all charts. Turning it on puts this chart’s interval on every chart.',
  layoutSyncCrosshair: 'Crosshair',
  layoutSyncCrosshairHelp: 'Hovering one chart shows the crosshair on all charts at that time.',
  layoutSyncTime: 'Time',
  layoutSyncTimeHelp: 'Scrolling one chart scrolls the others to the same time; each keeps its zoom.',
  layoutSyncDateRange: 'Date range',
  layoutSyncDateRangeHelp: 'All charts show the same dates. Overrides Time.',
  layoutMaximize: 'Maximize the active chart',
  layoutRoom: '{name} needs more room: {count} charts need at least {size} to stay readable.',
  layoutTight: '{name}: needs more room',
  desktopMenu: 'Workspaces',
  desktopDuplicate: 'Duplicate this workspace',
  desktopRename: 'Rename',
  desktopDelete: 'Delete',
  desktopName: 'Name',
  desktopNameRename: 'Workspace name',
  desktopCreate: 'Create',
  desktopDuplicateDo: 'Duplicate',
  desktopRenameDo: 'Rename',
  desktopCancel: 'Cancel',
  desktopNewHint: 'Starts empty: one chart, no indicators or drawings carried over.',
  desktopDuplicateHint: 'Starts as a copy of {name}; after that the two are separate.',
  desktopDeleteText: 'Delete {name} and everything in it? Its charts, drawings, indicators and settings are removed. This can’t be undone.',
  desktopDeleteDo: 'Delete workspace',
}

export type MenuWords = typeof WORKSPACE & typeof ENGLISH

/** The menus' words now: the page's over English. */
export const menuWords = (): MenuWords => ({ ...WORKSPACE, ...ENGLISH, ...(pageWords() as Partial<MenuWords>) })

const warned = new Set<string>()

/** setLocale took a `layout…` or `desktop…` word no workspace has: warn once, when a menu first opens. */
export function checkMenuWords(): void {
  const names = new Set([...Object.keys(WORKSPACE), ...Object.keys(ENGLISH), ...LAYOUT_IDS.map((id) => `layoutName${id.replace(/-/g, '_')}`)])
  for (const key of Object.keys(pageWords())) {
    if (/^(layout|desktop)[A-Z]/.test(key) && !names.has(key) && !warned.has(key)) {
      warned.add(key)
      console.warn(`[candl-charts] setLocale: no word is called "${key}"`)
    }
  }
}
