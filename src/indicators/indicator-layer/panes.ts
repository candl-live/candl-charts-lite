import type { PaneScaleHandle } from '../../surface/types'
import { paneSideOf } from '../runtime'
import { COLLAPSED_PANE_HEIGHT, MIN_PANE_HEIGHT, resizeAt, sequenceOf } from '../../panes/pane-layout'
import { valid } from './render'
import type { PaneControl, ScaleAdjust } from './types'
import type { IndicatorLayer } from './index'

export function movePaneDivider(layer: IndicatorLayer, index: number, y: number): void {
  const frame = layer.lastFrame
  if (!frame) return
  const heights = resizeAt(layer.layout(frame.contentHeight), frame.contentHeight, index, y)
  if (!heights) return
  for (const [uid, height] of Object.entries(heights)) {
    if (layer.collapsedPanes.has(uid)) {
      // A collapsed pane keeps its height until its line is dragged: then it opens at the new one.
      const was = layer.layout(frame.contentHeight).slots.find((slot) => slot.id === uid)?.height ?? COLLAPSED_PANE_HEIGHT
      if (Math.abs(height - was) < 1) continue
      layer.collapsedPanes.delete(uid)
      layer.paneHeightMap.set(uid, Math.round(Math.max(MIN_PANE_HEIGHT, height)))
      continue
    }
    layer.paneHeightMap.set(uid, Math.round(height))
  }
  layer.paneCountChanged?.(layer.paneCount())
  layer.repaint?.()
}

export function paneScaleAt(layer: IndicatorLayer, y: number): PaneScaleHandle | null {
  const region = layer.drawnPanes.find((entry) => y >= entry.top && y <= entry.bottom)
  if (!region) return null
  const uid = region.id
  const current = (): ScaleAdjust => layer.paneAdjust.get(uid) ?? { zoom: 1, offset: 0 }
  const set = (next: ScaleAdjust): void => {
    layer.paneAdjust.set(uid, next)
    layer.repaint?.()
  }
  return {
    zoom: () => current().zoom,
    offset: () => current().offset,
    isAuto: () => !layer.paneAdjust.has(uid),
    height: () => region.bottom - region.top,
    setZoom: (zoom) => set({ ...current(), zoom: Math.max(0.08, Math.min(20, zoom)) }),
    setOffset: (offset) => set({ ...current(), offset }),
    reset: () => {
      layer.paneAdjust.delete(uid)
      layer.repaint?.()
    },
  }
}

export function paneControls(layer: IndicatorLayer): PaneControl[] {
  const frame = layer.lastFrame
  if (!frame || !layer.enabled) return []
  const panes = layer.visiblePanes()
  const target = layer.maximizedTarget(panes)
  const sequence = sequenceOf(panes.map((indicator) => ({ id: indicator.instance.uid, side: paneSideOf(indicator.instance) })))
  const labels = new Map(panes.map((indicator) => [indicator.instance.uid, indicator.label]))
  return layer.layout(frame.contentHeight).slots.map(({ id, top, height }) => {
    const at = sequence.indexOf(id)
    return {
      uid: id,
      label: labels.get(id) ?? 'Pane',
      top,
      height,
      // Up or down past the next pane, or past the price chart to its other side.
      canMoveUp: target === null && at > 0,
      canMoveDown: target === null && at >= 0 && at < sequence.length - 1,
      collapsed: layer.collapsedPanes.has(id) && target !== id,
      maximized: target === id,
    }
  })
}

export function barAt(layer: IndicatorLayer, x: number, y: number): { index: number; volume: boolean } | null {
  const frame = layer.lastFrame
  if (!frame || layer.candles.length === 0 || x < 0 || x > frame.plotWidth) return null
  const index = Math.round(frame.ts.xToIndex(x) - 0.5)
  if (index < 0 || index >= layer.candles.length) return null
  const volume = layer.plotted.some(({ indicator, top, bottom, scale }) => {
    if (indicator.definition.id !== 'volume' || y < top || y > bottom) return false
    if (layer.placementOf(indicator) === 'pane') return true
    const value = indicator.outputs[0]?.values[index]
    return valid(value) && y >= scale.priceToY(value)
  })
  return { index, volume }
}

export function toggleMaximize(layer: IndicatorLayer, y: number): boolean {
  const frame = layer.lastFrame
  const panes = layer.visiblePanes()
  if (!frame || !layer.enabled) return false
  if (layer.maximizedTarget(panes) !== null) layer.maximized = null
  else if (panes.length === 0) return false
  else if (y >= frame.plotTop && y < frame.plotTop + frame.plotHeight) layer.maximized = 'main'
  else {
    const slots = layer.layout(frame.contentHeight).slots
    const slot = slots.find(({ top, height }) => y >= top && y < top + height) ?? slots[slots.length - 1]
    layer.maximized = slot.id
  }
  layer.paneCountChanged?.(layer.paneCount())
  layer.repaint?.()
  return true
}
