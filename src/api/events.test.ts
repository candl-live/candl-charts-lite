import { describe, expect, it, vi } from 'vitest'
import { ChartEvents } from './events'

describe('a chart\'s events', () => {
  it('calls each handler until its unsubscribe function is called', () => {
    const events = new ChartEvents()
    const seen: number[] = []
    const off = events.on('dataLoaded', (event) => seen.push(event.count))
    events.emit('dataLoaded', { type: 'init', count: 3, total: 3 })
    off()
    off()
    events.emit('dataLoaded', { type: 'init', count: 5, total: 8 })
    expect(seen).toEqual([3])
    expect(events.has('dataLoaded')).toBe(false)
  })

  it('says when an event gets its first handler and loses its last', () => {
    const events = new ChartEvents()
    const watched: string[] = []
    events.onWatched = (name, on) => watched.push(`${name}:${on}`)
    const first = events.on('click', () => undefined)
    const second = events.on('click', () => undefined)
    first()
    second()
    expect(watched).toEqual(['click:true', 'click:false'])
  })

  it('a handler that throws is reported and the others still run', () => {
    const events = new ChartEvents()
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const ran = vi.fn()
    events.on('crosshairMove', () => {
      throw new Error('mine')
    })
    events.on('crosshairMove', ran)
    events.emit('crosshairMove', null)
    expect(ran).toHaveBeenCalledWith(null)
    expect(error).toHaveBeenCalledTimes(1)
    error.mockRestore()
  })

  it('refuses an event it does not have, or a handler that is not a function', () => {
    const events = new ChartEvents()
    expect(() => events.on('bogus' as never, () => undefined)).toThrow(/no event is called "bogus"/)
    expect(() => events.on('click', 'nope' as never)).toThrow(TypeError)
  })
})
