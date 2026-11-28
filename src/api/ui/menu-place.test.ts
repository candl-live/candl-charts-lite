import { describe, expect, it } from 'vitest'
import { placeMenu } from './menu'

// Where a menu goes: a right-click menu opens right and down from the
// pointer, or left / up when it won't fit; a submenu opens beside its item on
// the parent's side and flips only when it won't fit there.

const viewport = { width: 1000, height: 700 }
const menu = { width: 200, height: 300 }
const item = (left: number, top: number, width = 200) => ({ left, top, right: left + width, bottom: top + 28 })

describe('a right-click menu', () => {
  it('opens to the right of and below the pointer', () => {
    expect(placeMenu({ x: 100, y: 100 }, menu, viewport)).toEqual({ left: 100, top: 100, side: 'right' })
  })

  it('opens to the left near the right edge, and upward near the bottom', () => {
    expect(placeMenu({ x: 900, y: 100 }, menu, viewport)).toEqual({ left: 700, top: 100, side: 'left' })
    expect(placeMenu({ x: 100, y: 600 }, menu, viewport)).toEqual({ left: 100, top: 300, side: 'right' })
  })

  it('stays on screen when neither way fits', () => {
    const place = placeMenu({ x: 50, y: 50 }, { width: 1200, height: 900 }, viewport)
    expect(place.left).toBe(8)
    expect(place.top).toBe(8)
  })
})

describe('a submenu', () => {
  it('opens beside its item, tucked over it, lined up with its top', () => {
    expect(placeMenu({ item: item(100, 200), side: 'right' }, menu, viewport)).toEqual({ left: 297, top: 196, side: 'right' })
  })

  it('flips to the left when it would run off the right edge', () => {
    expect(placeMenu({ item: item(650, 200), side: 'right' }, menu, viewport)).toEqual({ left: 453, top: 196, side: 'left' })
  })

  it('keeps going left once its parent went left, and flips back right at the left edge', () => {
    expect(placeMenu({ item: item(400, 200), side: 'left' }, menu, viewport).side).toBe('left')
    expect(placeMenu({ item: item(20, 200), side: 'left' }, menu, viewport)).toEqual({ left: 217, top: 196, side: 'right' })
  })

  it('moves up to stay on screen near the bottom', () => {
    expect(placeMenu({ item: item(100, 600), side: 'right' }, menu, viewport).top).toBe(392)
  })

  it('takes the roomier side when neither fits', () => {
    expect(placeMenu({ item: item(350, 100, 400), side: 'right' }, { width: 400, height: 100 }, viewport).side).toBe('left')
  })
})
