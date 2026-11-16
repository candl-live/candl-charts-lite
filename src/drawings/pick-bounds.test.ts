import { describe, expect, it } from 'vitest'
import { PaintBounds, PICK_RADIUS } from './pick-buffer'

// Where a drawing reaches on its pane, noted as it paints: tiles it comes
// nowhere near don't paint it again.

describe('where a drawing paints', () => {
  it('is the box around every point it was given', () => {
    const bounds = new PaintBounds()
    bounds.point(100, 200)
    bounds.point(300, 150)
    bounds.rect(250, 400, 80, -30)
    expect([bounds.left, bounds.top, bounds.right, bounds.bottom]).toEqual([100, 150, 330, 400])
  })

  it('follows the transform the points were given under', () => {
    const bounds = new PaintBounds()
    // Moved 1000 right and 500 down, then doubled.
    bounds.setTransform(2, 0, 0, 2, 1000, 500)
    bounds.point(10, 20)
    bounds.point(30, 40)
    expect([bounds.left, bounds.top, bounds.right, bounds.bottom]).toEqual([1020, 540, 1060, 580])
    // A quarter turn about the origin: (x, y) lands on (-y, x).
    const turned = new PaintBounds()
    turned.setTransform(0, 1, -1, 0, 0, 0)
    turned.rect(10, 0, 100, 20)
    expect([turned.left, turned.top, turned.right, turned.bottom]).toEqual([-20, 10, 0, 110])
  })

  it('takes a circle by the square around it, turned or not', () => {
    const bounds = new PaintBounds()
    bounds.circle(100, 100, 25)
    expect([bounds.left, bounds.top, bounds.right, bounds.bottom]).toEqual([75, 75, 125, 125])
    const turned = new PaintBounds()
    const s = Math.SQRT1_2
    turned.setTransform(s, s, -s, s, 0, 0)
    turned.circle(0, 0, 10)
    // The turned square holds the circle, whatever the angle.
    expect(turned.left).toBeLessThanOrEqual(-10)
    expect(turned.right).toBeGreaterThanOrEqual(10)
    expect(turned.top).toBeLessThanOrEqual(-10)
    expect(turned.bottom).toBeGreaterThanOrEqual(10)
  })

  it('ignores what a canvas ignores', () => {
    const bounds = new PaintBounds()
    bounds.point(Number.NaN, 5)
    bounds.point(5, Number.POSITIVE_INFINITY)
    bounds.circle(5, 5, Number.NaN)
    expect(bounds.left).toBe(Number.POSITIVE_INFINITY)
    // Having painted nothing, it reaches no tile.
    expect(bounds.touches(0, 0, 64, 64, PICK_RADIUS)).toBe(false)
  })

  it('reaches a tile within the pick radius and its own line width, and no further', () => {
    const bounds = new PaintBounds()
    bounds.point(100, 100)
    bounds.point(200, 100)
    bounds.stroked(4)
    const margin = PICK_RADIUS + 2
    const reach = margin + 4
    expect(bounds.touches(64, 64, 128, 128, margin)).toBe(true)
    // The tile just under the line, and those further and further below it.
    expect(bounds.touches(128, 100 + reach, 192, 164 + reach, margin)).toBe(true)
    expect(bounds.touches(128, 101 + reach, 192, 165 + reach, margin)).toBe(false)
    expect(bounds.touches(201 + reach, 64, 265 + reach, 128, margin)).toBe(false)
    expect(bounds.touches(0, 0, 99 - reach, 64, margin)).toBe(false)
  })

  it('one painted in a way that cannot be followed counts for every tile', () => {
    const bounds = new PaintBounds()
    bounds.point(10, 10)
    bounds.everywhere = true
    expect(bounds.touches(5000, 5000, 5064, 5064, PICK_RADIUS)).toBe(true)
  })
})
