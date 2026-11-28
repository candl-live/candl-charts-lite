// The price axis's A / L / % buttons: layout, hit test and drawing.
import { FONT_FAMILY, type ChartColors } from '../../chart/themes'
import { isDarkTheme } from '../../core/types'
import type { ChartSurface, ScaleControlId } from './index'

export function scaleControlRects(surface: ChartSurface): Array<{ id: ScaleControlId; x: number; y: number; width: number; height: number }> {
  // A pane has the whole chart: the price chart's toggle goes with it.
  const main = surface.computeMainRegion(surface.computeContentHeight())
  if (main.height < 1) return []
  const plotWidth = Math.max(0, surface.width - surface.axisWidth)
  const y = surface.logControlY(main.top, main.height)
  if (y === null) return []
  // In a row from the axis's left edge; ones that don't fit across go up a row.
  const size = 24
  const gap = 2
  const perRow = Math.max(1, Math.floor((surface.axisWidth - 8 + gap) / (size + gap)))
  return surface.scaleButtons.map((id, index) => ({
    id,
    x: plotWidth + 6 + (index % perRow) * (size + gap),
    y: y - Math.floor(index / perRow) * (size + gap),
    width: size,
    height: size,
  }))
}

export function setScaleButtons(surface: ChartSurface, buttons: readonly ScaleControlId[]): void {
  surface.scaleButtons = buttons.filter((id, index) => (id === 'auto' || id === 'log' || id === 'percent') && buttons.indexOf(id) === index)
  surface.invalidate()
}

export function priceLogControlHit(surface: ChartSurface, x: number, y: number): boolean {
  // Hidden buttons can't be pressed; shown on hover, the pointer is on the scale.
  if (surface.chartSettings.scaleModesButtons === 'never') return false
  const control = surface.scaleControlRects().find((rect) => (
    x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height
  ))
  surface.hoveredScaleControl = control?.id ?? null
  if (control) surface.pendingScaleControl = control.id
  return control !== undefined
}

export function activatePendingScaleControl(surface: ChartSurface): void {
  const control = surface.pendingScaleControl ?? 'log'
  if (control === 'log') surface.setPriceMode(surface.priceMode === 'log' ? 'regular' : 'log')
  else if (control === 'percent') surface.setPriceMode(surface.priceMode === 'percent' ? 'regular' : 'percent')
  // A is the axis menu's Auto: on, it holds the range shown now; off, it fits the bars again.
  else if (surface.isPriceAuto()) surface.setPriceAuto(false)
  else surface.resetScale('price')
}

export function setPriceLogControlHover(surface: ChartSurface, hover: boolean): void {
  const shown = hover ? surface.hoveredScaleControl : null
  if (surface.priceLogControlHover === hover && surface.shownScaleHover === shown) return
  surface.priceLogControlHover = hover
  surface.shownScaleHover = shown
  surface.invalidate()
}

export function scaleButtonsShown(surface: ChartSurface): boolean {
  const shown = surface.chartSettings.scaleModesButtons
  return shown === 'always' || (shown === 'hover' && surface.priceAxisHover)
}

export function drawPriceLogControl(surface: ChartSurface, ctx: CanvasRenderingContext2D, colors: ChartColors): void {
  if (surface.scaleControlsHidden || !surface.scaleButtonsShown()) return
  ctx.save()
  ctx.font = `400 12px ${FONT_FAMILY}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const rects = surface.scaleControlRects()
  // One strip in the chart's colour across the axis behind the buttons, so a
  // price tag passing under them is cut off cleanly rather than showing through.
  if (rects.length > 0) {
    const top = Math.min(...rects.map((rect) => rect.y)) - 3
    const bottom = Math.max(...rects.map((rect) => rect.y + rect.height)) + 3
    const left = surface.width - surface.axisWidth + 1
    ctx.fillStyle = colors.bg
    ctx.fillRect(left, top, surface.width - left, bottom - top)
  }
  for (const rect of rects) {
    const active = rect.id === 'log'
      ? surface.priceMode === 'log'
      : rect.id === 'percent'
        ? surface.priceMode === 'percent'
        : surface.isPriceAuto()
    const hovered = surface.shownScaleHover === rect.id
    if (active || hovered) {
      ctx.fillStyle = active
        ? isDarkTheme(surface.theme) ? '#f7f7f7' : '#171a2c'
        : isDarkTheme(surface.theme) ? 'rgba(255, 255, 255, 0.13)' : 'rgba(23, 26, 44, 0.10)'
      ctx.beginPath()
      ctx.roundRect(rect.x, rect.y, rect.width, rect.height, 4)
      ctx.fill()
    }
    ctx.fillStyle = active
      ? isDarkTheme(surface.theme) ? colors.bg : '#ffffff'
      : colors.mutedText
    ctx.fillText(rect.id === 'log' ? 'L' : rect.id === 'percent' ? '%' : 'A', rect.x + rect.width / 2, rect.y + rect.height / 2)
  }
  ctx.restore()
}
